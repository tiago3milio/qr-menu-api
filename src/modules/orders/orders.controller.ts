import { FastifyReply, FastifyRequest } from "fastify";
import { createOrderSchema, updateOrderStatusSchema } from "./orders.schema.js";
import { OrdersRepository } from "./orders.repository.js";
import { OrdersService } from "./orders.service.js";
import { OrderStatus } from "../../generated/prisma/client.js";

const repository = new OrdersRepository();
const service = new OrdersService(repository);

export class OrdersController {
  async createOrder(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = createOrderSchema.parse(request.body);
      const order = await service.createOrder(body);
      return reply.status(201).send(order);
    } catch (error) {
      if (error instanceof Error && error.message === "INVALID_TABLE") {
        return reply.status(400).send({
          error:
            "A mesa informada não existe ou não pertence a este restaurante.",
        });
      }
      if (error instanceof Error && error.message === "INVALID_MENU_ITEMS") {
        return reply
          .status(400)
          .send({
            error:
              "Um ou mais itens do pedido são inválidos ou estão inativos.",
          });
      }
      throw error;
    }
  }

  async listOrders(
    request: FastifyRequest<{
      Params: { restaurantId: string };
      Querystring: { status?: OrderStatus };
    }>,
    reply: FastifyReply,
  ) {
    const { restaurantId } = request.params;
    const { status } = request.query;
    const orders = await service.listRestaurantOrders(restaurantId, status);
    return reply.send(orders);
  }

  async updateStatus(
    request: FastifyRequest<{ Params: { orderId: string } }>,
    reply: FastifyReply,
  ) {
    try {
      const { orderId } = request.params;
      const { status } = updateOrderStatusSchema.parse(request.body);
      const updatedOrder = await service.updateStatus(orderId, status);
      return reply.send(updatedOrder);
    } catch (error) {
      if (error instanceof Error && error.message === "ORDER_NOT_FOUND") {
        return reply.status(404).send({ error: "Pedido não encontrado." });
      }
      throw error;
    }
  }
}
