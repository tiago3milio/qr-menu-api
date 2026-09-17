import { FastifyInstance } from "fastify";
import { OrdersController } from "./orders.controller.js";
import { socketManager } from "../../lib/websocket.js";
import { authorize } from "../../middlewares/checkRole.js";

const controller = new OrdersController();

export async function orderRoutes(fastify: FastifyInstance) {
  // --- Rota Pública (Mesa do Cliente) ---
  fastify.post("/public/orders", controller.createOrder.bind(controller));

  // --- Rotas Privadas (Gestão / Cozinha) ---
  fastify.get(
    "/restaurants/:restaurantId/orders",
    {
      onRequest: authorize(["OWNER", "ADMIN", "STAFF", "KITCHEN"]),
    },
    controller.listOrders.bind(controller)
  );

  fastify.patch(
    "/orders/:orderId/status",
    {
      onRequest: authorize(["OWNER", "ADMIN", "STAFF", "KITCHEN"]),
    },
    controller.updateStatus.bind(controller)
  );

  // --- WebSocket Protegido por Autenticação ---
  fastify.get(
    "/ws/kitchen/:restaurantId",
    {
      websocket: true,
      // Valida se o utilizador tem token e se a role é permitida antes de abrir o socket
      onRequest: authorize(["OWNER", "ADMIN", "STAFF", "KITCHEN"]),
    },
    (connection, request) => {
      const socket = (connection as any)?.socket ?? connection;
      const { restaurantId } = request.params as { restaurantId: string };
      const user = request.user;

      // Trava Multi-Tenant: Garante que o utilizador só se conecta à sala do SEU próprio restaurante
      if (user.role !== "SUPER_ADMIN" && user.restaurantId !== restaurantId) {
        socket.send(
          JSON.stringify({
            event: "ERROR",
            message: "Acesso negado ao canal em tempo real deste restaurante.",
          })
        );
        socket.close();
        return;
      }

      if (!socket || typeof socket.on !== "function") {
        request.log.error("WebSocket connection inválida ou não inicializada.");
        return;
      }

      // Registar conexão na sala do restaurante
      socketManager.addConnection(restaurantId, socket);

      // Mensagem de confirmação de conexão
      socket.send(
        JSON.stringify({
          event: "CONNECTED",
          message: `Conectado com sucesso ao canal do restaurante ${restaurantId}`,
        })
      );
    }
  );
}