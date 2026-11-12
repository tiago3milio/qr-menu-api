import Stripe from "stripe";

export function stripeClient() {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error("BILLING_NOT_CONFIGURED");
  }
  return new Stripe(secretKey);
}

export function billingFailure(error: unknown) {
  const failure = new Error("BILLING_PROVIDER_ERROR");
  const message = error instanceof Error ? error.message : "";
  if (message && !/sk_|rk_|whsec_/.test(message)) {
    failure.cause = message;
  }
  return failure;
}
