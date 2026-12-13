import { restaurantClosed } from "../../lib/availability.js";
import { assertSubscriptionOpen } from "../../lib/subscription.js";
import { categoryIsOpen, dayKeyInZone, salesRangeStart, type SalesRange } from "../../lib/schedule.js";
import { OrdersRepository, PreparedOrderItem } from "./orders.repository.js";
import { CreateOrderInput } from "./orders.schema.js";
import { prisma } from "../../lib/prisma.js";
import { OrderStatus } from "../../generated/prisma/client.js";
import { socketManager } from "../../lib/websocket.js";
import { readCart } from "../carts/cart.service.js";

const NEXT_STATUS: Record<OrderStatus, OrderStatus | null> = {
  PENDING: "PREPARING",
  PREPARING: "READY",
  READY: "DELIVERED",
  DELIVERED: null,
};

export class OrdersService {
  constructor(private ordersRepository: OrdersRepository) {}

  async createOrder(data: CreateOrderInput) {
    const restaurant = await prisma.restaurant.findUnique({
      where: { slug: data.slug },
      select: {
        id: true,
        suspended: true,
        archivedAt: true,
        timezone: true,
        sharedCartEnabled: true,
        smartCategoriesEnabled: true,
        subscriptionStatus: true,
        pastDueAt: true,
      },
    });

    if (!restaurant || restaurantClosed(restaurant)) {
      throw new Error("RESTAURANT_UNAVAILABLE");
    }

    await assertSubscriptionOpen(restaurant);

    const table = await prisma.table.findFirst({
      where: {
        restaurantId: restaurant.id,
        number: data.tableNumber,
        active: true,
        ...(data.qrToken ? { qrToken: data.qrToken } : {}),
      },
    });

    if (!table) {
      throw new Error("INVALID_TABLE");
    }

    if (data.qrToken && restaurant.sharedCartEnabled) {
      try {
        return await this.checkoutSharedCart(restaurant, table.id, data.notes);
      } catch (error) {
        if (!(error instanceof Error) || error.message !== "CART_EMPTY" || !(data.items?.length)) throw error;
      }
    } else if (data.qrToken) {
      throw new Error("SHARED_CART_DISABLED");
    }

    const requested = data.items ?? [];
    const restaurantId = restaurant.id;
    const menuItemIds = requested.map((item) => item.menuItemId);
    const uniqueMenuItemIds = Array.from(new Set(menuItemIds));

    const dbMenuItems = await prisma.menuItem.findMany({
      where: {
        id: { in: uniqueMenuItemIds },
        restaurantId,
        active: true,
        soldOut: false,
        OR: [{ stockCount: null }, { stockCount: { gt: 0 } }],
        category: { active: true, soldOut: false },
      },
      include: {
        category: { select: { availableFrom: true, availableUntil: true } },
      },
    });

    if (dbMenuItems.length !== uniqueMenuItemIds.length) {
      throw new Error("INVALID_MENU_ITEMS");
    }

    if (
      restaurant.smartCategoriesEnabled &&
      dbMenuItems.some(
        (item) => !categoryIsOpen(item.category.availableFrom, item.category.availableUntil, new Date(), restaurant.timezone),
      )
    ) {
      throw new Error("CATEGORY_CLOSED");
    }

    const itemsMap = new Map(dbMenuItems.map((item) => [item.id, item]));
    let totalAmount = 0;
    const preparedItems: PreparedOrderItem[] = [];

    for (const item of requested) {
      const dbItem = itemsMap.get(item.menuItemId)!;
      if (dbItem.stockCount != null && item.quantity > dbItem.stockCount) {
        throw new Error("INVALID_MENU_ITEMS");
      }
      const unitPrice = Number(dbItem.price);
      totalAmount += unitPrice * item.quantity;
      preparedItems.push({
        menuItemId: dbItem.id,
        name: dbItem.name,
        unitPrice,
        quantity: item.quantity,
        notes: item.notes,
        trackStock: dbItem.stockCount != null,
      });
    }

    const newOrder = await this.ordersRepository.createOrderWithItems(
      { restaurantId, tableId: table.id, notes: data.notes },
      preparedItems,
      totalAmount,
    );

    socketManager.notifyNewOrder(restaurantId, newOrder);
    if (preparedItems.some((item) => item.trackStock)) {
      socketManager.notifyMenuUpdated(restaurantId);
    }
    return newOrder;
  }

