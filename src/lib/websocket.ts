import { WebSocket } from 'ws';

class OrderSocketManager {
  private connections = new Map<string, Set<WebSocket>>();

  addConnection(restaurantId: string, socket: WebSocket) {
    if (!socket || typeof socket.on !== 'function') {
      return;
    }

    if (!this.connections.has(restaurantId)) {
      this.connections.set(restaurantId, new Set());
    }

    this.connections.get(restaurantId)!.add(socket);

    socket.on('close', () => {
      this.removeConnection(restaurantId, socket);
    });
  }

  removeConnection(restaurantId: string, socket: WebSocket) {
    const sockets = this.connections.get(restaurantId);
    if (sockets) {
      sockets.delete(socket);
      if (sockets.size === 0) {
        this.connections.delete(restaurantId);
      }
    }
  }

  notifyNewOrder(restaurantId: string, orderData: any) {
    const sockets = this.connections.get(restaurantId);
    if (!sockets) return;

    const payload = JSON.stringify({
      event: 'NEW_ORDER',
      data: orderData,
    });

    for (const socket of sockets) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(payload);
      }
    }
  }

  notifyStatusUpdate(restaurantId: string, orderData: any) {
    const sockets = this.connections.get(restaurantId);
    if (!sockets) return;

    const payload = JSON.stringify({
      event: 'ORDER_STATUS_UPDATED',
      data: orderData,
    });

    for (const socket of sockets) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(payload);
      }
    }
  }
}

export const socketManager = new OrderSocketManager();