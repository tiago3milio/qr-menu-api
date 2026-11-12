import { prisma } from '../../lib/prisma.js';
import { CreateRestaurantInput, UpdateRestaurantInput } from './restaurant.schema.js';

export class RestaurantsRepository {
  async findBySlug(slug: string) {
    return prisma.restaurant.findUnique({
      where: { slug },
    });
  }

  async create(data: CreateRestaurantInput, timezone: string) {
    const { admin: _admin, ...identity } = data;
    return prisma.restaurant.create({
      data: { ...identity, timezone },
    });
  }

  async findUserById(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: { id: true, restaurantId: true },
    });
  }

  async createAndAttachAdmin(userId: string, data: CreateRestaurantInput, timezone: string) {
    const { admin: _admin, ...identity } = data;
    return prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({ data: { ...identity, timezone } });
      await tx.user.update({
        where: { id: userId },
        data: { restaurantId: restaurant.id, role: "ADMIN" },
      });
      return restaurant;
    });
  }

  async findLastTableByRestaurantId(restaurantId: string) {
    return prisma.table.findFirst({
      where: { restaurantId },
      orderBy: { number: 'desc' },
    });
  }

  async countActiveTables(restaurantId: string) {
    return prisma.table.count({ where: { restaurantId, active: true } });
  }

  async createManyTables(tables: Array<{ restaurantId: string; number: number }>) {
    return prisma.table.createMany({
      data: tables,
    });
  }

  async findById(id: string) {
    return prisma.restaurant.findUnique({
      where: { id },
    });
  }

  async update(id: string, data: UpdateRestaurantInput) {
    return prisma.restaurant.update({
      where: { id },
      data,
    });
  }

  async setSuspended(id: string, suspended: boolean) {
    return prisma.restaurant.update({
      where: { id },
      data: { suspended },
    });
  }

  async setArchived(id: string, archived: boolean) {
    return prisma.restaurant.update({
      where: { id },
      data: { archivedAt: archived ? new Date() : null },
    });
  }

  async deleteTenant(id: string) {
    await prisma.$transaction(async (tx) => {
      await tx.order.deleteMany({ where: { restaurantId: id } });
      await tx.menuItem.deleteMany({ where: { restaurantId: id } });
      await tx.table.deleteMany({ where: { restaurantId: id } });
      await tx.restaurant.delete({ where: { id } });
    });
  }

  async findTableInRestaurant(tableId: string, restaurantId: string) {
    return prisma.table.findFirst({
      where: { id: tableId, restaurantId },
    });
  }

  async setTableActive(tableId: string, active: boolean) {
    return prisma.table.update({
      where: { id: tableId },
      data: { active },
    });
  }

  async findTablesByRestaurantId(restaurantId: string) {
    return prisma.table.findMany({
      where: { restaurantId },
      orderBy: { number: 'asc' },
    });
  }

  async findTableByQrToken(qrToken: string) {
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
            archivedAt: true,
            subscriptionStatus: true,
            pastDueAt: true,
          },
        },
      },
    });
  }
}