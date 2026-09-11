import fp from 'fastify-plugin';
import fastifyJwt from '@fastify/jwt';
import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export default fp(async (fastify: FastifyInstance) => {
  // 1. Registar o plugin JWT
  await fastify.register(fastifyJwt, {
    secret: process.env.JWT_SECRET || 'supersecret_change_me_in_production',
  });

  // 2. Anexar o decorator de autenticação globalmente
  fastify.decorate('authenticate', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch (err) {
      return reply.status(401).send({
        error: 'Token de autenticação inválido ou ausente.',
      });
    }
  });
});