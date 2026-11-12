import bcrypt from 'bcryptjs';
export class AuthService {
    authRepository;
    constructor(authRepository) {
        this.authRepository = authRepository;
    }
    async register(data) {
        const existingUser = await this.authRepository.findByEmail(data.email);
        if (existingUser) {
            throw new Error('EMAIL_ALREADY_EXISTS');
        }
        const passwordHash = await bcrypt.hash(data.password, 10);
        return this.authRepository.createUser({
            name: data.name,
            email: data.email,
            passwordHash,
            role: 'OWNER',
        });
    }
    async invite(restaurantId, data) {
        const existingUser = await this.authRepository.findByEmail(data.email);
        if (existingUser) {
            throw new Error('EMAIL_ALREADY_EXISTS');
        }
        const passwordHash = await bcrypt.hash(data.password, 10);
        return this.authRepository.createUser({
            restaurantId,
            name: data.name,
            email: data.email,
            passwordHash,
            role: data.role,
        });
    }
    async listTeam(restaurantId) {
        return this.authRepository.listByRestaurant(restaurantId);
    }
    async setMemberActive(actorId, restaurantId, userId, active) {
        if (actorId === userId) {
            throw new Error('CANNOT_DEACTIVATE_SELF');
        }
        const member = await this.authRepository.findById(userId);
        if (!member || member.restaurantId !== restaurantId) {
            throw new Error('MEMBER_NOT_FOUND');
        }
        if (member.role === 'OWNER') {
            throw new Error('CANNOT_CHANGE_OWNER');
        }
        return this.authRepository.setActive(userId, active);
    }
    async validateCredentials(data) {
        const user = await this.authRepository.findByEmail(data.email);
        if (!user || !user.active) {
            throw new Error('INVALID_CREDENTIALS');
        }
        const isPasswordValid = await bcrypt.compare(data.password, user.passwordHash);
        if (!isPasswordValid) {
            throw new Error('INVALID_CREDENTIALS');
        }
        return {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            restaurantId: user.restaurantId,
        };
    }
}
