import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../src/lib/prisma.js";
import { takeLastMail } from "../src/lib/mail.js";
import { buildApp } from "../src/app.js";

type SocketMessage = {
  event: string;
  data?: { id?: string; status?: string; orderId?: string; event?: string };
};

function waitFor(socket: WebSocket, match: (message: SocketMessage) => boolean) {
  return new Promise<SocketMessage>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Tempo esgotado à espera do WebSocket.")), 8000);
    const onMessage = (event: MessageEvent) => {
      const message = JSON.parse(String(event.data)) as SocketMessage;
      if (!match(message)) return;
      clearTimeout(timer);
      socket.removeEventListener("message", onMessage);
      resolve(message);
    };
    socket.addEventListener("message", onMessage);
  });
}

function useTestMail() {
  const previous = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
  };
  process.env.SMTP_HOST = "test";
  process.env.SMTP_PORT = "587";
  process.env.SMTP_USER = "test@example.com";
  process.env.SMTP_PASS = "test";
  process.env.SMTP_FROM = "QR Menu <test@example.com>";
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test("QR, pedido até entregue, evento no socket e gestor com CRUD do menu", async () => {
  const app = await buildApp({ logger: false });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const address = app.server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const stamp = Date.now().toString();
  const slug = `flow-${stamp}`;
  const ownerEmail = `owner-${stamp}@example.com`;
  const staffEmail = `staff-${stamp}@example.com`;
  const password = "secret1234";

  const json = async (path: string, init?: RequestInit) => {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
    const text = await response.text();
    return {
      status: response.status,
      body: text ? (JSON.parse(text) as Record<string, unknown>) : null,
      headers: response.headers,
    };
  };

  try {
    const registered = await json("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name: "Dono Fluxo", email: ownerEmail, password }),
    });
    assert.equal(registered.status, 201);

    const logged = await json("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: ownerEmail, password }),
    });
    assert.equal(logged.status, 200);
    const ownerToken = String(logged.body?.token);

    const createdPlace = await json("/api/restaurants", {
      method: "POST",
      headers: { authorization: `Bearer ${ownerToken}` },
      body: JSON.stringify({ name: "Fluxo", slug }),
    });
    assert.equal(createdPlace.status, 201);
    const restaurant = createdPlace.body?.restaurant as { id: string; slug: string };
    const token = String(createdPlace.body?.token);
    const auth = { authorization: `Bearer ${token}` };

    const category = await json("/api/menu/categories", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ name: "Pratos" }),
    });
    assert.equal(category.status, 201);
    const categoryId = String((category.body as { id?: string }).id);

    const dish = await json("/api/menu/items", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        categoryId,
        name: "Caldo verde",
        price: 4.5,
        isVegan: true,
      }),
    });
    assert.equal(dish.status, 201);
    const itemId = String((dish.body as { id?: string }).id);

    const soldOut = await json("/api/menu/items", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        categoryId,
        name: "Francesinha",
        price: 14,
        soldOut: true,
      }),
    });
    assert.equal(soldOut.status, 201);

    const tables = await json("/api/restaurants/tables", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ count: 1 }),
    });
    assert.equal(tables.status, 201);

    const restoreMail = useTestMail();
    let invited;
    try {
      invited = await json("/api/auth/invite", {
        method: "POST",
        headers: auth,
        body: JSON.stringify({
          name: "Cozinha Fluxo",
          email: staffEmail,
          role: "KITCHEN",
        }),
      });
    } finally {
      restoreMail();
    }
    assert.equal(invited.status, 201);
    const mail = takeLastMail();
    const code = mail?.text.match(/(\d{6})/)?.[1];
    assert.ok(code);
    const reset = await json("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ email: staffEmail, code, password }),
    });
    assert.equal(reset.status, 200);

    await prisma.restaurant.update({
      where: { id: restaurant.id },
      data: { subscriptionStatus: "ACTIVE", pastDueAt: null },
    });

    const menu = await json(`/api/public/restaurants/${slug}/menu`);
    assert.equal(menu.status, 200);
    const categories = (menu.body?.categories ?? []) as Array<{
      items: Array<{ name: string; soldOut: boolean; isVegan: boolean }>;
    }>;
    const items = categories.flatMap((entry) => entry.items);
    assert.equal(items.find((item) => item.name === "Francesinha")?.soldOut, true);
    assert.equal(items.find((item) => item.name === "Caldo verde")?.isVegan, true);

    const mine = await json("/api/restaurants/me", { headers: auth });
    assert.equal(mine.status, 200);
    assert.equal((mine.body as { slug?: string }).slug, slug);

    const socket = new WebSocket(
      `ws://127.0.0.1:${address.port}/api/ws/kitchen/${restaurant.id}`,
      [`bearer.${token}`],
    );
    const connected = waitFor(socket, (message) => message.event === "CONNECTED");
    await connected;

    const incoming = waitFor(socket, (message) => message.event === "NEW_ORDER");
    const order = await json("/api/public/orders", {
      method: "POST",
      body: JSON.stringify({
        slug,
        tableNumber: 1,
        items: [{ menuItemId: itemId, quantity: 1 }],
      }),
    });
    assert.equal(order.status, 201);
    const orderId = String((order.body as { id?: string }).id);
    const publicToken = String((order.body as { publicToken?: string }).publicToken);
    assert.equal((order.body as { status?: string }).status, "PENDING");
    assert.match(publicToken, /^[0-9a-f-]{36}$/i);

    const created = await incoming;
    assert.equal(created.data?.id, orderId);
    assert.equal(created.data?.status, "PENDING");
    assert.equal(created.data?.event, undefined);

    for (const status of ["PREPARING", "READY", "DELIVERED"] as const) {
      const update = waitFor(
        socket,
        (message) => message.event === "ORDER_STATUS_UPDATED" && message.data?.status === status,
      );
      const patched = await json(`/api/orders/${orderId}/status`, {
        method: "PATCH",
        headers: auth,
        body: JSON.stringify({ status }),
      });
      assert.equal(patched.status, 200);
      const message = await update;
      assert.equal(message.data?.orderId, orderId);
      assert.equal(message.data?.event, undefined);
    }

    const publicOrder = await json(`/api/public/orders/${publicToken}`);
    assert.equal(publicOrder.status, 200);
    assert.equal((publicOrder.body as { status?: string }).status, "DELIVERED");

    const menuUpdated = waitFor(socket, (message) => message.event === "MENU_UPDATED");
    const hiddenItem = await json(`/api/menu/items/${itemId}`, {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({ active: false }),
    });
    assert.equal(hiddenItem.status, 200);
    assert.equal((await menuUpdated).event, "MENU_UPDATED");
    const editor = await json("/api/menu", { headers: auth });
    assert.equal(editor.status, 200);
    const editorItems = ((editor.body?.categories ?? []) as Array<{ items: Array<{ name: string; active: boolean }> }>).flatMap(
      (entry) => entry.items,
    );
    assert.equal(editorItems.find((item) => item.name === "Caldo verde")?.active, false);
    const publicAfter = await json(`/api/public/restaurants/${slug}/menu`);
    const publicItems = ((publicAfter.body?.categories ?? []) as Array<{ items: Array<{ name: string }> }>).flatMap(
      (entry) => entry.items,
    );
    assert.equal(publicItems.some((item) => item.name === "Caldo verde"), false);

    const staffLogin = await json("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: staffEmail, password }),
    });
    assert.equal(staffLogin.status, 200);
    const kitchenHeaders = { authorization: `Bearer ${String(staffLogin.body?.token)}` };
    const blocked = await json(`/api/menu/items/${itemId}`, {
      method: "PATCH",
      headers: kitchenHeaders,
      body: JSON.stringify({ price: 9 }),
    });
    assert.equal(blocked.status, 403);
    const stock = await json(`/api/menu/items/${itemId}/stock`, {
      method: "PATCH",
      headers: kitchenHeaders,
      body: JSON.stringify({ soldOut: true }),
    });
    assert.equal(stock.status, 200);

    socket.close();
  } finally {
    await app.close();
  }
});

