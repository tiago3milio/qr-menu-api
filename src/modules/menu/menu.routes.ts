import { FastifyInstance } from "fastify";
import { MenuController } from "./menu.controller.js";
import { authorize } from "../../middlewares/checkRole.js";
import {
  categoryParamsSchema,
  createCategorySchema,
  createMenuItemSchema,
  itemParamsSchema,
  menuRestaurantParamsSchema,
  menuSlugParamsSchema,
  stockSchema,
  updateCategorySchema,
  updateMenuItemSchema,
} from "./menu.schema.js";

const controller = new MenuController();

export async function menuRoutes(fastify: FastifyInstance) {
  // Rota Pública (Consulta do Menu completo pelo telemóvel do cliente)
  fastify.get(
    "/public/restaurants/:slug/menu",
    {
      schema: {
        tags: ["Menu"],
        summary: "Ler o menu público pelo slug",
        description:
          "Rota pública usada pelo QR /m/{slug}. Devolve a identidade do restaurante e as categorias ativas, mesmo sem subscrição. ordering indica se o estabelecimento aceita pedidos. Itens inativos ficam de fora. Itens esgotados aparecem com soldOut. Restaurante suspenso ou arquivado devolve 404.",
        params: menuSlugParamsSchema,
      },
    },
    controller.getMenuBySlug.bind(controller),
  );

  fastify.get(
    "/public/menu/:restaurantId",
    {
      schema: {
        tags: ["Menu"],
        summary: "Ler o menu público",
        description:
          "Rota pública. Devolve categorias ativas e itens ativos, por ordem. Itens inativos não aparecem. Itens esgotados continuam visíveis, com soldOut. Restaurante suspenso devolve 404.",
        params: menuRestaurantParamsSchema,
      },
    },
    controller.getMenu.bind(controller),
  );

  fastify.get(
    "/menu",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Menu"],
        summary: "Ler o menu completo do restaurante",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. Devolve categorias e pratos ativos e inativos, para o editor poder repor o que foi ocultado. O menu público continua a esconder os inativos.",
        security: [{ bearerAuth: [] }],
      },
    },
    controller.getEditableMenu.bind(controller),
  );

  fastify.post(
    "/menu/categories",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Menu"],
        summary: "Criar categoria",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. A categoria fica no restaurante do token. restaurantId diferente do JWT devolve 403.",
        security: [{ bearerAuth: [] }],
        body: createCategorySchema,
      },
    },
    controller.createCategory.bind(controller),
  );
  fastify.post(
    "/menu/items",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Menu"],
        summary: "Criar item do menu",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. O item fica no restaurante do token. restaurantId diferente do JWT devolve 403. A categoria tem de pertencer a esse restaurante.",
        security: [{ bearerAuth: [] }],
        body: createMenuItemSchema,
      },
    },
    controller.createMenuItem.bind(controller),
  );

  fastify.patch(
    "/menu/categories/:categoryId",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Menu"],
        summary: "Editar categoria",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. Permite renomear, reordenar, desativar ou marcar esgotado. Desativar não apaga a categoria.",
        security: [{ bearerAuth: [] }],
        params: categoryParamsSchema,
        body: updateCategorySchema,
      },
    },
    controller.updateCategory.bind(controller),
  );

  fastify.patch(
    "/menu/items/:itemId",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Menu"],
        summary: "Editar item do menu",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. Permite editar nome, descrição, preço (zero ou positivo), foto, ordem, marcas alimentares, desativar ou marcar esgotado. Desativar não apaga o item.",
        security: [{ bearerAuth: [] }],
        params: itemParamsSchema,
        body: updateMenuItemSchema,
      },
    },
    controller.updateMenuItem.bind(controller),
  );

  fastify.patch(
    "/menu/categories/:categoryId/stock",
    {
      onRequest: authorize(["ADMIN", "KITCHEN"]),
      schema: {
        tags: ["Menu"],
        summary: "Marcar categoria como esgotada",
        description:
          "Requer JWT de ADMIN ou KITCHEN, limitado ao restaurante do token. Só altera soldOut. Não muda preço nem apaga a categoria.",
        security: [{ bearerAuth: [] }],
        params: categoryParamsSchema,
        body: stockSchema,
      },
    },
    controller.setCategoryStock.bind(controller),
  );

  fastify.patch(
    "/menu/items/:itemId/stock",
    {
      onRequest: authorize(["ADMIN", "KITCHEN"]),
      schema: {
        tags: ["Menu"],
        summary: "Marcar item como esgotado",
        description:
          "Requer JWT de ADMIN ou KITCHEN, limitado ao restaurante do token. Um clique na cozinha. O item continua visível no menu público e deixa de poder ser pedido.",
        security: [{ bearerAuth: [] }],
        params: itemParamsSchema,
        body: stockSchema,
      },
    },
    controller.setItemStock.bind(controller),
  );

  // fastify.patch(
  //     '/menu-items/:id',
  //     { onRequest: authorize(['ADMIN']) },
  //     controller.updateMenuItem.bind(controller)
  //   );
}
