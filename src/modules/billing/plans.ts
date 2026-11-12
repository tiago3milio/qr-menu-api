export const MONTHLY_PLAN = {
  code: "ESSENCIAL",
  name: "Mensal",
  description: "Ementa pública, mesas, pedidos e cozinha, com cobrança todos os meses.",
} as const;

export type PlanCode = (typeof MONTHLY_PLAN)["code"];

const DEFAULT_MONTHLY_CENTS = 2900;

export function monthlyCents() {
  const raw = Number(process.env.PLAN_MONTHLY_CENTS?.trim() || DEFAULT_MONTHLY_CENTS);
  if (!Number.isInteger(raw) || raw < 100) return DEFAULT_MONTHLY_CENTS;
  return raw;
}

export function publicPlans() {
  return [
    {
      code: MONTHLY_PLAN.code,
      name: MONTHLY_PLAN.name,
      description: MONTHLY_PLAN.description,
      monthlyAmount: (monthlyCents() / 100).toFixed(2),
    },
  ];
}

export function priceId() {
  const id = process.env.STRIPE_PRICE_ID?.trim();
  if (!id) throw new Error("BILLING_NOT_CONFIGURED");
  return id;
}

export function mrrForActiveCount(count: number) {
  return ((count * monthlyCents()) / 100).toFixed(2);
}
