import { prisma } from '../../lib/prisma.js';
export class RestaurantsRepository {
    async findBySlug(slug) {
        return prisma.restaurant.findUnique({
            where: { slug },
        });
    }
    async create(data) {
        return prisma.restaurant.create({
            data,
        });
    }
    async findUserById(id) {
        return prisma.user.findUnique({
            where: { id },
            select: { id: true, restaurantId: true },
        });
    }
    async createAndAttachOwner(userId, data) {
        return prisma.$transaction(async (tx) => {
            const restaurant = await tx.restaurant.create({ data });
            await tx.user.update({
                where: { id: userId },
                data: { restaurantId: restaurant.id },
            });
            return restaurant;
        });
    }
    async findLastTableByRestaurantId(restaurantId) {
        return prisma.table.findFirst({
            where: { restaurantId },
            orderBy: { number: 'desc' },
        });
    }
    async createManyTables(tables) {
        return prisma.table.createMany({
            data: tables,
        });
    }
    async findById(id) {
        return prisma.restaurant.findUnique({
            where: { id },
        });
    }
    async update(id, data) {
        return prisma.restaurant.update({
            where: { id },
            data,
        });
    }
    async setSuspended(id, suspended) {
        return prisma.restaurant.update({
            where: { id },
            data: { suspended },
        });
    }
    async findTableInRestaurant(tableId, restaurantId) {
        return prisma.table.findFirst({
            where: { id: tableId, restaurantId },
        });
    }
    async setTableActive(tableId, active) {
        return prisma.table.update({
            where: { id: tableId },
            data: { active },
        });
    }
    async findTablesByRestaurantId(restaurantId) {
        return prisma.table.findMany({
            where: { restaurantId },
            orderBy: { number: 'asc' },
        });
    }
    async findTableByQrToken(qrToken) {
        return prisma.table.findUnique({
            where: { qrToken, active: true },
            select: {
                id: true,
                number: true,
                restaurant: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        logoUrl: true,
                        suspended: true,
                    },
                },
            },
        });
    }
}
