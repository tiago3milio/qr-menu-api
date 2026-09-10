import { FastifyInstance } from 'fastify';
import { RestaurantsController } from './restaurant.controller.js';

const controller = new RestaurantsController();

export async function restaurantRoutes(fastify: FastifyInstance) {
  // Rotas Privadas / Admin
  fastify.post('/restaurants', controller.createRestaurant.bind(controller));
  fastify.post('/restaurants/tables', controller.createTables.bind(controller));

  // Rota Pública (Cliente via QR Code)
  fastify.get('/public/tables/:qrToken', controller.getTableByQrToken.bind(controller));
}