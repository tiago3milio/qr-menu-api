import { FastifyReply, FastifyRequest } from 'fastify';
import { loginSchema, registerUserSchema } from './auth.schema.js';
import { AuthRepository } from './auth.repository.js';
import { AuthService } from './auth.service.js';

const repository = new AuthRepository();
const service = new AuthService(repository);

export class AuthController {
  async register(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = registerUserSchema.parse(request.body);
      const user = await service.register(body);
      return reply.status(201).send(user);
    } catch (error: any) {
      if (error.message === 'EMAIL_ALREADY_EXISTS') {
        return reply.status(409).send({ error: 'Já existe um utilizador registado com este email.' });
      }
      throw error;
    }
  }

  async login(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = loginSchema.parse(request.body);
      const user = await service.validateCredentials(body);

      // Gerar o JWT Token assinando os dados do utilizador
      const token = await reply.jwtSign(
        {
          role: user.role,
          restaurantId: user.restaurantId ?? null,
        },
        {
          sub: user.id,
          expiresIn: '7d',
        }
      );

      return reply.send({ user, token });
    } catch (error: any) {
      if (error.message === 'INVALID_CREDENTIALS') {
        return reply.status(401).send({ error: 'Email ou password incorretos.' });
      }
      throw error;
    }
  }
}