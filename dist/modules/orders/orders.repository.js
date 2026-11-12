import { prisma } from "../../lib/prisma.js";
export class OrdersRepository {
    async createOrderWithItems(data, preparedItems, totalAmount) {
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
    async findByPublicToken(publicToken) {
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
                    select: { suspended: true },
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
            },
        });
    }
    async findOrderById(orderId, restaurantId) {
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
    async findOrdersByRestaurant(restaurantId, status) {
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
    async updateOrderStatus(orderId, restaurantId, currentStatus, nextStatus) {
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
