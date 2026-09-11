import { z } from 'zod';

// Validação para Categorias
export const createCategorySchema = z.object({
  restaurantId: z.string().uuid('ID de restaurante inválido.'),
  name: z.string().min(2, 'O nome da categoria deve ter pelo menos 2 caracteres.'),
  sortOrder: z.number().int().optional().default(0),
});

// Validação para Produtos/Itens do Menu
export const createMenuItemSchema = z.object({
  restaurantId: z.string().uuid('ID de restaurante inválido.'),
  categoryId: z.string().uuid('ID de categoria inválido.'),
  name: z.string().min(2, 'O nome do item deve ter pelo menos 2 caracteres.'),
  description: z.string().optional(),
  price: z.number().positive('O preço deve ser superior a zero.'),
  imageUrl: z.string().url('URL de imagem inválida.').optional(),
  sortOrder: z.number().int().optional().default(0),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;