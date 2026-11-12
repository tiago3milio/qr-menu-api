import { createRestaurantSchema, createTablesSchema, restaurantParamsSchema, suspendRestaurantSchema, tableParamsSchema, updateRestaurantSchema, updateTableSchema, } from "./restaurant.schema.js";
import { RestaurantsRepository } from "./restaurant.repository.js";
import { RestaurantsService } from "./restaurant.service.js";
import { restaurantIdForWrite } from "../../lib/tenant.js";
// Injeção de dependências manual simples
const repository = new RestaurantsRepository();
const service = new RestaurantsService(repository);
export class RestaurantsController {
    async createRestaurant(request, reply) {
        try {
            const body = createRestaurantSchema.parse(request.body);
            const user = request.user;
            if (user.role === "OWNER") {
                const restaurant = await service.createRestaurantForOwner(user.sub, body);
                const token = await reply.jwtSign({
                    role: user.role,
                    restaurantId: restaurant.id,
                }, {
                    sub: user.sub,
                    expiresIn: "7d",
                });
                return reply.status(201).send({ restaurant, token });
            }
            const restaurant = await service.createRestaurant(body);
            return reply.status(201).send({ restaurant });
        }
        catch (error) {
            if (error instanceof Error && error.message === "SLUG_ALREADY_EXISTS") {
                return reply
                    .status(409)
                    .send({ error: "Já existe um restaurante com este slug." });
            }
            if (error instanceof Error &&
                error.message === "OWNER_ALREADY_HAS_RESTAURANT") {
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
    async createTables(request, reply) {
        const body = createTablesSchema.parse(request.body);
        const restaurantId = restaurantIdForWrite(request.user, body.restaurantId);
        const tables = await service.createTables({
            restaurantId,
            count: body.count,
        });
        return reply.status(201).send(tables);
    }
    async getMine(request, reply) {
        const restaurantId = restaurantIdForWrite(request.user);
        const restaurant = await service.getRestaurant(restaurantId);
        return reply.send(restaurant);
    }
    async updateMine(request, reply) {
        try {
            const body = updateRestaurantSchema.parse(request.body);
            const restaurantId = restaurantIdForWrite(request.user);
            const restaurant = await service.updateRestaurant(restaurantId, body);
            return reply.send(restaurant);
        }
        catch (error) {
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
    async setSuspended(request, reply) {
        try {
            const { restaurantId } = restaurantParamsSchema.parse(request.params);
            const { suspended } = suspendRestaurantSchema.parse(request.body);
            const restaurant = await service.setSuspended(restaurantId, suspended);
            return reply.send(restaurant);
        }
        catch (error) {
            if (error instanceof Error && error.message === "RESTAURANT_NOT_FOUND") {
                return reply.status(404).send({ error: "Restaurante não encontrado." });
            }
            throw error;
        }
    }
    async listTables(request, reply) {
        const restaurantId = restaurantIdForWrite(request.user);
        const tables = await service.listTables(restaurantId);
        return reply.send(tables);
    }
    async updateTable(request, reply) {
        try {
            const { tableId } = tableParamsSchema.parse(request.params);
            const { active } = updateTableSchema.parse(request.body);
            const restaurantId = restaurantIdForWrite(request.user);
            const table = await service.setTableActive(restaurantId, tableId, active);
            return reply.send(table);
        }
        catch (error) {
            if (error instanceof Error && error.message === "TABLE_NOT_FOUND") {
                return reply
                    .status(404)
                    .send({ error: "Mesa não encontrada neste restaurante." });
            }
            throw error;
        }
    }
    async getTableByQrToken(request, reply) {
        try {
            const { qrToken } = request.params;
            const table = await service.getTableByQrToken(qrToken);
            return reply.send(table);
        }
        catch (error) {
            if (error instanceof Error && error.message === "TABLE_NOT_FOUND") {
                return reply
                    .status(404)
                    .send({ error: "Mesa inválida, inativa ou QR Code expirado." });
            }
            throw error;
        }
    }
}
