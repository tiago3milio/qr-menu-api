import { FastifyInstance } from 'fastify';
import { AuthController } from './auth.controller.js';

const controller = new AuthController();

export async function authRoutes(fastify: FastifyInstance) {
  fastify.post('/auth/register', controller.register.bind(controller));
  fastify.post('/auth/login', controller.login.bind(controller));

  // Rota de teste para validar token
  fastify.get('/auth/me', { onRequest: [fastify.authenticate] }, async (request) => {
    return request.user;
  });
}