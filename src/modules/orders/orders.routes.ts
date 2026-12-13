import { FastifyInstance } from "fastify";
import { z } from "zod";
import { OrdersController } from "./orders.controller.js";
import { socketManager } from "../../lib/websocket.js";
import { authorize } from "../../middlewares/checkRole.js";
import { restaurantClosed } from "../../lib/availability.js";
import { assertSubscriptionOpen } from "../../lib/subscription.js";
import { prisma } from "../../lib/prisma.js";
import { applyCartOp, readCart } from "../carts/cart.service.js";
import { cartOpSchema } from "../carts/cart.schema.js";
import {
  createOrderSchema,
  orderReviewSchema,
  publicOrderParamsSchema,
  listOrdersParamsSchema,
  listOrdersQuerySchema,
  salesQuerySchema,
  updateOrderStatusParamsSchema,
  updateOrderStatusSchema,
} from "./orders.schema.js";

const controller = new OrdersController();
const cartHits = new WeakMap<object, number[]>();

function allowCartMessage(socket: object) {
  const now = Date.now();
  const recent = (cartHits.get(socket) ?? []).filter((stamp) => now - stamp < 10_000);
  if (recent.length >= 30) {
    cartHits.set(socket, recent);
    return false;
  }
  recent.push(now);
  cartHits.set(socket, recent);
  return true;
}

