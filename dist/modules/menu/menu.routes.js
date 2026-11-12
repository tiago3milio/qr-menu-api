import { MenuController } from "./menu.controller.js";
import { authorize } from "../../middlewares/checkRole.js";
import { categoryParamsSchema, createCategorySchema, createMenuItemSchema, itemParamsSchema, menuRestaurantParamsSchema, menuSlugParamsSchema, stockSchema, updateCategorySchema, updateMenuItemSchema, } from "./menu.schema.js";
const controller = new MenuController();
export async function menuRoutes(fastify) {
    // Rota Pública (Consulta do Menu completo pelo telemóvel do cliente)
    fastify.get("/public/restaurants/:slug/menu", {
        schema: {
            tags: ["Menu"],
            summary: "Ler o menu público pelo slug",
            description: "Rota pública usada pelo QR /m/{slug}. Devolve a identidade do restaurante e as categorias ativas. Itens inativos ficam de fora. Itens esgotados aparecem com soldOut e as marcas vegan e sem glúten. Restaurante suspenso devolve 404.",
            params: menuSlugParamsSchema,
        },
    }, controller.getMenuBySlug.bind(controller));
    fastify.get("/public/menu/:restaurantId", {
        schema: {
            tags: ["Menu"],
            summary: "Ler o menu público",
            description: "Rota pública. Devolve categorias ativas e itens ativos, por ordem. Itens inativos não aparecem. Itens esgotados continuam visíveis, com soldOut. Restaurante suspenso devolve 404.",
            params: menuRestaurantParamsSchema,
        },
    }, controller.getMenu.bind(controller));
    fastify.post("/menu/categories", {
        onRequest: authorize(["OWNER", "ADMIN"]),
        schema: {
            tags: ["Menu"],
            summary: "Criar categoria",
            description: "Requer JWT de OWNER ou ADMIN. A categoria fica no restaurante do token. restaurantId diferente do JWT devolve 403.",
            security: [{ bearerAuth: [] }],
            body: createCategorySchema,
        },
    }, controller.createCategory.bind(controller));
    fastify.post("/menu/items", {
        onRequest: authorize(["OWNER", "ADMIN"]),
        schema: {
            tags: ["Menu"],
            summary: "Criar item do menu",
            description: "Requer JWT de OWNER ou ADMIN. O item fica no restaurante do token. restaurantId diferente do JWT devolve 403. A categoria tem de pertencer a esse restaurante.",
            security: [{ bearerAuth: [] }],
            body: createMenuItemSchema,
        },
    }, controller.createMenuItem.bind(controller));
    fastify.patch("/menu/categories/:categoryId", {
        onRequest: authorize(["OWNER", "ADMIN"]),
        schema: {
            tags: ["Menu"],
            summary: "Editar categoria",
            description: "Requer JWT de OWNER ou ADMIN. Permite renomear, reordenar, desativar ou marcar esgotado. Desativar não apaga a categoria. STAFF não acede a esta rota.",
            security: [{ bearerAuth: [] }],
            params: categoryParamsSchema,
            body: updateCategorySchema,
        },
    }, controller.updateCategory.bind(controller));
    fastify.patch("/menu/items/:itemId", {
        onRequest: authorize(["OWNER", "ADMIN"]),
        schema: {
            tags: ["Menu"],
            summary: "Editar item do menu",
            description: "Requer JWT de OWNER ou ADMIN. Permite editar nome, descrição, preço (zero ou positivo), foto, ordem, marcas alimentares, desativar ou marcar esgotado. Desativar não apaga o item.",
            security: [{ bearerAuth: [] }],
            params: itemParamsSchema,
            body: updateMenuItemSchema,
        },
    }, controller.updateMenuItem.bind(controller));
    fastify.patch("/menu/categories/:categoryId/stock", {
        onRequest: authorize(["OWNER", "ADMIN", "STAFF"]),
        schema: {
            tags: ["Menu"],
            summary: "Marcar categoria como esgotada",
            description: "Requer JWT de OWNER, ADMIN ou STAFF. Só altera soldOut. Não muda preço nem apaga a categoria.",
            security: [{ bearerAuth: [] }],
            params: categoryParamsSchema,
            body: stockSchema,
        },
    }, controller.setCategoryStock.bind(controller));
    fastify.patch("/menu/items/:itemId/stock", {
        onRequest: authorize(["OWNER", "ADMIN", "STAFF"]),
        schema: {
            tags: ["Menu"],
            summary: "Marcar item como esgotado",
            description: "Requer JWT de OWNER, ADMIN ou STAFF. Um clique na cozinha. O item continua visível no menu público e deixa de poder ser pedido.",
            security: [{ bearerAuth: [] }],
            params: itemParamsSchema,
            body: stockSchema,
        },
    }, controller.setItemStock.bind(controller));
    // fastify.patch(
    //     '/menu-items/:id',
    //     { onRequest: authorize(['OWNER', 'ADMIN']) },
    //     controller.updateMenuItem.bind(controller)
    //   );
}
