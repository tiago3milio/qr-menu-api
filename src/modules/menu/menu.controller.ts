import { FastifyReply, FastifyRequest } from "fastify";
import {
  categoryParamsSchema,
  createCategorySchema,
  createMenuItemSchema,
  itemParamsSchema,
  stockSchema,
  updateCategorySchema,
  updateMenuItemSchema,
} from "./menu.schema.js";
import { MenuRepository } from "./menu.repository.js";
import { MenuService } from "./menu.service.js";
import { restaurantIdForWrite } from "../../lib/tenant.js";

const repository = new MenuRepository();
const service = new MenuService(repository);

export class MenuController {
  async createCategory(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = createCategorySchema.parse(request.body);
      const restaurantId = restaurantIdForWrite(
        request.user,
        body.restaurantId,
      );
      const category = await service.createCategory({
        ...body,
        restaurantId,
      });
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
      const restaurantId = restaurantIdForWrite(
        request.user,
        body.restaurantId,
      );
      const item = await service.createMenuItem({
        ...body,
        restaurantId,
      });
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

  async updateCategory(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { categoryId } = categoryParamsSchema.parse(request.params);
      const body = updateCategorySchema.parse(request.body);
      const restaurantId = restaurantIdForWrite(request.user);
      const category = await service.updateCategory(restaurantId, categoryId, body);
      return reply.send(category);
    } catch (error) {
      if (error instanceof Error && error.message === "CATEGORY_NOT_FOUND") {
        return reply.status(404).send({ error: "Categoria não encontrada." });
      }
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

  async updateMenuItem(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { itemId } = itemParamsSchema.parse(request.params);
      const body = updateMenuItemSchema.parse(request.body);
      const restaurantId = restaurantIdForWrite(request.user);
      const item = await service.updateMenuItem(restaurantId, itemId, body);
      return reply.send(item);
    } catch (error) {
      if (error instanceof Error && error.message === "MENU_ITEM_NOT_FOUND") {
        return reply.status(404).send({ error: "Item não encontrado." });
      }
      if (error instanceof Error && error.message === "CATEGORY_NOT_FOUND") {
        return reply.status(404).send({ error: "Categoria não encontrada." });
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

  async setCategoryStock(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { categoryId } = categoryParamsSchema.parse(request.params);
      const { soldOut } = stockSchema.parse(request.body);
      const restaurantId = restaurantIdForWrite(request.user);
      const category = await service.setCategorySoldOut(
        restaurantId,
        categoryId,
        soldOut,
      );
      return reply.send(category);
    } catch (error) {
      if (error instanceof Error && error.message === "CATEGORY_NOT_FOUND") {
        return reply.status(404).send({ error: "Categoria não encontrada." });
      }
      throw error;
    }
  }

  async setItemStock(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { itemId } = itemParamsSchema.parse(request.params);
      const { soldOut } = stockSchema.parse(request.body);
      const restaurantId = restaurantIdForWrite(request.user);
      const item = await service.setMenuItemSoldOut(restaurantId, itemId, soldOut);
      return reply.send(item);
    } catch (error) {
      if (error instanceof Error && error.message === "MENU_ITEM_NOT_FOUND") {
        return reply.status(404).send({ error: "Item não encontrado." });
      }
      throw error;
    }
  }

  async getEditableMenu(request: FastifyRequest, reply: FastifyReply) {
    const restaurantId = restaurantIdForWrite(request.user);
    return reply.send(await service.getEditableMenu(restaurantId));
  }

  async getMenuBySlug(
    request: FastifyRequest<{ Params: { slug: string } }>,
    reply: FastifyReply,
  ) {
    try {
      const { slug } = request.params;
      const menu = await service.getMenuBySlug(slug);
      return reply.send(menu);
    } catch (error) {
      if (error instanceof Error && error.message === "RESTAURANT_UNAVAILABLE") {
        return reply
          .status(404)
          .send({ error: "Restaurante inválido ou suspenso." });
      }
      throw error;
    }
  }

  async getMenu(
    request: FastifyRequest<{ Params: { restaurantId: string } }>,
    reply: FastifyReply,
  ) {
    try {
      const { restaurantId } = request.params;
      const menu = await service.getMenuByRestaurantId(restaurantId);
      return reply.send(menu);
    } catch (error) {
      if (error instanceof Error && error.message === "RESTAURANT_UNAVAILABLE") {
        return reply
          .status(404)
          .send({ error: "Restaurante inválido ou suspenso." });
      }
      throw error;
    }
  }
}