test("ementa pública fechada sem subscrição ativa", async () => {
  const app = await buildApp({ logger: false });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const address = app.server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const stamp = Date.now().toString();
  const slug = `fechado-${stamp}`;
  const email = `fechado-${stamp}@example.com`;
  const password = "secret1234";

  const json = async (path: string, init?: RequestInit) => {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
    const text = await response.text();
    return {
      status: response.status,
      body: text ? (JSON.parse(text) as Record<string, unknown>) : null,
    };
  };

  try {
    const registered = await json("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name: "Casa Fechada", email, password }),
    });
    assert.equal(registered.status, 201);
    const logged = await json("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    assert.equal(logged.status, 200);
    const created = await json("/api/restaurants", {
      method: "POST",
      headers: { authorization: `Bearer ${String(logged.body?.token)}` },
      body: JSON.stringify({ name: "Casa Fechada", slug }),
    });
    assert.equal(created.status, 201);
    const restaurantId = String((created.body?.restaurant as { id?: string }).id);

    const closedMenu = await json(`/api/public/restaurants/${slug}/menu`);
    assert.equal(closedMenu.status, 403);
    assert.equal(closedMenu.body?.error, "Este estabelecimento ainda não está aberto ao público.");

    const closedOrder = await json("/api/public/orders", {
      method: "POST",
      body: JSON.stringify({
        slug,
        tableNumber: 1,
        items: [{ menuItemId: "11111111-1111-4111-8111-111111111111", quantity: 1 }],
      }),
    });
    assert.equal(closedOrder.status, 403);

    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: { subscriptionStatus: "PAST_DUE", pastDueAt: new Date() },
    });
    const grace = await json(`/api/public/restaurants/${slug}/menu`);
    assert.equal(grace.status, 200);

    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: { subscriptionStatus: "PAST_DUE", pastDueAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000) },
    });
    const expired = await json(`/api/public/restaurants/${slug}/menu`);
    assert.equal(expired.status, 403);
    const stored = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { subscriptionStatus: true },
    });
    assert.equal(stored?.subscriptionStatus, "CANCELED");
  } finally {
    await app.close();
  }
});

test.after(async () => {
  await prisma.$disconnect();
});
