import { FastifyReply, FastifyRequest } from 'fastify';
import { changePasswordSchema, forgotPasswordSchema, inviteUserSchema, loginSchema, memberParamsSchema, registerUserSchema, resetPasswordSchema, updateMemberSchema, updateProfileSchema, verifyResetCodeSchema } from './auth.schema.js';
import { restaurantIdForWrite } from '../../lib/tenant.js';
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
      const authenticated = await service.validateCredentials(body);
      const { tokenVersion, ...user } = authenticated;

      // Gerar o JWT Token assinando os dados do utilizador
      const token = await reply.jwtSign(
        {
          role: user.role,
          restaurantId: user.restaurantId ?? null,
          tokenVersion,
        },
        {
          sub: user.id,
          expiresIn: '7d',
        }
      );

      return reply.send({ user, token });
    } catch (error: any) {
      if (error.message === 'INVALID_CREDENTIALS') {
        return reply.status(401).send({ error: 'Email ou palavra-passe incorretos.' });
      }
      throw error;
    }
  }

  async invite(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = inviteUserSchema.parse(request.body);
      const restaurantId = restaurantIdForWrite(request.user, body.restaurantId);
      const user = await service.invite(restaurantId, body);
      return reply.status(201).send(user);
    } catch (error: any) {
      if (error.message === 'EMAIL_ALREADY_EXISTS') {
        return reply.status(409).send({ error: 'Já existe um utilizador registado com este email.' });
      }
      throw error;
    }
  }

  async listTeam(request: FastifyRequest, reply: FastifyReply) {
    const restaurantId = restaurantIdForWrite(request.user);
    const team = await service.listTeam(restaurantId);
    return reply.send(team);
  }

  async updateMember(request: FastifyRequest, reply: FastifyReply) {
    try {
      const { userId } = memberParamsSchema.parse(request.params);
      const { active } = updateMemberSchema.parse(request.body);
      const restaurantId = restaurantIdForWrite(request.user);
      const member = await service.setMemberActive(
        request.user.sub,
        restaurantId,
        userId,
        active,
      );
      return reply.send(member);
    } catch (error: any) {
      if (error.message === 'MEMBER_NOT_FOUND') {
        return reply.status(404).send({ error: 'Membro não encontrado neste restaurante.' });
      }
      if (error.message === 'CANNOT_DEACTIVATE_SELF') {
        return reply.status(403).send({ error: 'Não pode desativar a própria conta.' });
      }
      throw error;
    }
  }

  async forgotPassword(request: FastifyRequest, reply: FastifyReply) {
    const body = forgotPasswordSchema.parse(request.body);
    await service.requestPasswordReset(body);
    return reply.send({
      message: 'Se existir uma conta ativa com este email, enviámos as instruções.',
    });
  }

  async verifyResetCode(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = verifyResetCodeSchema.parse(request.body);
      await service.verifyResetCode(body);
      return reply.send({ message: 'Código confirmado.' });
    } catch (error: any) {
      if (error.message === 'RESET_CODE_INVALID') {
        return reply.status(400).send({ error: 'O código é inválido, expirou ou já foi usado.' });
      }
      throw error;
    }
  }

  async resetPassword(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = resetPasswordSchema.parse(request.body);
      await service.resetPassword(body);
      return reply.send({ message: 'Password atualizada. Já pode entrar com a nova password.' });
    } catch (error: any) {
      if (error.message === 'RESET_CODE_INVALID') {
        return reply.status(400).send({ error: 'O código é inválido, expirou ou já foi usado.' });
      }
      throw error;
    }
  }

  async getProfile(request: FastifyRequest, reply: FastifyReply) {
    try {
      const profile = await service.getProfile(request.user.sub);
      return reply.send(profile);
    } catch (error: any) {
      if (error.message === 'USER_NOT_FOUND') {
        return reply.status(404).send({ error: 'Conta não encontrada.' });
      }
      throw error;
    }
  }

  async updateProfile(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = updateProfileSchema.parse(request.body);
      const profile = await service.updateProfile(request.user.sub, body);
      return reply.send(profile);
    } catch (error: any) {
      if (error.message === 'USER_NOT_FOUND') {
        return reply.status(404).send({ error: 'Conta não encontrada.' });
      }
      throw error;
    }
  }

  async changePassword(request: FastifyRequest, reply: FastifyReply) {
    try {
      const body = changePasswordSchema.parse(request.body);
      const updated = await service.changePassword(request.user.sub, body);
      const token = await reply.jwtSign(
        {
          role: updated.role,
          restaurantId: updated.restaurantId ?? null,
          tokenVersion: updated.tokenVersion,
          ...(request.user.impersonatedBy ? { impersonatedBy: request.user.impersonatedBy } : {}),
        },
        {
          sub: updated.id,
          expiresIn: request.user.impersonatedBy ? '15m' : '7d',
        }
      );
      return reply.send({ message: 'Palavra-passe atualizada com sucesso.', token });
    } catch (error: any) {
      if (error.message === 'CURRENT_PASSWORD_INVALID') {
        return reply.status(400).send({ error: 'A palavra-passe atual está incorreta.' });
      }
      if (error.message === 'USER_NOT_FOUND') {
        return reply.status(404).send({ error: 'Conta não encontrada.' });
      }
      throw error;
    }
  }
}