import { OrdersRepository, PreparedOrderItem } from "./orders.repository.js";
import { CreateOrderInput } from "./orders.schema.js";
import { prisma } from "../../lib/prisma.js";
import { OrderStatus } from "../../generated/prisma/client.js";
import { socketManager } from "../../lib/websocket.js";

export class OrdersService {
  constructor(private ordersRepository: OrdersRepository) {}

  async createOrder(data: CreateOrderInput) {
    // Validar se a mesa existe e pertence ao restaurante indicado
    const table = await prisma.table.findFirst({
      where: {
        id: data.tableId,
        restaurantId: data.restaurantId,
        active: true,
      },
    });

    if (!table) {
      throw new Error("INVALID_TABLE");
    }

    // Extrair IDs dos produtos solicitados
    const menuItemIds = data.items.map((item) => item.menuItemId);

    // Buscar informações atuais dos itens no banco para aplicar o snapshot
    const dbMenuItems = await prisma.menuItem.findMany({
      where: {
        id: { in: menuItemIds },
        restaurantId: data.restaurantId,
        active: true,
      },
    });

    if (dbMenuItems.length !== menuItemIds.length) {
      throw new Error("INVALID_MENU_ITEMS");
    }

    // Map para lookup rápido O(1)
    const itemsMap = new Map(dbMenuItems.map((item) => [item.id, item]));

    let totalAmount = 0;
    const preparedItems: PreparedOrderItem[] = [];

    // 3. Montar itens com snapshot de preço/nome e calcular total
    for (const item of data.items) {
      const dbItem = itemsMap.get(item.menuItemId)!;
      const unitPrice = Number(dbItem.price);
      totalAmount += unitPrice * item.quantity;

      preparedItems.push({
        menuItemId: dbItem.id,
        name: dbItem.name,
        unitPrice,
        quantity: item.quantity,
        notes: item.notes,
      });
    }

    const newOrder = await this.ordersRepository.createOrderWithItems(
      data,
      preparedItems,
      totalAmount,
    );

    socketManager.notifyNewOrder(data.restaurantId, newOrder);
    return newOrder;
  }

  async listRestaurantOrders(restaurantId: string, status?: OrderStatus) {
    return this.ordersRepository.findOrdersByRestaurant(restaurantId, status);
  }

  async updateStatus(orderId: string, status: OrderStatus) {
    const existingOrder = await this.ordersRepository.findOrderById(orderId);
    if (!existingOrder) {
      throw new Error("ORDER_NOT_FOUND");
    }

    const updatedOrder = await this.ordersRepository.updateOrderStatus(
      orderId,
      status,
    );

    // EMITIR EVENTO WEBSOCKET DE MUDANÇA DE ESTADO
    socketManager.notifyStatusUpdate(existingOrder.restaurantId, updatedOrder);

    return updatedOrder;
  }
}
