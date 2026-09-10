import { prisma } from '../../lib/prisma.js';
import { CreateRestaurantInput } from './restaurant.schema.js';

export class RestaurantsRepository {
  async findBySlug(slug: string) {
    return prisma.restaurant.findUnique({
      where: { slug },
    });
  }

  async create(data: CreateRestaurantInput) {
    return prisma.restaurant.create({
      data,
    });
  }

  async findLastTableByRestaurantId(restaurantId: string) {
    return prisma.table.findFirst({
      where: { restaurantId },
      orderBy: { number: 'desc' },
    });
  }

  async createManyTables(tables: Array<{ restaurantId: string; number: number }>) {
    return prisma.table.createMany({
      data: tables,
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
          },
        },
      },
    });
  }
}