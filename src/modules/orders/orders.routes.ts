import { FastifyInstance } from "fastify";
import { OrdersController } from "./orders.controller.js";
import { socketManager } from "../../lib/websocket.js";

const controller = new OrdersController();

export async function orderRoutes(fastify: FastifyInstance) {
  // Rota Pública: Cliente envia o pedido da mesa
  fastify.post("/public/orders", controller.createOrder.bind(controller));

  // Rotas de Gestão / Cozinha
  fastify.get(
    "/restaurants/:restaurantId/orders",
    controller.listOrders.bind(controller),
  );
  fastify.patch(
    "/orders/:orderId/status",
    controller.updateStatus.bind(controller),
  );

  fastify.get(
    "/ws/kitchen/:restaurantId",
    { websocket: true },
    (connection, request) => {
      const socket = (connection as any)?.socket ?? connection;
      const { restaurantId } = request.params as { restaurantId: string };

      if (!socket || typeof socket.on !== 'function') {
        request.log.error('WebSocket connection inválida ou não inicializada.');
        return;
      }
      
      // Registar conexão na sala do restaurante
      socketManager.addConnection(restaurantId, socket);

      // Mensagem de boas-vindas / Handshake
      socket.send(
        JSON.stringify({
          event: "CONNECTED",
          message: `Conectado ao canal em tempo real do restaurante ${restaurantId}`,
        }),
      );
    },
  );
}
