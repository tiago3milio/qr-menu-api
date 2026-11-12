import { FastifyInstance } from "fastify";
import { RestaurantsController } from "./restaurant.controller.js";
import { authorize } from "../../middlewares/checkRole.js";
import {
  archiveRestaurantSchema,
  createRestaurantSchema,
  createTablesSchema,
  qrTokenParamsSchema,
  restaurantParamsSchema,
  suspendRestaurantSchema,
  tableParamsSchema,
  tenantIdentitySchema,
  tenantAdminSchema,
  updateRestaurantSchema,
  updateTableSchema,
} from "./restaurant.schema.js";

const controller = new RestaurantsController();

export async function restaurantRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/restaurants",
    {
      onRequest: authorize(["ADMIN", "SUPER_ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Criar restaurante",
        description:
          "ADMIN em onboarding: cria o estabelecimento, associa a conta e devolve um JWT novo com restaurantId. SUPER_ADMIN cria o tenant e o gestor. O gestor recebe um código por email para definir a password, ou um aviso se a conta ADMIN já existir sem restaurante.",
        security: [{ bearerAuth: [] }],
        body: createRestaurantSchema,
      },
    },
    controller.createRestaurant.bind(controller),
  );

  fastify.get(
    "/restaurants/me",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Ler o restaurante da sessão",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. Devolve o estabelecimento do token, incluindo cores, horário e se está suspenso.",
        security: [{ bearerAuth: [] }],
      },
    },
    controller.getMine.bind(controller),
  );

  fastify.patch(
    "/restaurants/me",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Atualizar identidade do restaurante",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. Atualiza nome, slug, logótipo, cores e horário do restaurante do token. Não altera a suspensão.",
        security: [{ bearerAuth: [] }],
        body: updateRestaurantSchema,
      },
    },
    controller.updateMine.bind(controller),
  );

  fastify.post(
    "/restaurants/:restaurantId/admin",
    {
      onRequest: authorize(["SUPER_ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Associar um gestor ao tenant",
        description:
          "Requer JWT de SUPER_ADMIN. Cria uma conta ADMIN e envia o código para definir a password. Se o email já for de um ADMIN sem restaurante, associa essa conta e envia um aviso.",
        security: [{ bearerAuth: [] }],
        params: restaurantParamsSchema,
        body: tenantAdminSchema,
      },
    },
    controller.attachAdmin.bind(controller),
  );

  fastify.patch(
    "/restaurants/:restaurantId/suspension",
    {
      onRequest: authorize(["SUPER_ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Suspender ou reativar um tenant",
        description:
          "Requer JWT de SUPER_ADMIN. Restaurante suspenso deixa de responder no QR público e não aceita pedidos.",
        security: [{ bearerAuth: [] }],
        params: restaurantParamsSchema,
        body: suspendRestaurantSchema,
      },
    },
    controller.setSuspended.bind(controller),
  );

  fastify.patch(
    "/restaurants/:restaurantId",
    {
      onRequest: authorize(["SUPER_ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Atualizar a identidade de um tenant",
        description:
          "Requer JWT de SUPER_ADMIN. Altera o nome e o slug. Não edita menu, stock, cores nem pedidos.",
        security: [{ bearerAuth: [] }],
        params: restaurantParamsSchema,
        body: tenantIdentitySchema,
      },
    },
    controller.updateTenant.bind(controller),
  );

  fastify.patch(
    "/restaurants/:restaurantId/archive",
    {
      onRequest: authorize(["SUPER_ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Arquivar ou restaurar um tenant",
        description:
          "Requer JWT de SUPER_ADMIN. Arquivar é um soft delete: o registo fica na base e o QR público deixa de abrir. archived false restaura o restaurante.",
        security: [{ bearerAuth: [] }],
        params: restaurantParamsSchema,
        body: archiveRestaurantSchema,
      },
    },
    controller.setArchived.bind(controller),
  );

  fastify.delete(
    "/restaurants/:restaurantId",
    {
      onRequest: authorize(["SUPER_ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Eliminar um tenant",
        description:
          "Requer JWT de SUPER_ADMIN. Apaga o restaurante, a equipa, as mesas, o menu e os pedidos. Não se restaura. Se existir uma subscrição Stripe, cancela-a antes.",
        security: [{ bearerAuth: [] }],
        params: restaurantParamsSchema,
      },
    },
    controller.deleteTenant.bind(controller),
  );

  fastify.get(
    "/restaurants/tables",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Listar mesas",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. Lista as mesas do restaurante do token, com o número que o cliente indica no checkout.",
        security: [{ bearerAuth: [] }],
      },
    },
    controller.listTables.bind(controller),
  );

  fastify.patch(
    "/tables/:tableId",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Ativar ou desativar uma mesa",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. A mesa tem de pertencer ao restaurante do token.",
        security: [{ bearerAuth: [] }],
        params: tableParamsSchema,
        body: updateTableSchema,
      },
    },
    controller.updateTable.bind(controller),
  );

  fastify.post(
    "/restaurants/tables",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Restaurants"],
        summary: "Criar mesas em lote",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. As mesas nascem no restaurante do token. restaurantId no body só é aceite se for o mesmo do JWT; caso contrário a resposta é 403.",
        security: [{ bearerAuth: [] }],
        body: createTablesSchema,
      },
    },
    controller.createTables.bind(controller),
  );

  fastify.get(
    "/public/tables/:qrToken",
    {
      schema: {
        tags: ["Restaurants"],
        summary: "Ler mesa pelo QR",
        description:
          "Rota pública. Devolve a mesa ativa e o restaurante. QR inválido ou mesa inativa devolve 404.",
        params: qrTokenParamsSchema,
      },
    },
    controller.getTableByQrToken.bind(controller),
  );
}
