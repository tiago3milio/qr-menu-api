import { z } from 'zod';

// Validação para criar restaurante
export const createRestaurantSchema = z.object({
  name: z.string().min(2, 'O nome deve ter pelo menos 2 caracteres.'),
  slug: z.string().min(2, 'O slug deve ter pelo menos 2 caracteres.').transform(v => v.toLowerCase().replace(/\s+/g, '-')),
  logoUrl: z.string().url('URL do logo inválida.').optional(),
});

// Validação para criar mesas em lote (ex.: criar de 1 a 10)
export const createTablesSchema = z.object({
  restaurantId: z.uuid('ID do restaurante inválido.'),
  count: z.number().int().min(1, 'Deve criar pelo menos 1 mesa.').max(100, 'Máximo de 100 mesas por lote.'),
});

export type CreateRestaurantInput = z.infer<typeof createRestaurantSchema>;
export type CreateTablesInput = z.infer<typeof createTablesSchema>;