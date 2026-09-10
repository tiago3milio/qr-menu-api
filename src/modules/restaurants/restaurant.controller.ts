import { FastifyReply, FastifyRequest } from "fastify";
import {
  createRestaurantSchema,
  createTablesSchema,
} from "./restaurant.schema.js";
import { RestaurantsRepository } from "./restaurant.repository.js";
import { RestaurantsService } from "./restaurant.service.js";

// Injeção de dependências manual simples
const repository = new RestaurantsRepository();
const service = new RestaurantsService(repository);

export class RestaurantsController {
  async createRestaurant(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = createRestaurantSchema.parse(request.body);
      const restaurant = await service.createRestaurant(body);
      return reply.status(201).send(restaurant);
    } catch (error) {
      if (error instanceof Error && error.message === "SLUG_ALREADY_EXISTS") {
        return reply
          .status(409)
          .send({ error: "Já existe um restaurante com este slug." });
      }
      throw error;
    }
  }

  async createTables(request: FastifyRequest, reply: FastifyReply) {
    const body = createTablesSchema.parse(request.body);
    const tables = await service.createTables(body);
    return reply.status(201).send(tables);
  }

  async getTableByQrToken(
    request: FastifyRequest<{ Params: { qrToken: string } }>,
    reply: FastifyReply,
  ) {
    try {
      const { qrToken } = request.params;
      const table = await service.getTableByQrToken(qrToken);
      return reply.send(table);
    } catch (error) {
      if (error instanceof Error && error.message === "TABLE_NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: "Mesa inválida, inativa ou QR Code expirado." });
      }
      throw error;
    }
  }
}
