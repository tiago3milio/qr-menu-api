import { z } from "zod";
import { OrderStatus } from "./../../generated/prisma/client.js";

// Item individual do pedido
const orderItemInputSchema = z.object({
  menuItemId: z.uuid("ID do item de menu inválido."),
  quantity: z.number().int().min(1, "A quantidade mínima é 1."),
  notes: z.string().optional(),
});

// Pedido criado pelo cliente na mesa (via QR Code)
export const createOrderSchema = z
  .object({
    slug: z
      .string()
      .min(2, "O slug do restaurante é obrigatório.")
      .transform((value) => value.toLowerCase()),
    tableNumber: z.number().int().positive("O número da mesa é obrigatório."),
    notes: z.string().optional(),
    qrToken: z.uuid("QR da mesa inválido.").optional(),
    items: z.array(orderItemInputSchema).optional(),
  })
  .refine((data) => Boolean(data.qrToken) || (data.items?.length ?? 0) > 0, {
    message: "O pedido deve conter pelo menos um item.",
  });

export const publicOrderParamsSchema = z.object({
  publicToken: z.uuid("Token do pedido inválido."),
});

const score = z.number().int().min(1, "A nota vai de 1 a 5.").max(5, "A nota vai de 1 a 5.");

export const orderReviewSchema = z.object({
  atendimento: score,
});

// Atualização de estado do pedido (Cozinha/Atendimento)
export const updateOrderStatusSchema = z.object({
  status: z.enum(["PENDING", "PREPARING", "READY", "DELIVERED"]),
});

export const listOrdersParamsSchema = z.object({
  restaurantId: z.uuid("ID de restaurante inválido."),
});

export const updateOrderStatusParamsSchema = z.object({
  orderId: z.string().uuid("ID de pedido inválido."),
});

export const listOrdersQuerySchema = z.object({
  status: z.enum(OrderStatus).optional(),
});

export const salesQuerySchema = z.object({
  range: z.enum(["today", "week", "month"]).default("today"),
});

export type ListOrdersParams = z.infer<typeof listOrdersParamsSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
