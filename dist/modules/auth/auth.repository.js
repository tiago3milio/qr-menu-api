import { prisma } from "../../lib/prisma.js";
export class AuthRepository {
    async findByEmail(email) {
        return prisma.user.findUnique({
            where: { email },
        });
    }
    async listByRestaurant(restaurantId) {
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
    async findById(id) {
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
    async setActive(id, active) {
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
    async createUser(data) {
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
