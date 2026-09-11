import { FastifyReply, FastifyRequest } from "fastify";
import { createCategorySchema, createMenuItemSchema } from "./menu.schema.js";
import { MenuRepository } from "./menu.repository.js";
import { MenuService } from "./menu.service.js";

const repository = new MenuRepository();
const service = new MenuService(repository);

export class MenuController {
  async createCategory(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = createCategorySchema.parse(request.body);
      const category = await service.createCategory(body);
      return reply.status(201).send(category);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "CATEGORY_NAME_ALREADY_EXISTS"
      ) {
        return reply.status(409).send({
          error: "Já existe uma categoria com este nome neste restaurante.",
        });
      }
      throw error;
    }
  }

  async createMenuItem(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = createMenuItemSchema.parse(request.body);
      const item = await service.createMenuItem(body);
      return reply.status(201).send(item);
    } catch (error) {
      if (error instanceof Error && error.message === "CATEGORY_NOT_FOUND") {
        return reply.status(404).send({ error: "Categoria não encontrada." });
      }
      if (
        error instanceof Error &&
        error.message === "CATEGORY_RESTAURANT_MISMATCH"
      ) {
        return reply
          .status(400)
          .send({ error: "A categoria não pertence a este restaurante." });
      }
      if (
        error instanceof Error &&
        error.message === "MENU_ITEM_ALREADY_EXISTS"
      ) {
        return reply.status(409).send({
          error: "Já existe um item com este nome nesta categoria.",
        });
      }
      throw error;
    }
  }

  async getMenu(
    request: FastifyRequest<{ Params: { restaurantId: string } }>,
    reply: FastifyReply,
  ) {
    const { restaurantId } = request.params;
    const menu = await service.getMenuByRestaurantId(restaurantId);
    return reply.send(menu);
  }
}
