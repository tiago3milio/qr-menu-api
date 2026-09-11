import { FastifyInstance } from 'fastify';
import { MenuController } from './menu.controller.js';

const controller = new MenuController();

export async function menuRoutes(fastify: FastifyInstance) {
  // Rotas Privadas / Dashboard
  fastify.post('/menu/categories', controller.createCategory.bind(controller));
  fastify.post('/menu/items', controller.createMenuItem.bind(controller));

  // Rota Pública (Consulta do Menu completo pelo telemóvel do cliente)
  fastify.get('/public/menu/:restaurantId', controller.getMenu.bind(controller));
}