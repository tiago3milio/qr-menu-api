import { FastifyReply, FastifyRequest } from 'fastify';

export function authorize(allowedRoles: string[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const tokenFromQuery = (request.query as { token?: string })?.token;

      if (tokenFromQuery) {
        // Descodifica e valida o token da query string manualmente
        const decoded = request.server.jwt.verify(tokenFromQuery);
        request.user = decoded as typeof request.user;
      } else {
        // Valida o token vindo do header Authorization: Bearer <token>
        await request.jwtVerify();
      }
    } catch (err) {
      return reply.status(401).send({
        error: 'Token de autenticação inválido, expirado ou ausente.',
      });
    }

    const user = request.user;

    if (user.role === 'SUPER_ADMIN') {
      return;
    }

    if (!allowedRoles.includes(user.role)) {
      return reply.status(403).send({
        error: 'Acesso negado. O seu cargo não tem permissão para esta ação.',
      });
    }
  };
}