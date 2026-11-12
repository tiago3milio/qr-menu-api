import { prisma } from "../../lib/prisma.js";
import {
  CreateCategoryCommand,
  CreateMenuItemCommand,
  UpdateCategoryInput,
  UpdateMenuItemInput,
} from "./menu.schema.js";

export class MenuRepository {
  // --- Categorias ---
  async createCategory(data: CreateCategoryCommand) {
    return prisma.menuCategory.create({ data });
  }

  async findRestaurantBySlug(slug: string) {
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
        timezone: true,
        suspended: true,
        archivedAt: true,
        subscriptionStatus: true,
        pastDueAt: true,
        sharedCartEnabled: true,
        smartCategoriesEnabled: true,
      },
    });
  }

  async findRestaurantById(id: string) {
    return prisma.restaurant.findUnique({
      where: { id },
      select: { id: true, timezone: true, suspended: true, archivedAt: true, subscriptionStatus: true, pastDueAt: true },
    });
  }

  async updateCategory(id: string, data: UpdateCategoryInput) {
    return prisma.menuCategory.update({
      where: { id },
      data,
    });
  }

  async findMenuItemsByIds(restaurantId: string, ids: string[]) {
    if (ids.length === 0) return [];
    return prisma.menuItem.findMany({
      where: { restaurantId, id: { in: ids } },
      select: { id: true },
    });
  }

  async findMenuItemInRestaurant(id: string, restaurantId: string) {
    return prisma.menuItem.findFirst({
      where: { id, restaurantId },
    });
  }

  async updateMenuItem(id: string, restaurantId: string, data: UpdateMenuItemInput) {
    const { suggestions, ...fields } = data;
    return prisma.$transaction(async (tx) => {
      const item = await tx.menuItem.update({
        where: { id },
        data: fields,
      });
      if (suggestions) {
        await tx.menuSuggestion.deleteMany({ where: { itemId: id, restaurantId } });
        if (suggestions.length > 0) {
          await tx.menuSuggestion.createMany({
            data: suggestions.map((entry) => ({
              restaurantId,
              itemId: id,
              suggestedItemId: entry.suggestedItemId,
              kind: entry.kind,
            })),
          });
        }
      }
      return item;
    });
  }

  async setCategorySoldOut(id: string, soldOut: boolean) {
    return prisma.menuCategory.update({
      where: { id },
      data: { soldOut },
    });
  }

  async setMenuItemSoldOut(id: string, soldOut: boolean) {
    return prisma.menuItem.update({
      where: { id },
      data: { soldOut },
    });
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

  async findMenuItemByName(
    restaurantId: string,
    categoryId: string,
    name: string,
  ) {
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

  async findCategoryNameConflict(
    restaurantId: string,
    name: string,
    excludeId: string,
  ) {
    return prisma.menuCategory.findFirst({
      where: {
        restaurantId,
        id: { not: excludeId },
        name: { equals: name, mode: "insensitive" },
      },
    });
  }

  async findMenuItemNameConflict(
    restaurantId: string,
    categoryId: string,
    name: string,
    excludeId: string,
  ) {
    return prisma.menuItem.findFirst({
      where: {
        restaurantId,
        categoryId,
        id: { not: excludeId },
        name: { equals: name, mode: "insensitive" },
      },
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
  async createMenuItem(data: CreateMenuItemCommand) {
    const { suggestions, ...fields } = data;
    return prisma.$transaction(async (tx) => {
      const item = await tx.menuItem.create({
        data: {
          ...fields,
          price: fields.price,
        },
      });
      if (suggestions?.length) {
        await tx.menuSuggestion.createMany({
          data: suggestions.map((entry) => ({
            restaurantId: fields.restaurantId,
            itemId: item.id,
            suggestedItemId: entry.suggestedItemId,
            kind: entry.kind,
          })),
        });
      }
      return item;
    });
  }

  // Obter o Menu Completo (Categorias + Produtos agrupados)
  async getEditableMenu(restaurantId: string) {
    return prisma.menuCategory.findMany({
      where: { restaurantId },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        soldOut: true,
        active: true,
        sortOrder: true,
        availableFrom: true,
        availableUntil: true,
        items: {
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
            active: true,
            sortOrder: true,
            stockCount: true,
            suggestions: {
              select: { kind: true, suggestedItemId: true },
            },
          },
        },
      },
    });
  }

  async getFullMenuByRestaurantId(restaurantId: string) {
    return prisma.menuCategory.findMany({
      where: { restaurantId, active: true },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        soldOut: true,
        availableFrom: true,
        availableUntil: true,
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
            stockCount: true,
            isVegan: true,
            isGlutenFree: true,
            suggestions: {
              select: {
                kind: true,
                suggested: {
                  select: { id: true, name: true, price: true, soldOut: true, active: true, restaurantId: true },
                },
              },
            },
          },
        },
      },
    });
  }
}
