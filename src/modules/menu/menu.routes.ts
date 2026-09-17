import { FastifyInstance } from "fastify";
import { MenuController } from "./menu.controller.js";
import { authorize } from "../../middlewares/checkRole.js";

const controller = new MenuController();

export async function menuRoutes(fastify: FastifyInstance) {
  // Rota Pública (Consulta do Menu completo pelo telemóvel do cliente)
  fastify.get(
    "/public/menu/:restaurantId",
    controller.getMenu.bind(controller),
  );

  // Rotas Privadas / Dashboard
  fastify.post(
    "/menu/categories",
    { onRequest: authorize(["OWNER", "ADMIN"]) },
    controller.createCategory.bind(controller),
  );
  fastify.post(
    "/menu/items",
    { onRequest: authorize(["OWNER", "ADMIN"]) },
    controller.createMenuItem.bind(controller),
  );

  // fastify.patch(
  //     '/menu-items/:id',
  //     { onRequest: authorize(['OWNER', 'ADMIN']) },
  //     controller.updateMenuItem.bind(controller)
  //   );
}
