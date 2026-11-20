import Stripe from "stripe";
import { prisma } from "../../lib/prisma.js";
import { restaurantIdForWrite } from "../../lib/tenant.js";
import { MONTHLY_PLAN, mrrForActiveCount, publicPlans } from "./plans.js";
import { pastDueStamp } from "../../lib/subscription.js";
import { billingFailure, stripeClient } from "./stripe.js";
import { platformSettings } from "../../lib/platform-settings.js";
import type { SubscriptionStatus } from "../../generated/prisma/client.js";

type AuthUser = { role: string; restaurantId: string | null; sub: string };

function appUrl() {
  return (process.env.PUBLIC_APP_URL?.trim() || "http://localhost:3000").replace(/\/$/, "");
}

function mapStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  if (status === "active" || status === "trialing") return "ACTIVE";
  if (status === "past_due" || status === "unpaid") return "PAST_DUE";
  if (status === "canceled" || status === "incomplete_expired") return "CANCELED";
  return "INCOMPLETE";
}

async function restaurantForUser(user: AuthUser) {
  const restaurantId = restaurantIdForWrite(user);
  const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
  if (!restaurant) throw new Error("RESTAURANT_NOT_FOUND");
  if (restaurant.archivedAt) throw new Error("RESTAURANT_ARCHIVED");
  return restaurant;
}

export async function billingSnapshot(user: AuthUser) {
  const restaurant = await restaurantForUser(user);
  return {
    plan: restaurant.plan,
    subscriptionStatus: restaurant.subscriptionStatus,
    stripeLinked: Boolean(restaurant.stripeCustomerId),
    plans: publicPlans(await currentPlanCents()),
  };
}

async function currentPlanCents() {
  const settings = await platformSettings();
  return settings.monthlyPriceCents;
}

export async function startCheckout(user: AuthUser) {
  const restaurant = await restaurantForUser(user);
  const settings = await platformSettings();
  try {
    const stripe = stripeClient();
    let customerId = restaurant.stripeCustomerId;
    if (!customerId) {
      const payer = await prisma.user.findUnique({
        where: { id: user.sub },
        select: { email: true },
      });
      const customer = await stripe.customers.create({
        email: payer?.email,
        name: restaurant.name,
        metadata: { restaurantId: restaurant.id },
      });
      customerId = customer.id;
      await prisma.restaurant.update({
        where: { id: restaurant.id },
        data: { stripeCustomerId: customerId },
      });
    }

    const session = await stripe.checkout.sessions.create({
      ui_mode: "hosted_page",
      mode: "subscription",
      customer: customerId,
      billing_address_collection: "auto",
      phone_number_collection: { enabled: false },
      automatic_tax: { enabled: false },
      allow_promotion_codes: false,
      payment_method_collection: "always",
      submit_type: "auto",
      locale: "pt",
      integration_identifier: "hosted_mobile_app_0001",
      origin_context: "mobile_app",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: settings.defaultCurrency.toLowerCase(),
            unit_amount: settings.monthlyPriceCents,
            recurring: { interval: "month" },
            product_data: {
              name: MONTHLY_PLAN.name,
              metadata: { plan: MONTHLY_PLAN.code },
            },
          },
        },
      ],
      success_url: `${appUrl()}/admin?billing=success`,
      cancel_url: `${appUrl()}/admin?billing=cancel`,
      client_reference_id: restaurant.id,
      metadata: { restaurantId: restaurant.id, plan: MONTHLY_PLAN.code },
      subscription_data: { metadata: { restaurantId: restaurant.id, plan: MONTHLY_PLAN.code } },
    });

    if (!session.url) throw new Error("BILLING_PROVIDER_ERROR");
    return { url: session.url };
  } catch (error) {
    if (error instanceof Error && error.message === "BILLING_NOT_CONFIGURED") throw error;
    if (error instanceof Error && error.message === "BILLING_PROVIDER_ERROR") throw error;
    throw billingFailure(error);
  }
}

export async function refreshBilling(user: AuthUser) {
  const restaurant = await restaurantForUser(user);
  if (restaurant.stripeCustomerId) {
    try {
      const stripe = stripeClient();
      const list = await stripe.subscriptions.list({
        customer: restaurant.stripeCustomerId,
        status: "all",
        limit: 10,
      });
      const rank: Record<string, number> = { active: 5, trialing: 5, past_due: 4, unpaid: 3, incomplete: 2, paused: 1, canceled: 1 };
      const [latest] = [...list.data].sort(
        (left, right) => (rank[right.status] ?? 0) - (rank[left.status] ?? 0) || right.created - left.created,
      );
      if (latest) await syncSubscription(latest);
    } catch (error) {
      if (error instanceof Error && error.message === "BILLING_NOT_CONFIGURED") throw error;
      throw billingFailure(error);
    }
  }
  return billingSnapshot(user);
}

export async function startPortal(user: AuthUser) {
  const restaurant = await restaurantForUser(user);
  if (!restaurant.stripeCustomerId) throw new Error("BILLING_NO_CUSTOMER");
  try {
    const stripe = stripeClient();
    const session = await stripe.billingPortal.sessions.create({
      customer: restaurant.stripeCustomerId,
      return_url: `${appUrl()}/admin`,
    });
    return { url: session.url };
  } catch (error) {
    if (error instanceof Error && error.message === "BILLING_NOT_CONFIGURED") throw error;
    throw billingFailure(error);
  }
}

export async function syncSubscription(subscription: Stripe.Subscription) {
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
  const restaurantId = subscription.metadata.restaurantId;
  const restaurant = restaurantId
    ? await prisma.restaurant.findUnique({ where: { id: restaurantId } })
    : await prisma.restaurant.findUnique({ where: { stripeCustomerId: customerId } });
  if (!restaurant) return;

  const nextStatus = mapStatus(subscription.status);
  await prisma.restaurant.update({
    where: { id: restaurant.id },
    data: {
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscription.id,
      ...(restaurant.planLocked
        ? {}
        : {
            subscriptionStatus: nextStatus,
            pastDueAt: pastDueStamp(restaurant, nextStatus),
            plan: MONTHLY_PLAN.code,
          }),
    },
  });
}

export async function applyCheckoutSession(session: Stripe.Checkout.Session) {
  const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
  if (!subscriptionId) return;
  const stripe = stripeClient();
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  if (session.metadata?.restaurantId && !subscription.metadata.restaurantId) {
    subscription.metadata.restaurantId = session.metadata.restaurantId;
  }
  await syncSubscription(subscription);
}

export function mrrFromActiveCount(count: number, cents: number) {
  return mrrForActiveCount(count, cents);
}
