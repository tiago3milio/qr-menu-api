import { z } from "zod";

const timezone = z
  .string()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      Intl.DateTimeFormat("en-GB", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, { message: "Fuso horário inválido." });

export const userListQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  role: z.enum(["SUPER_ADMIN", "ADMIN"]).optional(),
  restaurantId: z.uuid().optional(),
});

export const userParamsSchema = z.object({
  userId: z.uuid("ID do utilizador inválido."),
});

export const userActiveSchema = z.object({
  active: z.boolean(),
});

export const tenantAccessSchema = z
  .object({
    plan: z.literal("ESSENCIAL").optional(),
    subscriptionStatus: z.enum(["NONE", "INCOMPLETE", "ACTIVE", "PAST_DUE", "CANCELED"]).optional(),
    planLocked: z.boolean().optional(),
    maxTables: z.number().int().min(1).max(500).nullable().optional(),
    sharedCartEnabled: z.boolean().optional(),
    smartCategoriesEnabled: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Nada para atualizar.",
  });

export const impersonateSchema = z.object({
  userId: z.uuid("ID do utilizador inválido."),
});

export const impersonationEndSchema = z.object({
  targetUserId: z.uuid().optional(),
});

export const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const settingsSchema = z.object({
  defaultTimezone: timezone,
  defaultCurrency: z.enum(["EUR", "USD", "GBP"]),
  supportedLanguages: z.array(z.enum(["pt", "en", "es", "fr"])).min(1).max(4),
});
