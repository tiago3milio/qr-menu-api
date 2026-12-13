import bcrypt from "bcryptjs";
import { recordAudit } from "../../lib/audit.js";
import { platformSettings } from "../../lib/platform-settings.js";
import { prisma } from "../../lib/prisma.js";
import { socketManager } from "../../lib/websocket.js";
import { mrrFromActiveCount } from "../billing/billing.service.js";
import { pastDueStamp } from "../../lib/subscription.js";
import { createUserSchema, settingsSchema, tenantAccessSchema, updateUserSchema, userListQuerySchema } from "./platform.schema.js";
import type { z } from "zod";

const userSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  active: true,
  restaurantId: true,
  createdAt: true,
  restaurant: { select: { name: true, slug: true } },
} as const;

const IMPERSONATION_SECONDS = 15 * 60;

export async function platformSnapshot() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const [restaurants, ordersToday, volume, settings] = await Promise.all([
    prisma.restaurant.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        suspended: true,
        archivedAt: true,
        plan: true,
        subscriptionStatus: true,
        planLocked: true,
        maxTables: true,
        sharedCartEnabled: true,
        smartCategoriesEnabled: true,
        timezone: true,
        createdAt: true,
        _count: { select: { tables: true, items: true, orders: true } },
        users: {
          where: { role: "ADMIN" },
          orderBy: { createdAt: "asc" },
          select: { id: true, name: true, email: true },
          take: 1,
        },
      },
    }),
    prisma.order.count({ where: { createdAt: { gte: start } } }),
    prisma.order.aggregate({
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    platformSettings(),
  ]);

  const operating = restaurants.filter((restaurant) => !restaurant.archivedAt);
  const activeRestaurants = operating.filter((restaurant) => !restaurant.suspended).length;
  const subscribed = restaurants.filter(
    (restaurant) => restaurant.subscriptionStatus === "ACTIVE" && !restaurant.archivedAt,
  );
  const gmv = volume._sum.totalAmount == null ? "0.00" : Number(volume._sum.totalAmount).toFixed(2);

  return {
    metrics: {
      activeRestaurants,
      suspendedRestaurants: operating.length - activeRestaurants,
      archivedRestaurants: restaurants.length - operating.length,
      ordersToday,
      totalOrders: volume._count._all,
      gmv,
      mrr: mrrFromActiveCount(subscribed.length, settings.monthlyPriceCents),
    },
    restaurants: restaurants.map(({ users, ...restaurant }) => ({
      ...restaurant,
      admin: users[0] ?? null,
    })),
  };
}

export async function listUsers(query: z.infer<typeof userListQuerySchema>) {
  const needle = query.q?.trim();
  return prisma.user.findMany({
    where: {
      ...(query.role ? { role: query.role } : {}),
      ...(query.restaurantId ? { restaurantId: query.restaurantId } : {}),
      ...(needle
        ? {
            OR: [
              { name: { contains: needle, mode: "insensitive" } },
              { email: { contains: needle, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    select: userSelect,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

async function assertAnotherSuperAdmin(exceptId: string) {
  const remaining = await prisma.user.count({
    where: { role: "SUPER_ADMIN", id: { not: exceptId } },
  });
  if (remaining === 0) throw new Error("USER_LAST_SUPER");
}

async function assertRestaurant(restaurantId: string | null | undefined) {
  if (!restaurantId) return;
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { id: true },
  });
  if (!restaurant) throw new Error("RESTAURANT_NOT_FOUND");
}

async function assertEmailFree(email: string, exceptId?: string) {
  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (existing) throw new Error("EMAIL_ALREADY_EXISTS");
}

export async function createUser(actorId: string, body: z.infer<typeof createUserSchema>) {
  const email = body.email.trim().toLowerCase();
  const role = body.role;
  const restaurantId = role === "SUPER_ADMIN" ? null : (body.restaurantId ?? null);
  await assertEmailFree(email);
  await assertRestaurant(restaurantId);
  const created = await prisma.user.create({
    data: {
      name: body.name.trim(),
      email,
      passwordHash: await bcrypt.hash(body.password, 10),
      role,
      restaurantId,
      active: body.active ?? true,
    },
    select: userSelect,
  });
  await recordAudit({
    actorId,
    action: "USER_CREATED",
    targetType: "user",
    targetId: created.id,
    payload: { email, role, restaurantId },
  });
  return created;
}

export async function updateUser(actorId: string, userId: string, body: z.infer<typeof updateUserSchema>) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, restaurantId: true, email: true },
  });
  if (!user) throw new Error("USER_NOT_FOUND");

  const nextRole = body.role ?? user.role;
  if (actorId === userId && (body.role && body.role !== "SUPER_ADMIN" || body.active === false)) {
    throw new Error("USER_SELF");
  }
  if (user.role === "SUPER_ADMIN" && nextRole !== "SUPER_ADMIN") {
    await assertAnotherSuperAdmin(userId);
  }
  if (body.active === false && user.role === "SUPER_ADMIN" && nextRole === "SUPER_ADMIN") {
    const activeOthers = await prisma.user.count({
      where: { role: "SUPER_ADMIN", active: true, id: { not: userId } },
    });
    if (activeOthers === 0) throw new Error("USER_LAST_SUPER");
  }

  const email = body.email?.trim().toLowerCase();
  if (email && email !== user.email.toLowerCase()) await assertEmailFree(email, userId);

  const restaurantId = nextRole === "SUPER_ADMIN" ? null : body.restaurantId === undefined ? user.restaurantId : body.restaurantId;
  if (nextRole !== "SUPER_ADMIN") await assertRestaurant(restaurantId);

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(body.name !== undefined ? { name: body.name.trim() } : {}),
      ...(email ? { email } : {}),
      ...(body.password
        ? { passwordHash: await bcrypt.hash(body.password, 10), tokenVersion: { increment: 1 } }
        : {}),
      ...(body.role !== undefined ? { role: body.role } : {}),
      ...(body.active !== undefined ? { active: body.active } : {}),
      restaurantId,
    },
    select: userSelect,
  });
  await recordAudit({
    actorId,
    action: body.active === false ? "USER_SUSPENDED" : body.active === true && body.role === undefined && body.name === undefined && body.email === undefined && body.password === undefined && body.restaurantId === undefined ? "USER_REACTIVATED" : "USER_UPDATED",
    targetType: "user",
    targetId: userId,
    payload: {
      ...(body.name !== undefined ? { name: body.name.trim() } : {}),
      ...(email ? { email } : {}),
      ...(body.role !== undefined ? { role: body.role } : {}),
      ...(body.active !== undefined ? { active: body.active } : {}),
      ...(body.restaurantId !== undefined || nextRole === "SUPER_ADMIN" ? { restaurantId } : {}),
      ...(body.password ? { password: true } : {}),
    },
  });
  return updated;
}

