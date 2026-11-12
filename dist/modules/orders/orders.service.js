import { prisma } from "../../lib/prisma.js";
import { socketManager } from "../../lib/websocket.js";
const NEXT_STATUS = {
    PENDING: "PREPARING",
    PREPARING: "READY",
    READY: "DELIVERED",
    DELIVERED: null,
};
export class OrdersService {
    ordersRepository;
    constructor(ordersRepository) {
        this.ordersRepository = ordersRepository;
    }
    async createOrder(data) {
        const restaurant = await prisma.restaurant.findUnique({
            where: { slug: data.slug },
            select: { id: true, suspended: true },
        });
        if (!restaurant || restaurant.suspended) {
            throw new Error("RESTAURANT_UNAVAILABLE");
        }
        const table = await prisma.table.findFirst({
            where: {
                restaurantId: restaurant.id,
                number: data.tableNumber,
                active: true,
            },
        });
        if (!table) {
            throw new Error("INVALID_TABLE");
        }
        const restaurantId = restaurant.id;
        // 2. Extrair IDs únicos dos produtos solicitados
        const menuItemIds = data.items.map((item) => item.menuItemId);
        const uniqueMenuItemIds = Array.from(new Set(menuItemIds));
        // Buscar informações atuais dos itens no banco para aplicar o snapshot
        const dbMenuItems = await prisma.menuItem.findMany({
            where: {
                id: { in: uniqueMenuItemIds },
                restaurantId,
                active: true,
                soldOut: false,
                category: { active: true, soldOut: false },
            },
        });
        if (dbMenuItems.length !== uniqueMenuItemIds.length) {
            throw new Error("INVALID_MENU_ITEMS");
        }
        // Map para lookup rápido O(1)
        const itemsMap = new Map(dbMenuItems.map((item) => [item.id, item]));
        let totalAmount = 0;
        const preparedItems = [];
        // 3. Montar itens com snapshot de preço/nome e calcular total
        for (const item of data.items) {
            const dbItem = itemsMap.get(item.menuItemId);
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
        const newOrder = await this.ordersRepository.createOrderWithItems({ restaurantId, tableId: table.id, notes: data.notes }, preparedItems, totalAmount);
        socketManager.notifyNewOrder(restaurantId, newOrder);
        return newOrder;
    }
    async getPublicOrder(publicToken) {
        const order = await this.ordersRepository.findByPublicToken(publicToken);
        if (!order || order.restaurant.suspended) {
            throw new Error("ORDER_NOT_FOUND");
        }
        const { restaurant: _restaurant, ...visible } = order;
        return visible;
    }
    async getOrder(orderId, restaurantId) {
        const order = await this.ordersRepository.findOrderById(orderId, restaurantId);
        if (!order) {
            throw new Error("ORDER_NOT_FOUND");
        }
        return order;
    }
    async listRestaurantOrders(restaurantId, status) {
        return this.ordersRepository.findOrdersByRestaurant(restaurantId, status);
    }
    async updateStatus(orderId, nextStatus, restaurantId, currentStatus) {
        if (NEXT_STATUS[currentStatus] !== nextStatus) {
            throw new Error("INVALID_STATUS_TRANSITION");
        }
        const updatedOrder = await this.ordersRepository.updateOrderStatus(orderId, restaurantId, currentStatus, nextStatus);
        if (!updatedOrder) {
            throw new Error("ORDER_NOT_FOUND");
        }
        socketManager.notifyStatusUpdate(restaurantId, {
            orderId: updatedOrder.id,
            status: updatedOrder.status,
            updatedAt: updatedOrder.updatedAt,
        });
        return updatedOrder;
    }
}
