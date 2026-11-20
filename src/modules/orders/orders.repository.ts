import { prisma } from "../../lib/prisma.js";
import { OrderStatus } from "../../generated/prisma/client.js";

export interface PreparedOrderItem {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  notes?: string;
  trackStock?: boolean;
}

export class OrdersRepository {
  async createOrderWithItems(
    data: { restaurantId: string; tableId: string; notes?: string },
    preparedItems: PreparedOrderItem[],
    totalAmount: number,
  ) {
    return prisma.$transaction(async (tx) => {
      for (const item of preparedItems) {
        if (!item.trackStock) continue;
        const updated = await tx.menuItem.update({
          where: { id: item.menuItemId },
          data: { stockCount: { decrement: item.quantity } },
        });
        if (updated.stockCount != null && updated.stockCount < 0) {
          throw new Error("INVALID_MENU_ITEMS");
        }
        if (updated.stockCount === 0) {
          await tx.menuItem.update({
            where: { id: item.menuItemId },
            data: { soldOut: true },
          });
        }
      }

      const order = await tx.order.create({
        data: {
          restaurantId: data.restaurantId,
          tableId: data.tableId,
          notes: data.notes,
          totalAmount,
          status: "PENDING",
          items: {
            createMany: {
              data: preparedItems.map(({ trackStock: _trackStock, ...item }) => item),
            },
          },
        },
        include: {
          items: true,
          table: {
            select: { number: true },
          },
        },
      });

      return order;
    });
  }

  async findByPublicToken(publicToken: string) {
    return prisma.order.findUnique({
      where: { publicToken },
      select: {
        id: true,
        publicToken: true,
        status: true,
        notes: true,
        totalAmount: true,
        createdAt: true,
        updatedAt: true,
        restaurant: {
          select: { suspended: true, archivedAt: true },
        },
        table: {
          select: { number: true },
        },
        items: {
          select: {
            name: true,
            unitPrice: true,
            quantity: true,
            notes: true,
          },
        },
        review: {
          select: { food: true, service: true, venue: true },
        },
      },
    });
  }

  async findOrderById(orderId: string, restaurantId?: string) {
    return prisma.order.findFirst({
      where: {
        id: orderId,
        ...(restaurantId ? { restaurantId } : {}),
      },
      include: {
        items: {
          include: {
            menuItem: true,
          },
        },
        table: true,
      },
    });
  }

  async findOrdersByRestaurant(restaurantId: string, status?: OrderStatus) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return prisma.order.findMany({
      where: {
        restaurantId,
        createdAt: { gte: start },
        ...(status ? { status } : {}),
      },
      orderBy: { createdAt: "desc" },
      include: {
        items: true,
        table: {
          select: { number: true },
        },
      },
    });
  }

  async findOrdersSince(restaurantId: string, from: Date) {
    return prisma.order.findMany({
      where: { restaurantId, createdAt: { gte: from } },
      select: {
        status: true,
        totalAmount: true,
        createdAt: true,
        items: { select: { name: true, quantity: true, unitPrice: true } },
      },
    });
  }

  async updateOrderStatus(
    orderId: string,
    restaurantId: string,
    currentStatus: OrderStatus,
    nextStatus: OrderStatus,
  ) {
    const updated = await prisma.order.updateMany({
      where: { id: orderId, restaurantId, status: currentStatus },
      data: { status: nextStatus },
    });

    if (updated.count !== 1) {
      throw new Error("INVALID_STATUS_TRANSITION");
    }

    return this.findOrderById(orderId, restaurantId);
  }
}
