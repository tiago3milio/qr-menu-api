import { RestaurantsController } from "./restaurant.controller.js";
import { authorize } from "../../middlewares/checkRole.js";
import { createRestaurantSchema, createTablesSchema, qrTokenParamsSchema, restaurantParamsSchema, suspendRestaurantSchema, tableParamsSchema, updateRestaurantSchema, updateTableSchema, } from "./restaurant.schema.js";
const controller = new RestaurantsController();
export async function restaurantRoutes(fastify) {
    fastify.post("/restaurants", {
        onRequest: authorize(["OWNER", "SUPER_ADMIN"]),
        schema: {
            tags: ["Restaurants"],
            summary: "Criar restaurante",
            description: "OWNER em onboarding: cria o estabelecimento, associa a conta e devolve um JWT novo com restaurantId. SUPER_ADMIN cria o tenant sem ficar associado. Os outros papéis recebem 403.",
            security: [{ bearerAuth: [] }],
            body: createRestaurantSchema,
        },
    }, controller.createRestaurant.bind(controller));
    fastify.get("/restaurants/me", {
        onRequest: authorize(["OWNER", "ADMIN"]),
        schema: {
            tags: ["Restaurants"],
            summary: "Ler o restaurante da sessão",
            description: "Requer JWT de OWNER ou ADMIN. Devolve o estabelecimento do token, incluindo cores, horário e se está suspenso.",
            security: [{ bearerAuth: [] }],
        },
    }, controller.getMine.bind(controller));
    fastify.patch("/restaurants/me", {
        onRequest: authorize(["OWNER", "ADMIN"]),
        schema: {
            tags: ["Restaurants"],
            summary: "Atualizar identidade do restaurante",
            description: "Requer JWT de OWNER ou ADMIN. Atualiza nome, slug, logótipo, cores e horário do restaurante do token. Não altera a suspensão.",
            security: [{ bearerAuth: [] }],
            body: updateRestaurantSchema,
        },
    }, controller.updateMine.bind(controller));
    fastify.patch("/restaurants/:restaurantId/suspension", {
        onRequest: authorize(["SUPER_ADMIN"]),
        schema: {
            tags: ["Restaurants"],
            summary: "Suspender ou reativar um tenant",
            description: "Requer JWT de SUPER_ADMIN. Restaurante suspenso deixa de responder no QR público e não aceita pedidos.",
            security: [{ bearerAuth: [] }],
            params: restaurantParamsSchema,
            body: suspendRestaurantSchema,
        },
    }, controller.setSuspended.bind(controller));
    fastify.get("/restaurants/tables", {
        onRequest: authorize(["OWNER", "ADMIN"]),
        schema: {
            tags: ["Restaurants"],
            summary: "Listar mesas",
            description: "Requer JWT de OWNER ou ADMIN. Lista as mesas do restaurante do token, com o número que o cliente indica no checkout.",
            security: [{ bearerAuth: [] }],
        },
    }, controller.listTables.bind(controller));
    fastify.patch("/tables/:tableId", {
        onRequest: authorize(["OWNER", "ADMIN"]),
        schema: {
            tags: ["Restaurants"],
            summary: "Ativar ou desativar uma mesa",
            description: "Requer JWT de OWNER ou ADMIN. A mesa tem de pertencer ao restaurante do token.",
            security: [{ bearerAuth: [] }],
            params: tableParamsSchema,
            body: updateTableSchema,
        },
    }, controller.updateTable.bind(controller));
    fastify.post("/restaurants/tables", {
        onRequest: authorize(["OWNER", "ADMIN"]),
        schema: {
            tags: ["Restaurants"],
            summary: "Criar mesas em lote",
            description: "Requer JWT de OWNER ou ADMIN. As mesas nascem no restaurante do token. restaurantId no body só é aceite se for o mesmo do JWT; caso contrário a resposta é 403.",
            security: [{ bearerAuth: [] }],
            body: createTablesSchema,
        },
    }, controller.createTables.bind(controller));
    fastify.get("/public/tables/:qrToken", {
        schema: {
            tags: ["Restaurants"],
            summary: "Ler mesa pelo QR",
            description: "Rota pública. Devolve a mesa ativa e o restaurante. QR inválido ou mesa inativa devolve 404.",
            params: qrTokenParamsSchema,
        },
    }, controller.getTableByQrToken.bind(controller));
}
