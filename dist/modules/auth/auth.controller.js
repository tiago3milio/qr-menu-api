import { inviteUserSchema, loginSchema, memberParamsSchema, registerUserSchema, updateMemberSchema } from './auth.schema.js';
import { restaurantIdForWrite } from '../../lib/tenant.js';
import { AuthRepository } from './auth.repository.js';
import { AuthService } from './auth.service.js';
const repository = new AuthRepository();
const service = new AuthService(repository);
export class AuthController {
    async register(request, reply) {
        try {
            const body = registerUserSchema.parse(request.body);
            const user = await service.register(body);
            return reply.status(201).send(user);
        }
        catch (error) {
            if (error.message === 'EMAIL_ALREADY_EXISTS') {
                return reply.status(409).send({ error: 'Já existe um utilizador registado com este email.' });
            }
            throw error;
        }
    }
    async login(request, reply) {
        try {
            const body = loginSchema.parse(request.body);
            const user = await service.validateCredentials(body);
            // Gerar o JWT Token assinando os dados do utilizador
            const token = await reply.jwtSign({
                role: user.role,
                restaurantId: user.restaurantId ?? null,
            }, {
                sub: user.id,
                expiresIn: '7d',
            });
            return reply.send({ user, token });
        }
        catch (error) {
            if (error.message === 'INVALID_CREDENTIALS') {
                return reply.status(401).send({ error: 'Email ou password incorretos.' });
            }
            throw error;
        }
    }
    async invite(request, reply) {
        try {
            const body = inviteUserSchema.parse(request.body);
            const restaurantId = restaurantIdForWrite(request.user, body.restaurantId);
            const user = await service.invite(restaurantId, body);
            return reply.status(201).send(user);
        }
        catch (error) {
            if (error.message === 'EMAIL_ALREADY_EXISTS') {
                return reply.status(409).send({ error: 'Já existe um utilizador registado com este email.' });
            }
            throw error;
        }
    }
    async listTeam(request, reply) {
        const restaurantId = restaurantIdForWrite(request.user);
        const team = await service.listTeam(restaurantId);
        return reply.send(team);
    }
    async updateMember(request, reply) {
        try {
            const { userId } = memberParamsSchema.parse(request.params);
            const { active } = updateMemberSchema.parse(request.body);
            const restaurantId = restaurantIdForWrite(request.user);
            const member = await service.setMemberActive(request.user.sub, restaurantId, userId, active);
            return reply.send(member);
        }
        catch (error) {
            if (error.message === 'MEMBER_NOT_FOUND') {
                return reply.status(404).send({ error: 'Membro não encontrado neste restaurante.' });
            }
            if (error.message === 'CANNOT_DEACTIVATE_SELF') {
                return reply.status(403).send({ error: 'Não pode desativar a própria conta.' });
            }
            if (error.message === 'CANNOT_CHANGE_OWNER') {
                return reply.status(403).send({ error: 'Não pode desativar a conta do dono.' });
            }
            throw error;
        }
    }
}
