import { prisma } from "../../lib/prisma.js";
import { UserRole } from "../../generated/prisma/client.js";

type CreateUserData = {
  restaurantId?: string | null;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
};

export class AuthRepository {
  async findByEmail(email: string) {
    return prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
    });
  }

  async listByRestaurant(restaurantId: string) {
    return prisma.user.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        restaurantId: true,
        active: true,
        createdAt: true,
      },
    });
  }

  async findById(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        restaurantId: true,
        active: true,
      },
    });
  }

  async findWithPasswordById(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        active: true,
        passwordHash: true,
      },
    });
  }

  async updateName(id: string, name: string) {
    return prisma.user.update({
      where: { id },
      data: { name },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        restaurantId: true,
      },
    });
  }

  async updatePassword(id: string, passwordHash: string) {
    return prisma.user.update({
      where: { id },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
      select: {
        id: true,
        role: true,
        restaurantId: true,
        tokenVersion: true,
      },
    });
  }

  async findRestaurantName(id: string) {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id },
      select: { name: true },
    });
    return restaurant?.name ?? "QR Menu";
  }

  async setRestaurant(id: string, restaurantId: string | null) {
    return prisma.user.update({
      where: { id },
      data: { restaurantId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        restaurantId: true,
      },
    });
  }

  async deleteUser(id: string) {
    await prisma.user.delete({ where: { id } });
  }

  async setActive(id: string, active: boolean) {
    return prisma.user.update({
      where: { id },
      data: { active },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        restaurantId: true,
        active: true,
      },
    });
  }

  async createUser(data: CreateUserData) {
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

  async replaceResetToken(userId: string, tokenHash: string, expiresAt: Date) {
    await prisma.$transaction([
      prisma.passwordResetToken.deleteMany({ where: { userId } }),
      prisma.passwordResetToken.create({
        data: { userId, tokenHash, expiresAt },
      }),
    ]);
  }

  async deleteResetTokens(userId: string) {
    await prisma.passwordResetToken.deleteMany({ where: { userId } });
  }

  async findResetToken(tokenHash: string) {
    return prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        expiresAt: true,
        usedAt: true,
        user: { select: { id: true, active: true } },
      },
    });
  }

  async consumeResetToken(tokenId: string, userId: string, passwordHash: string) {
    await prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: tokenId, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });

      if (consumed.count !== 1) {
        throw new Error("RESET_CODE_INVALID");
      }

      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          tokenVersion: { increment: 1 },
        },
      });
    });
  }
}
