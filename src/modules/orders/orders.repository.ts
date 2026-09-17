import { prisma } from "../../lib/prisma.js";
import { CreateOrderInput, UpdateOrderStatusInput } from "./orders.schema.js";
import { OrderStatus } from "../../generated/prisma/client.js";

export interface PreparedOrderItem {
  menuItemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  notes?: string;
}

export class OrdersRepository {
  async createOrderWithItems(
    data: CreateOrderInput,
    preparedItems: PreparedOrderItem[],
    totalAmount: number,
  ) {
    return prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          restaurantId: data.restaurantId,
          tableId: data.tableId,
          notes: data.notes,
          totalAmount,
          status: "PENDING",
          items: {
            createMany: {
              data: preparedItems,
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
    return prisma.order.findMany({
      where: {
        restaurantId,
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

  async updateOrderStatus(orderId: string, status: OrderStatus) {
    return prisma.order.update({
      where: { id: orderId },
      data: { status },
      include: {
        items: true,
        table: true,
      },
    });
  }
}
