import type { SubscriptionStatus } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";

export const PAST_DUE_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

type SubscriptionSlice = {
  id: string;
  subscriptionStatus: SubscriptionStatus;
  pastDueAt?: Date | null;
};

export function subscriptionServes(restaurant: SubscriptionSlice, now = Date.now()) {
  if (restaurant.subscriptionStatus === "ACTIVE") return true;
  if (restaurant.subscriptionStatus !== "PAST_DUE") return false;
  if (!restaurant.pastDueAt) return true;
  return now - restaurant.pastDueAt.getTime() < PAST_DUE_GRACE_MS;
}

export function pastDueStamp(
  current: { subscriptionStatus: SubscriptionStatus; pastDueAt?: Date | null },
  next: SubscriptionStatus,
) {
  if (next !== "PAST_DUE") return null;
  if (current.subscriptionStatus === "PAST_DUE" && current.pastDueAt) return current.pastDueAt;
  return new Date();
}

/**
 * O estabelecimento recebe pedidos com subscrição ativa.
 * PAST_DUE fica aberta durante a tolerância e passa a CANCELED quando ela acaba.
 * O menu público continua visível quando o resultado é false.
 */
export async function subscriptionOpen(restaurant: SubscriptionSlice) {
  if (restaurant.subscriptionStatus === "PAST_DUE" && !restaurant.pastDueAt) {
    await prisma.restaurant.update({
      where: { id: restaurant.id },
      data: { pastDueAt: new Date() },
    });
    return true;
  }

  if (
    restaurant.subscriptionStatus === "PAST_DUE" &&
    restaurant.pastDueAt &&
    Date.now() - restaurant.pastDueAt.getTime() >= PAST_DUE_GRACE_MS
  ) {
    await prisma.restaurant.update({
      where: { id: restaurant.id },
      data: { subscriptionStatus: "CANCELED", pastDueAt: null },
    });
    return false;
  }

  return subscriptionServes(restaurant);
}

export async function assertSubscriptionOpen(restaurant: SubscriptionSlice) {
  if (!(await subscriptionOpen(restaurant))) {
    throw new Error("SUBSCRIPTION_INACTIVE");
  }
}
