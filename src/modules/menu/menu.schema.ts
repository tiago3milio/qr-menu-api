import { z } from 'zod';

// Validação para Categorias
export const createCategorySchema = z.object({
  restaurantId: z.uuid('ID de restaurante inválido.').optional(),
  name: z.string().min(2, 'O nome da categoria deve ter pelo menos 2 caracteres.'),
  sortOrder: z.number().int().optional().default(0),
});

export const menuSlugParamsSchema = z.object({
  slug: z.string().min(2, 'Slug inválido.').transform((value) => value.toLowerCase()),
});

export const menuRestaurantParamsSchema = z.object({
  restaurantId: z.uuid('ID de restaurante inválido.'),
});

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Usa o formato HH:mm.");

export const suggestionInputSchema = z.object({
  suggestedItemId: z.uuid("ID do prato sugerido inválido."),
  kind: z.enum(["PAIR", "EXTRA"]),
});

// Validação para Produtos/Itens do Menu
export const createMenuItemSchema = z.object({
  restaurantId: z.uuid('ID de restaurante inválido.').optional(),
  categoryId: z.uuid('ID de categoria inválido.'),
  name: z.string().min(2, 'O nome do item deve ter pelo menos 2 caracteres.'),
  description: z.string().optional(),
  price: z.number().min(0, 'O preço não pode ser negativo.'),
  imageUrl: z.string().url('URL de imagem inválida.').optional(),
  sortOrder: z.number().int().optional().default(0),
  soldOut: z.boolean().optional().default(false),
  isVegan: z.boolean().optional().default(false),
  isGlutenFree: z.boolean().optional().default(false),
  stockCount: z.number().int().min(0).nullable().optional(),
  suggestions: z.array(suggestionInputSchema).max(8).optional(),
});

const hasChange = (data: Record<string, unknown>) =>
  Object.values(data).some((value) => value !== undefined);

export const categoryParamsSchema = z.object({
  categoryId: z.uuid('ID de categoria inválido.'),
});

export const itemParamsSchema = z.object({
  itemId: z.uuid('ID de item inválido.'),
});

export const updateCategorySchema = z
  .object({
    name: z.string().min(2, 'O nome da categoria deve ter pelo menos 2 caracteres.').optional(),
    sortOrder: z.number().int().optional(),
    active: z.boolean().optional(),
    soldOut: z.boolean().optional(),
    availableFrom: clock.nullable().optional(),
    availableUntil: clock.nullable().optional(),
  })
  .refine(hasChange, { message: 'Nada para atualizar.' })
  .refine((data) => windowIsComplete(data.availableFrom, data.availableUntil), {
    message: 'Indica a hora de início e de fim, ou deixa ambas vazias.',
  });

export const updateMenuItemSchema = z
  .object({
    categoryId: z.uuid('ID de categoria inválido.').optional(),
    name: z.string().min(2, 'O nome do item deve ter pelo menos 2 caracteres.').optional(),
    description: z.string().nullable().optional(),
    price: z.number().min(0, 'O preço não pode ser negativo.').optional(),
    imageUrl: z.string().url('URL de imagem inválida.').nullable().optional(),
    sortOrder: z.number().int().optional(),
    active: z.boolean().optional(),
    soldOut: z.boolean().optional(),
    isVegan: z.boolean().optional(),
    isGlutenFree: z.boolean().optional(),
    stockCount: z.number().int().min(0).nullable().optional(),
    suggestions: z.array(suggestionInputSchema).max(8).optional(),
  })
  .refine(hasChange, { message: 'Nada para atualizar.' });

function windowIsComplete(from: string | null | undefined, until: string | null | undefined) {
  if (from === undefined && until === undefined) return true;
  if (from === null && until === null) return true;
  return typeof from === "string" && typeof until === "string";
}

export const stockSchema = z.object({
  soldOut: z.boolean(),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;
export type CreateCategoryCommand = Omit<CreateCategoryInput, "restaurantId"> & {
  restaurantId: string;
};
export type CreateMenuItemCommand = Omit<CreateMenuItemInput, "restaurantId"> & {
  restaurantId: string;
};
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type UpdateMenuItemInput = z.infer<typeof updateMenuItemSchema>;