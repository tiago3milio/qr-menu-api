import { z } from 'zod';

const hexColor = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Cor inválida. Use o formato #RRGGBB.');

// Validação para criar restaurante
export const tenantAdminSchema = z.object({
  name: z.string().min(2, 'O nome do gestor deve ter pelo menos 2 caracteres.'),
  email: z.email('Email do gestor inválido.'),
});

export const createRestaurantSchema = z.object({
  name: z.string().min(2, 'O nome deve ter pelo menos 2 caracteres.'),
  slug: z.string().min(2, 'O slug deve ter pelo menos 2 caracteres.').transform(v => v.toLowerCase().replace(/\s+/g, '-')),
  logoUrl: z.string().url('URL do logo inválida.').optional(),
  admin: tenantAdminSchema.optional(),
});

// Validação para criar mesas em lote (ex.: criar de 1 a 10)
export const createTablesSchema = z.object({
  restaurantId: z.uuid('ID do restaurante inválido.').optional(),
  count: z.number().int().min(1, 'Deve criar pelo menos 1 mesa.').max(100, 'Máximo de 100 mesas por lote.'),
});

export const qrTokenParamsSchema = z.object({
  qrToken: z.uuid('QR Code inválido.'),
});

export const updateRestaurantSchema = z
  .object({
    name: z.string().min(2, 'O nome deve ter pelo menos 2 caracteres.').optional(),
    slug: z
      .string()
      .min(2, 'O slug deve ter pelo menos 2 caracteres.')
      .transform((value) => value.toLowerCase().replace(/\s+/g, '-'))
      .optional(),
    logoUrl: z.string().url('URL do logo inválida.').nullable().optional(),
    primaryColor: hexColor.nullable().optional(),
    accentColor: hexColor.nullable().optional(),
    openingHours: z.string().max(200, 'O horário é demasiado longo.').nullable().optional(),
    timezone: z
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
      }, { message: "Fuso horário inválido." })
      .optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Nada para atualizar.',
  });

export const suspendRestaurantSchema = z.object({
  suspended: z.boolean(),
});

export const archiveRestaurantSchema = z.object({
  archived: z.boolean(),
});

export const tenantIdentitySchema = z.object({
  name: z.string().min(2, 'O nome deve ter pelo menos 2 caracteres.'),
  slug: z
    .string()
    .min(2, 'O slug deve ter pelo menos 2 caracteres.')
    .transform((value) => value.toLowerCase().replace(/\s+/g, '-')),
});

export const restaurantParamsSchema = z.object({
  restaurantId: z.uuid('ID do restaurante inválido.'),
});

export const tableParamsSchema = z.object({
  tableId: z.uuid('ID da mesa inválido.'),
});

export const updateTableSchema = z.object({
  active: z.boolean(),
});

export type UpdateRestaurantInput = z.infer<typeof updateRestaurantSchema>;
export type CreateRestaurantInput = z.infer<typeof createRestaurantSchema>;
export type TenantAdminInput = z.infer<typeof tenantAdminSchema>;
export type TenantIdentityInput = z.infer<typeof tenantIdentitySchema>;
export type CreateTablesInput = z.infer<typeof createTablesSchema>;
export type CreateTablesCommand = {
  restaurantId: string;
  count: number;
};