  private async checkoutSharedCart(
    restaurant: { id: string; timezone: string; smartCategoriesEnabled: boolean },
    tableId: string,
    notes?: string,
  ) {
    const order = await prisma.$transaction(async (tx) => {
      const carts = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM table_carts
        WHERE restaurant_id = ${restaurant.id} AND table_id = ${tableId}
        FOR UPDATE
      `;
      const cart = carts[0];
      if (!cart) throw new Error("CART_EMPTY");

      const lines = await tx.tableCartLine.findMany({
        where: { cartId: cart.id },
        include: {
          menuItem: {
            include: {
              category: {
                select: {
                  restaurantId: true,
                  active: true,
                  soldOut: true,
                  availableFrom: true,
                  availableUntil: true,
                },
              },
            },
          },
        },
      });

      const usable = lines.filter((line) => {
        const item = line.menuItem;
        if (item.restaurantId !== restaurant.id || item.category.restaurantId !== restaurant.id) return false;
        if (!item.active || !item.category.active || item.soldOut || item.category.soldOut || item.stockCount === 0) return false;
        if (item.stockCount != null && line.quantity > item.stockCount) return false;
        if (!restaurant.smartCategoriesEnabled) return true;
        return categoryIsOpen(item.category.availableFrom, item.category.availableUntil, new Date(), restaurant.timezone);
      });

      if (usable.length === 0) {
        throw new Error(lines.length === 0 ? "CART_EMPTY" : "INVALID_MENU_ITEMS");
      }

      let totalAmount = 0;
      const preparedItems: PreparedOrderItem[] = usable.map((line) => {
        const unitPrice = Number(line.menuItem.price);
        totalAmount += unitPrice * line.quantity;
        return {
          menuItemId: line.menuItem.id,
          name: line.menuItem.name,
          unitPrice,
          quantity: line.quantity,
          notes: line.notes ?? undefined,
          trackStock: line.menuItem.stockCount != null,
        };
      });

      for (const item of preparedItems) {
        if (!item.trackStock) continue;
        const updated = await tx.menuItem.update({
          where: { id: item.menuItemId },
          data: { stockCount: { decrement: item.quantity } },
        });
        if (updated.restaurantId !== restaurant.id) throw new Error("INVALID_MENU_ITEMS");
        if (updated.stockCount != null && updated.stockCount < 0) throw new Error("INVALID_MENU_ITEMS");
        if (updated.stockCount === 0) {
          await tx.menuItem.update({ where: { id: item.menuItemId }, data: { soldOut: true } });
        }
      }

      const created = await tx.order.create({
        data: {
          restaurantId: restaurant.id,
          tableId,
          notes,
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
          table: { select: { number: true } },
        },
      });

      await tx.tableCartLine.deleteMany({ where: { id: { in: usable.map((line) => line.id) } } });
      return { created, tracked: preparedItems.some((item) => item.trackStock) };
    });

    socketManager.notifyNewOrder(restaurant.id, order.created);
    const snapshot = await readCart(restaurant.id, tableId);
    socketManager.notifyCart(restaurant.id, tableId, { ...snapshot, opId: null });
    if (order.tracked) socketManager.notifyMenuUpdated(restaurant.id);
    return order.created;
  }

  async getPublicOrder(publicToken: string) {
    const order = await this.ordersRepository.findByPublicToken(publicToken);

    if (!order || restaurantClosed(order.restaurant)) {
      throw new Error("ORDER_NOT_FOUND");
    }

    const { restaurant: _restaurant, review, ...visible } = order;
    return {
      ...visible,
      review: review ? { atendimento: review.service } : null,
    };
  }

  async reviewPublicOrder(
    publicToken: string,
    scores: { atendimento: number },
  ) {
    const order = await this.ordersRepository.findByPublicToken(publicToken);
    if (!order || restaurantClosed(order.restaurant)) throw new Error("ORDER_NOT_FOUND");
    if (order.status !== "DELIVERED") throw new Error("ORDER_NOT_DELIVERED");
    if (order.review) throw new Error("REVIEW_EXISTS");
    await prisma.orderReview.create({
      data: {
        orderId: order.id,
        food: scores.atendimento,
        service: scores.atendimento,
        venue: scores.atendimento,
      },
    });
    return this.getPublicOrder(publicToken);
  }

  async getOrder(orderId: string, restaurantId: string) {
    const order = await this.ordersRepository.findOrderById(orderId, restaurantId);

    if (!order) {
      throw new Error("ORDER_NOT_FOUND");
    }

    return order;
  }

  async listRestaurantOrders(restaurantId: string, status?: OrderStatus) {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { timezone: true },
    });
    const since = salesRangeStart("today", restaurant?.timezone || "Europe/Lisbon");
    return this.ordersRepository.findOrdersByRestaurant(restaurantId, since, status);
  }

  async salesSummary(restaurantId: string, range: SalesRange) {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { timezone: true },
    });
    const zone = restaurant?.timezone || "Europe/Lisbon";
    const from = salesRangeStart(range, zone);
    const orders = await this.ordersRepository.findOrdersSince(restaurantId, from);
    const byStatus = { PENDING: 0, PREPARING: 0, READY: 0, DELIVERED: 0 };
    const days = new Map<string, { orders: number; sales: number }>();
    const dishes = new Map<string, { name: string; quantity: number; revenue: number }>();
    let sales = 0;
    for (const order of orders) {
      byStatus[order.status] += 1;
      const total = Number(order.totalAmount);
      sales += total;
      const key = dayKeyInZone(order.createdAt, zone);
      const day = days.get(key) ?? { orders: 0, sales: 0 };
      day.orders += 1;
      day.sales += total;
      days.set(key, day);
      for (const item of order.items) {
        const current = dishes.get(item.name) ?? { name: item.name, quantity: 0, revenue: 0 };
        current.quantity += item.quantity;
        current.revenue += item.quantity * Number(item.unitPrice);
        dishes.set(item.name, current);
      }
    }
    const amount = (value: number) => value.toFixed(2);
    return {
      range,
      from: from.toISOString(),
      orders: orders.length,
      sales: amount(sales),
      averageTicket: amount(orders.length ? sales / orders.length : 0),
      inProgress: byStatus.PENDING + byStatus.PREPARING + byStatus.READY,
      delivered: byStatus.DELIVERED,
      byStatus,
      days: [...days.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([date, row]) => ({ date, orders: row.orders, sales: amount(row.sales) })),
      topDishes: [...dishes.values()]
        .sort((left, right) => right.quantity - left.quantity || right.revenue - left.revenue)
        .slice(0, 5)
        .map((dish) => ({ name: dish.name, quantity: dish.quantity, revenue: amount(dish.revenue) })),
    };
  }

  async updateStatus(
    orderId: string,
    nextStatus: OrderStatus,
    restaurantId: string,
    currentStatus: OrderStatus,
  ) {
    if (NEXT_STATUS[currentStatus] !== nextStatus) {
      throw new Error("INVALID_STATUS_TRANSITION");
    }

    const updatedOrder = await this.ordersRepository.updateOrderStatus(
      orderId,
      restaurantId,
      currentStatus,
      nextStatus,
    );

    if (!updatedOrder) {
      throw new Error("ORDER_NOT_FOUND");
    }

    socketManager.notifyStatusUpdate(restaurantId, updatedOrder.tableId, {
      orderId: updatedOrder.id,
      publicToken: updatedOrder.publicToken,
      status: updatedOrder.status,
      updatedAt: updatedOrder.updatedAt,
    });

    return updatedOrder;
  }
}
