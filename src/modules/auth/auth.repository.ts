import { prisma } from '../../lib/prisma.js';
import { RegisterUserInput } from './auth.schema.js';

export class AuthRepository {
  async findByEmail(email: string) {
    return prisma.user.findUnique({
      where: { email },
    });
  }

  async createUser(data: Omit<RegisterUserInput, 'password'> & { passwordHash: string }) {
    return prisma.user.create({
      data: {
        restaurantId: data.restaurantId,
        name: data.name,
        email: data.email,
        passwordHash: data.passwordHash,
        role: data.role,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        restaurantId: true,
        createdAt: true,
      },
    });
  }
}