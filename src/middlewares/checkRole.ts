import { FastifyReply, FastifyRequest } from 'fastify';

export function authorize(allowedRoles: string[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      // 1. Valida o token e preenche o request.user automaticamente
      await request.jwtVerify();
    } catch (err) {
      return reply.status(401).send({
        error: 'Token de autenticação inválido, expirado ou ausente.',
      });
    }

    const user = request.user;

    // 2. SUPER_ADMIN tem acesso livre a todas as rotas
    if (user.role === 'SUPER_ADMIN') {
      return;
    }

    // 3. Verifica se o cargo do utilizador está na lista permitida
    if (!allowedRoles.includes(user.role)) {
      return reply.status(403).send({
        error: 'Acesso negado. O seu cargo não tem permissão para esta ação.',
      });
    }
  };
}