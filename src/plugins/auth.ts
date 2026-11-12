import fp from 'fastify-plugin';
import fastifyJwt from '@fastify/jwt';
import { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

export default fp(async (fastify: FastifyInstance) => {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error("JWT_SECRET é obrigatório para arrancar a API.");
  }

  await fastify.register(fastifyJwt, {
    secret,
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