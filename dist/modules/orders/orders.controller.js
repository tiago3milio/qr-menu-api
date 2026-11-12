import { ZodError } from "zod";
import { createOrderSchema, publicOrderParamsSchema, updateOrderStatusSchema, listOrdersParamsSchema, listOrdersQuerySchema, updateOrderStatusParamsSchema, } from "./orders.schema.js";
import { OrdersRepository } from "./orders.repository.js";
import { OrdersService } from "./orders.service.js";
const repository = new OrdersRepository();
const service = new OrdersService(repository);
export class OrdersController {
    async createOrder(request, reply) {
        try {
            const body = createOrderSchema.parse(request.body);
            const order = await service.createOrder(body);
            return reply.status(201).send(order);
        }
        catch (error) {
            if (error instanceof ZodError) {
                throw error;
            }
            if (error instanceof Error && error.message === "INVALID_TABLE") {
                return reply.status(400).send({
                    error: "A mesa indicada não existe, está inativa ou não pertence a este restaurante.",
                });
            }
            if (error instanceof Error && error.message === "RESTAURANT_UNAVAILABLE") {
                return reply
                    .status(404)
                    .send({ error: "Restaurante inválido ou suspenso." });
            }
            if (error instanceof Error && error.message === "INVALID_MENU_ITEMS") {
                return reply.status(400).send({
                    error: "Um ou mais itens do pedido são inválidos ou estão inativos.",
                });
            }
            throw error;
        }
    }
    async getPublicOrder(request, reply) {
        try {
            const { publicToken } = publicOrderParamsSchema.parse(request.params);
            const order = await service.getPublicOrder(publicToken);
            return reply.send(order);
        }
        catch (error) {
            if (error instanceof ZodError) {
                throw error;
            }
            if (error instanceof Error && error.message === "ORDER_NOT_FOUND") {
                return reply.status(404).send({ error: "Pedido não encontrado." });
            }
            throw error;
        }
    }
    async listOrders(request, reply) {
        try {
            // Validação em Runtime dos Params e Query
            const { restaurantId } = listOrdersParamsSchema.parse(request.params);
            const { status } = listOrdersQuerySchema.parse(request.query);
            // Trava Multi-Tenant: Garantir que utilizadores não SUPER_ADMIN só acedem ao seu restaurante
            const user = request.user;
            if (user.restaurantId !== restaurantId) {
                return reply
                    .status(403)
                    .send({ error: "Acesso negado aos pedidos deste restaurante." });
            }
            const orders = await service.listRestaurantOrders(restaurantId, status);
            return reply.send(orders);
        }
        catch (error) {
            if (error instanceof ZodError) {
                throw error;
            }
            throw error;
        }
    }
    async updateStatus(request, reply) {
        try {
            // Validação de Params e Body
            const { orderId } = updateOrderStatusParamsSchema.parse(request.params);
            const { status } = updateOrderStatusSchema.parse(request.body);
            // Passar o restaurantId do JWT para o service isolar a busca na base de dados
            const user = request.user;
            if (!user.restaurantId) {
                return reply
                    .status(403)
                    .send({ error: "Acesso negado aos pedidos deste restaurante." });
            }
            const existing = await service.getOrder(orderId, user.restaurantId);
            const updatedOrder = await service.updateStatus(orderId, status, user.restaurantId, existing.status);
            return reply.send(updatedOrder);
        }
        catch (error) {
            if (error instanceof ZodError) {
                throw error;
            }
            if (error instanceof Error && error.message === "ORDER_NOT_FOUND") {
                return reply.status(404).send({
                    error: "Pedido não encontrado ou não pertence ao seu restaurante.",
                });
            }
            if (error instanceof Error && error.message === "INVALID_STATUS_TRANSITION") {
                return reply.status(409).send({
                    error: "Transição de estado inválida. A sequência é pending, preparing, ready e delivered.",
                });
            }
            throw error;
        }
    }
    async getOrder(request, reply) {
        try {
            const { orderId } = updateOrderStatusParamsSchema.parse(request.params);
            const user = request.user;
            if (!user.restaurantId) {
                return reply
                    .status(403)
                    .send({ error: "Acesso negado aos pedidos deste restaurante." });
            }
            const order = await service.getOrder(orderId, user.restaurantId);
            return reply.send(order);
        }
        catch (error) {
            if (error instanceof ZodError) {
                return reply.status(400).send({
                    error: "Dados inválidos.",
                    details: error.issues.map((issue) => ({
                        path: issue.path.map(String).join("."),
                        message: issue.message,
                    })),
                });
            }
            if (error instanceof Error && error.message === "ORDER_NOT_FOUND") {
                return reply.status(404).send({
                    error: "Pedido não encontrado ou não pertence ao seu restaurante.",
                });
            }
            throw error;
        }
    }
}
