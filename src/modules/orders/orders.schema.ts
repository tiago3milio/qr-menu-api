import { z } from "zod";
import { OrderStatus } from "./../../generated/prisma/client.js";

// Item individual do pedido
const orderItemInputSchema = z.object({
  menuItemId: z.uuid("ID do item de menu inválido."),
  quantity: z.number().int().min(1, "A quantidade mínima é 1."),
  notes: z.string().optional(),
});

// Pedido criado pelo cliente na mesa (via QR Code)
export const createOrderSchema = z.object({
  restaurantId: z.string().uuid("ID do restaurante inválido."),
  tableId: z.uuid("ID da mesa inválido."),
  notes: z.string().optional(),
  items: z
    .array(orderItemInputSchema)
    .min(1, "O pedido deve conter pelo menos um item."),
});

// Atualização de estado do pedido (Cozinha/Atendimento)
export const updateOrderStatusSchema = z.object({
  status: z.enum([
    "PENDING",
    "CONFIRMED",
    "PREPARING",
    "READY",
    "SERVED",
    "CANCELLED",
  ]),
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

export type ListOrdersParams = z.infer<typeof listOrdersParamsSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
