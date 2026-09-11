import { prisma } from "../../lib/prisma.js";
import { CreateCategoryInput, CreateMenuItemInput } from "./menu.schema.js";

export class MenuRepository {
  // --- Categorias ---
  async createCategory(data: CreateCategoryInput) {
    return prisma.menuCategory.create({ data });
  }

  async findCategoryById(id: string) {
    return prisma.menuCategory.findUnique({ where: { id } });
  }

  async findCategoriesByRestaurantId(restaurantId: string) {
    return prisma.menuCategory.findMany({
      where: { restaurantId, active: true },
      orderBy: { sortOrder: "asc" },
    });
  }

  async findCategoryByNameAndRestaurant(restaurantId: string, name: string) {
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
  async createMenuItem(data: CreateMenuItemInput) {
    return prisma.menuItem.create({
      data: {
        ...data,
        price: data.price, // O Prisma converte number para Decimal
      },
    });
  }

  // Obter o Menu Completo (Categorias + Produtos agrupados)
  async getFullMenuByRestaurantId(restaurantId: string) {
    return prisma.menuCategory.findMany({
      where: { restaurantId, active: true },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        items: {
          where: { active: true },
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            name: true,
            description: true,
            price: true,
            imageUrl: true,
          },
        },
      },
    });
  }
}