export async function orderRoutes(fastify: FastifyInstance) {
  // --- Rota Pública (Mesa do Cliente) ---
  fastify.post(
    "/public/orders",
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: "1 minute",
        },
      },
      schema: {
        tags: ["Orders"],
        summary: "Criar pedido na mesa",
        description:
          "Rota pública. O cliente envia o slug do restaurante, o número da mesa e os itens. A mesa tem de estar ativa e o restaurante não pode estar suspenso. Itens esgotados são recusados. O pedido nasce PENDING e a cozinha recebe o evento. Limitada a 30 pedidos por minuto por IP.",
        body: createOrderSchema,
      },
    },
    controller.createOrder.bind(controller),
  );

  fastify.get(
    "/public/orders/:publicToken",
    {
      schema: {
        tags: ["Orders"],
        summary: "Ler um pedido pelo token público",
        description:
          "Rota pública, sem JWT. O token nasce com o pedido e só mostra esse pedido. Token inválido ou restaurante suspenso devolve 404.",
        params: publicOrderParamsSchema,
      },
    },
    controller.getPublicOrder.bind(controller),
  );

  fastify.post(
    "/public/orders/:publicToken/review",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
      schema: {
        tags: ["Orders"],
        summary: "Avaliar um pedido entregue",
        description:
          "Rota pública. Só aceita a avaliação quando o pedido está DELIVERED e ainda não foi avaliado. A nota do atendimento vai de 1 a 5.",
        params: publicOrderParamsSchema,
        body: orderReviewSchema,
      },
    },
    controller.reviewPublicOrder.bind(controller),
  );

  // --- Rotas Privadas (Gestão / Cozinha) ---
  fastify.get(
    "/restaurants/:restaurantId/orders",
    {
      onRequest: authorize(["ADMIN", "KITCHEN"]),
      schema: {
        tags: ["Orders"],
        summary: "Listar pedidos do dia",
        description:
          "Requer JWT de ADMIN ou KITCHEN, limitado ao restaurante do token. Devolve só os pedidos criados desde a meia-noite local do servidor. O restaurantId do caminho tem de ser o do token. O filtro status continua disponível. SUPER_ADMIN não opera pedidos do dia a dia.",
        security: [{ bearerAuth: [] }],
        params: listOrdersParamsSchema,
        querystring: listOrdersQuerySchema,
      },
    },
    controller.listOrders.bind(controller)
  );

  fastify.get(
    "/restaurants/:restaurantId/sales",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Orders"],
        summary: "Vendas do restaurante",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. O intervalo usa o fuso do estabelecimento: hoje, os últimos 7 dias ou o mês corrente. Devolve totais, estados, vendas por dia e os pratos mais vendidos.",
        security: [{ bearerAuth: [] }],
        params: listOrdersParamsSchema,
        querystring: salesQuerySchema,
      },
    },
    controller.sales.bind(controller),
  );

  fastify.get(
    "/orders/:orderId",
    {
      onRequest: authorize(["ADMIN", "KITCHEN"]),
      schema: {
        tags: ["Orders"],
        summary: "Ler um pedido",
        description:
          "Requer JWT de ADMIN ou KITCHEN, limitado ao restaurante do token. O pedido tem de pertencer ao restaurante do token.",
        security: [{ bearerAuth: [] }],
        params: updateOrderStatusParamsSchema,
      },
    },
    controller.getOrder.bind(controller),
  );

  fastify.patch(
    "/orders/:orderId/status",
    {
      onRequest: authorize(["ADMIN", "KITCHEN"]),
      schema: {
        tags: ["Orders"],
        summary: "Alterar o estado do pedido",
        description:
          "Requer JWT de ADMIN ou KITCHEN, limitado ao restaurante do token. O pedido tem de pertencer ao restaurante do token. Só avança um passo: pending, preparing, ready, delivered. Saltar estado devolve 409.",
        security: [{ bearerAuth: [] }],
        params: updateOrderStatusParamsSchema,
        body: updateOrderStatusSchema,
      },
    },
    controller.updateStatus.bind(controller)
  );

  // --- WebSocket Protegido por Autenticação ---
  fastify.get(
    "/ws/kitchen/:restaurantId",
    {
      websocket: true,
      onRequest: authorize(["ADMIN", "KITCHEN"]),
      schema: {
        tags: ["Orders"],
        summary: "Canal em tempo real da cozinha",
        description:
          "WebSocket. Requer JWT de ADMIN ou KITCHEN no header Authorization ou no subprotocolo Sec-WebSocket-Protocol com o valor bearer.<token>. O servidor devolve esse mesmo subprotocolo no handshake. O restaurantId tem de ser o do token. Eventos: CONNECTED, NEW_ORDER, ORDER_STATUS_UPDATED, MENU_UPDATED, ERROR.",
        security: [{ bearerAuth: [] }],
        params: listOrdersParamsSchema,
      },
    },
    (connection, request) => {
      const socket = (connection as any)?.socket ?? connection;
      const { restaurantId } = request.params as { restaurantId: string };
      const user = request.user;

      // Trava Multi-Tenant: Garante que o utilizador só se conecta à sala do SEU próprio restaurante
      if (user.restaurantId !== restaurantId) {
        socket.send(
          JSON.stringify({
            event: "ERROR",
            message: "Acesso negado ao canal em tempo real deste restaurante.",
          })
        );
        socket.close();
        return;
      }

      if (!socket || typeof socket.on !== "function") {
        request.log.error("WebSocket connection inválida ou não inicializada.");
        return;
      }

      // Registar conexão na sala do restaurante
      socketManager.addConnection(restaurantId, socket);

      // Mensagem de confirmação de conexão
      socket.send(
        JSON.stringify({
          event: "CONNECTED",
          message: `Conectado com sucesso ao canal do restaurante ${restaurantId}`,
        })
      );
    }
  );

  fastify.get(
    "/ws/public/:restaurantId",
    {
      websocket: true,
      schema: {
        tags: ["Orders"],
        summary: "Canal público do menu e do carrinho da mesa",
        description:
          "WebSocket só de leitura do menu, mais alterações do carrinho quando a query mesa é o qrToken de uma mesa activa deste restaurante. Não aceita JWT. Eventos enviados: CONNECTED, MENU_UPDATED, ORDER_STATUS_UPDATED, CART_UPDATED, CART_REJECTED. O cliente só pode alterar o carrinho da mesa resolvida por esse token.",
        params: listOrdersParamsSchema,
      },
    },
    async (connection, request) => {
      const socket = (connection as { socket?: typeof connection }).socket ?? connection;
      const parsedId = z.uuid().safeParse((request.params as { restaurantId?: string }).restaurantId);
      if (!parsedId.success || !socket || typeof socket.on !== "function") {
        socket?.close();
        return;
      }

      const restaurantId = parsedId.data;
      const restaurant = await prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: {
          id: true,
          suspended: true,
          archivedAt: true,
          sharedCartEnabled: true,
          subscriptionStatus: true,
          pastDueAt: true,
        },
      });
      if (!restaurant || restaurantClosed(restaurant)) {
        socket.close();
        return;
      }
      try {
        await assertSubscriptionOpen(restaurant);
      } catch {
        socket.close();
        return;
      }

      const mesa = typeof (request.query as { mesa?: unknown }).mesa === "string"
        ? (request.query as { mesa: string }).mesa
        : null;
      const table = mesa
        ? await prisma.table.findFirst({
            where: { qrToken: mesa, restaurantId, active: true },
            select: { id: true },
          })
        : null;
      const resolvedTableId = table?.id ?? null;
      const cartTableId = restaurant.sharedCartEnabled ? resolvedTableId : null;

      socket.on("message", (raw: unknown) => {
        if (!allowCartMessage(socket)) {
          socketManager.send(socket as never, "CART_REJECTED", {
            error: "Demasiadas atualizações. Espera um momento.",
            opId: null,
            cart: { lines: [] },
          });
          return;
        }
        void handleCartMessage(socket, restaurantId, cartTableId, raw);
      });
      socketManager.addGuest(restaurantId, resolvedTableId, socket);
      socket.send(JSON.stringify({ event: "CONNECTED", data: { restaurantId, tableId: cartTableId } }));
      if (cartTableId) {
        const cart = await readCart(restaurantId, cartTableId);
        socket.send(JSON.stringify({ event: "CART_UPDATED", data: { ...cart, opId: null } }));
      }
    },
  );
}

async function handleCartMessage(
  socket: { send: (payload: string) => void; readyState?: number },
  restaurantId: string,
  tableId: string | null,
  raw: unknown,
) {
  let opId: string | null = null;
  if (!tableId) {
    socketManager.send(socket as never, "CART_REJECTED", {
      error: "Esta mesa não tem carrinho partilhado.",
      opId,
      cart: { lines: [] },
    });
    return;
  }

  try {
    const text = typeof raw === "string" ? raw : Buffer.isBuffer(raw) ? raw.toString() : String(raw);
    const parsed = cartOpSchema.parse(JSON.parse(text));
    opId = parsed.opId ?? null;
    await applyCartOp({ ...parsed, restaurantId, tableId });
  } catch (error) {
    const cart = await readCart(restaurantId, tableId).catch(() => ({ lines: [] as never[] }));
    const message = error instanceof Error && error.message === "ITEM_UNAVAILABLE"
      ? "Este prato está esgotado."
      : "Não foi possível atualizar o carrinho.";
    socketManager.send(socket as never, "CART_REJECTED", { error: message, opId, cart });
  }
}