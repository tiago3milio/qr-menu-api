import { recordAudit } from "../../lib/audit.js";
import { platformSettings } from "../../lib/platform-settings.js";
import { prisma } from "../../lib/prisma.js";
import { socketManager } from "../../lib/websocket.js";
import { mrrFromActiveCount } from "../billing/billing.service.js";
import { pastDueStamp } from "../../lib/subscription.js";
import { settingsSchema, tenantAccessSchema, userListQuerySchema } from "./platform.schema.js";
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

  const [restaurants, ordersToday, volume] = await Promise.all([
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
      mrr: mrrFromActiveCount(subscribed.length),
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

export async function setUserActive(actorId: string, userId: string, active: boolean) {
  if (actorId === userId) throw new Error("USER_SELF");
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true },
  });
  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.role === "SUPER_ADMIN") throw new Error("USER_PROTECTED");

  const updated = await prisma.user.update({
    where: { id: userId },
    data: { active },
    select: userSelect,
  });
  await recordAudit({
    actorId,
    action: active ? "USER_REACTIVATED" : "USER_SUSPENDED",
    targetType: "user",
    targetId: userId,
    payload: { active },
  });
  return updated;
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
    select: { id: true, name: true, email: true, role: true, restaurantId: true, active: true },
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
