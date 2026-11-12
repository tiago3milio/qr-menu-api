import { prisma } from "../../lib/prisma.js";
export class MenuRepository {
    // --- Categorias ---
    async createCategory(data) {
        return prisma.menuCategory.create({ data });
    }
    async findRestaurantBySlug(slug) {
        return prisma.restaurant.findUnique({
            where: { slug },
            select: {
                id: true,
                name: true,
                slug: true,
                logoUrl: true,
                primaryColor: true,
                accentColor: true,
                openingHours: true,
                suspended: true,
            },
        });
    }
    async findRestaurantById(id) {
        return prisma.restaurant.findUnique({
            where: { id },
            select: { id: true, suspended: true },
        });
    }
    async updateCategory(id, data) {
        return prisma.menuCategory.update({
            where: { id },
            data,
        });
    }
    async findMenuItemInRestaurant(id, restaurantId) {
        return prisma.menuItem.findFirst({
            where: { id, restaurantId },
        });
    }
    async updateMenuItem(id, data) {
        return prisma.menuItem.update({
            where: { id },
            data,
        });
    }
    async setCategorySoldOut(id, soldOut) {
        return prisma.menuCategory.update({
            where: { id },
            data: { soldOut },
        });
    }
    async setMenuItemSoldOut(id, soldOut) {
        return prisma.menuItem.update({
            where: { id },
            data: { soldOut },
        });
    }
    async findCategoryById(id) {
        return prisma.menuCategory.findUnique({ where: { id } });
    }
    async findCategoriesByRestaurantId(restaurantId) {
        return prisma.menuCategory.findMany({
            where: { restaurantId, active: true },
            orderBy: { sortOrder: "asc" },
        });
    }
    async findMenuItemByName(restaurantId, categoryId, name) {
        return prisma.menuItem.findFirst({
            where: {
                restaurantId,
                categoryId,
                name: {
                    equals: name,
                    mode: "insensitive",
                },
            },
        });
    }
    async findCategoryNameConflict(restaurantId, name, excludeId) {
        return prisma.menuCategory.findFirst({
            where: {
                restaurantId,
                id: { not: excludeId },
                name: { equals: name, mode: "insensitive" },
            },
        });
    }
    async findMenuItemNameConflict(restaurantId, categoryId, name, excludeId) {
        return prisma.menuItem.findFirst({
            where: {
                restaurantId,
                categoryId,
                id: { not: excludeId },
                name: { equals: name, mode: "insensitive" },
            },
        });
    }
    async findCategoryByNameAndRestaurant(restaurantId, name) {
        return prisma.menuCategory.findFirst({
            where: {
                restaurantId,
                name: {
                    equals: name,
                    mode: "insensitive",
                },
                active: true,
            },
        });
    }
    // --- Produtos / Menu Items ---
    async createMenuItem(data) {
        return prisma.menuItem.create({
            data: {
                ...data,
                price: data.price, // O Prisma converte number para Decimal
            },
        });
    }
    // Obter o Menu Completo (Categorias + Produtos agrupados)
    async getFullMenuByRestaurantId(restaurantId) {
        return prisma.menuCategory.findMany({
            where: { restaurantId, active: true },
            orderBy: { sortOrder: "asc" },
            select: {
                id: true,
                name: true,
                soldOut: true,
                items: {
                    where: { active: true },
                    orderBy: { sortOrder: "asc" },
                    select: {
                        id: true,
                        name: true,
                        description: true,
                        price: true,
                        imageUrl: true,
                        soldOut: true,
                        isVegan: true,
                        isGlutenFree: true,
                    },
                },
            },
        });
    }
}
