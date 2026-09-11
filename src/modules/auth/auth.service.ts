import bcrypt from 'bcryptjs';
import { AuthRepository } from './auth.repository.js';
import { LoginInput, RegisterUserInput } from './auth.schema.js';

export class AuthService {
  constructor(private authRepository: AuthRepository) {}

  async register(data: RegisterUserInput) {
    const existingUser = await this.authRepository.findByEmail(data.email);

    if (existingUser) {
      throw new Error('EMAIL_ALREADY_EXISTS');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const { password, ...userData } = data;

    return this.authRepository.createUser({
      ...userData,
      passwordHash,
    });
  }

  async validateCredentials(data: LoginInput) {
    const user = await this.authRepository.findByEmail(data.email);

    if (!user) {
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