import { FastifyInstance } from 'fastify';
import { OrdersController } from './orders.controller.js';

const controller = new OrdersController();

export async function orderRoutes(fastify: FastifyInstance) {
  // Rota Pública: Cliente envia o pedido da mesa
  fastify.post('/public/orders', controller.createOrder.bind(controller));

  // Rotas de Gestão / Cozinha
  fastify.get('/restaurants/:restaurantId/orders', controller.listOrders.bind(controller));
  fastify.patch('/orders/:orderId/status', controller.updateStatus.bind(controller));
}