export async function deleteUser(actorId: string, userId: string) {
  if (actorId === userId) throw new Error("USER_SELF");
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, email: true },
  });
  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.role === "SUPER_ADMIN") await assertAnotherSuperAdmin(userId);
  await prisma.user.delete({ where: { id: userId } });
  await recordAudit({
    actorId,
    action: "USER_DELETED",
    targetType: "user",
    targetId: userId,
    payload: { email: user.email, role: user.role },
  });
}

export async function updateTenantAccess(
  actorId: string,
  restaurantId: string,
  body: z.infer<typeof tenantAccessSchema>,
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { id: true, subscriptionStatus: true, pastDueAt: true },
  });
  if (!restaurant) throw new Error("RESTAURANT_NOT_FOUND");

  const updated = await prisma.restaurant.update({
    where: { id: restaurantId },
    data: {
      ...body,
      ...(body.subscriptionStatus
        ? { pastDueAt: pastDueStamp(restaurant, body.subscriptionStatus) }
        : {}),
    },
    select: {
      id: true,
      plan: true,
      subscriptionStatus: true,
      planLocked: true,
      maxTables: true,
      sharedCartEnabled: true,
      smartCategoriesEnabled: true,
    },
  });
  await recordAudit({
    actorId,
    action: "PLAN_OVERRIDE",
    targetType: "restaurant",
    targetId: restaurantId,
    payload: body,
  });
  return updated;
}

export async function connectionSnapshot() {
  const rows = socketManager.snapshot();
  const restaurants = rows.length
    ? await prisma.restaurant.findMany({
        where: { id: { in: rows.map((row) => row.restaurantId) } },
        select: { id: true, name: true, slug: true },
      })
    : [];
  const names = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant]));
  const connections = rows.map((row) => ({
    ...row,
    name: names.get(row.restaurantId)?.name ?? null,
    slug: names.get(row.restaurantId)?.slug ?? null,
  }));
  return {
    totals: {
      kitchen: connections.reduce((sum, row) => sum + row.kitchen, 0),
      publicClients: connections.reduce((sum, row) => sum + row.publicClients, 0),
      tableClients: connections.reduce((sum, row) => sum + row.tableClients, 0),
    },
    connections,
  };
}

export async function listAudit(limit = 40) {
  return prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      action: true,
      targetType: true,
      targetId: true,
      payload: true,
      createdAt: true,
      actor: { select: { id: true, name: true, email: true, role: true } },
    },
  });
}

export async function readSettings() {
  return platformSettings();
}

export async function updateSettings(actorId: string, body: z.infer<typeof settingsSchema>) {
  const settings = await prisma.platformSetting.upsert({
    where: { id: "default" },
    update: body,
    create: { id: "default", ...body },
  });
  await recordAudit({
    actorId,
    action: "SETTINGS_UPDATED",
    targetType: "platform",
    targetId: "default",
    payload: body,
  });
  return settings;
}

export async function beginImpersonation(actorId: string, userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, role: true, restaurantId: true, active: true, tokenVersion: true },
  });
  if (!user) throw new Error("USER_NOT_FOUND");
  if (!user.active) throw new Error("USER_INACTIVE");
  if (user.role === "SUPER_ADMIN" || user.id === actorId) throw new Error("IMPERSONATION_FORBIDDEN");

  await recordAudit({
    actorId,
    action: "IMPERSONATION_STARTED",
    targetType: "user",
    targetId: user.id,
    payload: { role: user.role, restaurantId: user.restaurantId },
  });

  return {
    account: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      restaurantId: user.restaurantId,
    },
    tokenVersion: user.tokenVersion,
    expiresIn: IMPERSONATION_SECONDS,
  };
}

export async function endImpersonation(actorId: string, targetUserId?: string) {
  await recordAudit({
    actorId,
    action: "IMPERSONATION_ENDED",
    targetType: "user",
    targetId: targetUserId ?? null,
    payload: targetUserId ? { targetUserId } : undefined,
  });
}
