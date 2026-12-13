import { FastifyReply, FastifyRequest } from "fastify";
import {
  archiveRestaurantSchema,
  createRestaurantSchema,
  tenantAdminSchema,
  createTablesSchema,
  restaurantParamsSchema,
  suspendRestaurantSchema,
  tableParamsSchema,
  tenantIdentitySchema,
  updateRestaurantSchema,
  updateTableSchema,
} from "./restaurant.schema.js";
import { RestaurantsRepository } from "./restaurant.repository.js";
import { RestaurantsService } from "./restaurant.service.js";
import { auditSuperAdmin } from "../../lib/audit.js";
import { assertMailConfigured } from "../../lib/mail.js";
import { restaurantIdForWrite } from "../../lib/tenant.js";

// Injeção de dependências manual simples
const repository = new RestaurantsRepository();
const service = new RestaurantsService(repository);

export class RestaurantsController {
  async createRestaurant(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = createRestaurantSchema.parse(request.body);
      const user = request.user;

      if (user.role === "ADMIN") {
        const restaurant = await service.createRestaurantForAdmin(user.sub, body);
        const token = await reply.jwtSign(
          {
            role: "ADMIN",
            restaurantId: restaurant.id,
            tokenVersion: user.tokenVersion ?? 0,
          },
          {
            sub: user.sub,
            expiresIn: "7d",
          },
        );
        return reply.status(201).send({ restaurant, token });
      }

      if (!body.admin) {
        return reply.status(400).send({ error: "Indica o nome e o email do gestor." });
      }
      assertMailConfigured();
      const restaurant = await service.createRestaurant(body);
      try {
        await service.attachAdmin(restaurant.id, body.admin);
      } catch (error) {
        await service.deleteTenant(restaurant.id).catch(() => undefined);
        throw error;
      }
      await auditSuperAdmin(user, {
        action: "TENANT_CREATED",
        targetType: "restaurant",
        targetId: restaurant.id,
        payload: { name: restaurant.name, slug: restaurant.slug },
      });
      return reply.status(201).send({ restaurant });
    } catch (error) {
      if (error instanceof Error && error.message === "SLUG_ALREADY_EXISTS") {
        return reply
          .status(409)
          .send({ error: "Já existe um restaurante com este slug." });
      }
      if (
        error instanceof Error &&
        error.message === "ALREADY_HAS_RESTAURANT"
      ) {
        return reply
          .status(409)
          .send({ error: "Esta conta já está associada a um restaurante." });
      }
      if (error instanceof Error && error.message === "USER_NOT_FOUND") {
        return reply.status(404).send({ error: "Utilizador não encontrado." });
      }
      throw error;
    }
  }

  async attachAdmin(request: FastifyRequest, reply: FastifyReply) {
    const { restaurantId } = restaurantParamsSchema.parse(request.params);
    const body = tenantAdminSchema.parse(request.body);
    const admin = await service.attachAdmin(restaurantId, body);
    await auditSuperAdmin(request.user, {
      action: "ADMIN_ATTACHED",
      targetType: "restaurant",
      targetId: restaurantId,
      payload: { adminId: admin.id },
    });
    return reply.status(201).send({ admin });
  }

  async createTables(request: FastifyRequest, reply: FastifyReply) {
    const body = createTablesSchema.parse(request.body);
    const restaurantId = restaurantIdForWrite(request.user, body.restaurantId);
    const tables = await service.createTables({
      restaurantId,
      count: body.count,
    });
    return reply.status(201).send(tables);
  }

  async getMine(request: FastifyRequest, reply: FastifyReply) {
    const restaurantId = restaurantIdForWrite(request.user);
    const restaurant = await service.getRestaurant(restaurantId);
    return reply.send(restaurant);
  }

  async updateMine(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = updateRestaurantSchema.parse(request.body);
      const restaurantId = restaurantIdForWrite(request.user);
      const restaurant = await service.updateRestaurant(restaurantId, body);
      return reply.send(restaurant);
    } catch (error) {
      if (error instanceof Error && error.message === "SLUG_ALREADY_EXISTS") {
        return reply
          .status(409)
          .send({ error: "Já existe um restaurante com este slug." });
      }
      if (error instanceof Error && error.message === "RESTAURANT_NOT_FOUND") {
        return reply.status(404).send({ error: "Restaurante não encontrado." });
      }
      throw error;
    }
  }

  async setSuspended(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { restaurantId } = restaurantParamsSchema.parse(request.params);
      const { suspended } = suspendRestaurantSchema.parse(request.body);
      const restaurant = await service.setSuspended(restaurantId, suspended);
      await auditSuperAdmin(request.user, {
        action: suspended ? "TENANT_SUSPENDED" : "TENANT_REACTIVATED",
        targetType: "restaurant",
        targetId: restaurantId,
        payload: { suspended },
      });
      return reply.send(restaurant);
    } catch (error) {
      if (error instanceof Error && error.message === "RESTAURANT_NOT_FOUND") {
        return reply.status(404).send({ error: "Restaurante não encontrado." });
      }
      throw error;
    }
  }

  async updateTenant(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { restaurantId } = restaurantParamsSchema.parse(request.params);
      const body = tenantIdentitySchema.parse(request.body);
      const restaurant = await service.updateTenant(restaurantId, body);
      await auditSuperAdmin(request.user, {
        action: "TENANT_UPDATED",
        targetType: "restaurant",
        targetId: restaurantId,
        payload: { name: body.name, slug: body.slug },
      });
      return reply.send(restaurant);
    } catch (error) {
      if (error instanceof Error && error.message === "SLUG_ALREADY_EXISTS") {
        return reply.status(409).send({ error: "Já existe um restaurante com este slug." });
      }
      if (error instanceof Error && error.message === "RESTAURANT_NOT_FOUND") {
        return reply.status(404).send({ error: "Restaurante não encontrado." });
      }
      throw error;
    }
  }

  async setArchived(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { restaurantId } = restaurantParamsSchema.parse(request.params);
      const { archived } = archiveRestaurantSchema.parse(request.body);
      const restaurant = await service.setArchived(restaurantId, archived);
      await auditSuperAdmin(request.user, {
        action: archived ? "TENANT_ARCHIVED" : "TENANT_RESTORED",
        targetType: "restaurant",
        targetId: restaurantId,
        payload: { archived },
      });
      return reply.send(restaurant);
    } catch (error) {
      if (error instanceof Error && error.message === "RESTAURANT_NOT_FOUND") {
        return reply.status(404).send({ error: "Restaurante não encontrado." });
      }
      throw error;
    }
  }

  async deleteTenant(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { restaurantId } = restaurantParamsSchema.parse(request.params);
      await service.deleteTenant(restaurantId);
      await auditSuperAdmin(request.user, {
        action: "TENANT_DELETED",
        targetType: "restaurant",
        targetId: restaurantId,
      });
      return reply.status(204).send();
    } catch (error) {
      if (error instanceof Error && error.message === "RESTAURANT_NOT_FOUND") {
        return reply.status(404).send({ error: "Restaurante não encontrado." });
      }
      throw error;
    }
  }

  async listTables(request: FastifyRequest, reply: FastifyReply) {
    const restaurantId = restaurantIdForWrite(request.user);
    const tables = await service.listTables(restaurantId);
    return reply.send(tables);
  }

  async updateTable(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { tableId } = tableParamsSchema.parse(request.params);
      const { active } = updateTableSchema.parse(request.body);
      const restaurantId = restaurantIdForWrite(request.user);
      const table = await service.setTableActive(restaurantId, tableId, active);
      return reply.send(table);
    } catch (error) {
      if (error instanceof Error && error.message === "TABLE_NOT_FOUND") {
        return reply
          .status(404)
          .send({ error: "Mesa não encontrada neste restaurante." });
      }
      throw error;
    }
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
