import { FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import {
  createOrderSchema,
  updateOrderStatusSchema,
  listOrdersParamsSchema,
  listOrdersQuerySchema,
  updateOrderStatusParamsSchema,
} from "./orders.schema.js";
import { OrdersRepository } from "./orders.repository.js";
import { OrdersService } from "./orders.service.js";

const repository = new OrdersRepository();
const service = new OrdersService(repository);

export class OrdersController {
  async createOrder(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = createOrderSchema.parse(request.body);
      const order = await service.createOrder(body);
      return reply.status(201).send(order);
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.status(400).send({
          error: "Dados do pedido inválidos.",
          details: error.format(),
        });
      }
      if (error instanceof Error && error.message === "INVALID_TABLE") {
        return reply.status(400).send({
          error:
            "A mesa informada não existe ou não pertence a este restaurante.",
        });
      }
      if (error instanceof Error && error.message === "INVALID_MENU_ITEMS") {
        return reply.status(400).send({
          error: "Um ou mais itens do pedido são inválidos ou estão inativos.",
        });
      }
      throw error;
    }
  }

  async listOrders(request: FastifyRequest, reply: FastifyReply) {
    try {
      // Validação em Runtime dos Params e Query
      const { restaurantId } = listOrdersParamsSchema.parse(request.params);
      const { status } = listOrdersQuerySchema.parse(request.query);

      // Trava Multi-Tenant: Garantir que utilizadores não SUPER_ADMIN só acedem ao seu restaurante
      const user = request.user;
      if (user.role !== "SUPER_ADMIN" && user.restaurantId !== restaurantId) {
        return reply
          .status(403)
          .send({ error: "Acesso negado aos pedidos deste restaurante." });
      }

      const orders = await service.listRestaurantOrders(restaurantId, status);
      return reply.send(orders);
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.status(400).send({
          error: "Parâmetros de pesquisa inválidos.",
          details: error.format(),
        });
      }
      throw error;
    }
  }

  async updateStatus(request: FastifyRequest, reply: FastifyReply) {
    try {
      // Validação de Params e Body
      const { orderId } = updateOrderStatusParamsSchema.parse(request.params);
      const { status } = updateOrderStatusSchema.parse(request.body);

      // Passar o restaurantId do JWT para o service isolar a busca na base de dados
      const user = request.user;
      const userRestaurantId =
        user.role === "SUPER_ADMIN"
          ? undefined
          : (user.restaurantId ?? undefined);

      const updatedOrder = await service.updateStatus(
        orderId,
        status,
        userRestaurantId,
      );

      return reply.send(updatedOrder);
    } catch (error) {
      if (error instanceof ZodError) {
        return reply.status(400).send({
          error: "Dados inválidos para alteração de estado.",
          details: error.format(),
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
