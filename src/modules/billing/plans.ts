import { platformSettings } from "../../lib/platform-settings.js";

export const MONTHLY_PLAN = {
  code: "ESSENCIAL",
  name: "Mensal",
  description: "Ementa pública, mesas, pedidos e cozinha, com cobrança todos os meses.",
} as const;

export type PlanCode = (typeof MONTHLY_PLAN)["code"];

export async function currentMonthlyCents() {
  const settings = await platformSettings();
  return settings.monthlyPriceCents;
}

export function publicPlans(cents: number) {
  return [
    {
      code: MONTHLY_PLAN.code,
      name: MONTHLY_PLAN.name,
      description: MONTHLY_PLAN.description,
      monthlyAmount: (cents / 100).toFixed(2),
    },
  ];
}

export function mrrForActiveCount(count: number, cents: number) {
  return ((count * cents) / 100).toFixed(2);
}
