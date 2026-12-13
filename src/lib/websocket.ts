import { WebSocket } from "ws";

type RoomMap = Map<string, Set<WebSocket>>;

const HEARTBEAT_MS = 30_000;

class OrderSocketManager {
  private connections = new Map<string, Set<WebSocket>>();
  private publicMenus = new Map<string, Set<WebSocket>>();
  private tableRooms = new Map<string, Set<WebSocket>>();
  private alive = new WeakSet<WebSocket>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  addConnection(restaurantId: string, socket: WebSocket) {
    this.track(this.connections, restaurantId, socket, () => {
      this.drop(this.connections, restaurantId, socket);
    });
  }

  addGuest(restaurantId: string, tableId: string | null, socket: WebSocket) {
    const tableKey = tableId ? `${restaurantId}:${tableId}` : null;
    const cleanup = () => {
      this.drop(this.publicMenus, restaurantId, socket);
      if (tableKey) this.drop(this.tableRooms, tableKey, socket);
    };
    this.track(this.publicMenus, restaurantId, socket, cleanup);
    if (tableKey) this.place(this.tableRooms, tableKey, socket);
  }

  private track(rooms: RoomMap, key: string, socket: WebSocket, cleanup: () => void) {
    if (!socket || typeof socket.on !== "function") return;
    this.alive.add(socket);
    this.place(rooms, key, socket);
    socket.on("pong", () => {
      this.alive.add(socket);
    });
    socket.on("close", cleanup);
    socket.on("error", cleanup);
    this.ensureHeartbeat();
  }

  private ensureHeartbeat() {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      const sockets = this.allSockets();
      if (sockets.size === 0) {
        this.stopHeartbeat();
        return;
      }
      for (const socket of sockets) {
        if (socket.readyState !== WebSocket.OPEN) continue;
        if (!this.alive.has(socket)) {
          try {
            socket.terminate();
          } catch {
            // Socket já encerrado.
          }
          continue;
        }
        this.alive.delete(socket);
        try {
          socket.ping();
        } catch {
          try {
            socket.terminate();
          } catch {
            // Ignora falha ao terminar socket morto.
          }
        }
      }
    }, HEARTBEAT_MS);
    this.heartbeatTimer.unref?.();
  }

  private stopHeartbeat() {
    if (!this.heartbeatTimer) return;
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private allSockets() {
    const sockets = new Set<WebSocket>();
    for (const rooms of [this.connections, this.publicMenus, this.tableRooms]) {
      for (const room of rooms.values()) {
        for (const socket of room) sockets.add(socket);
      }
    }
    return sockets;
  }

  private place(rooms: RoomMap, key: string, socket: WebSocket) {
    const room = rooms.get(key) ?? new Set<WebSocket>();
    room.add(socket);
    rooms.set(key, room);
  }

  private drop(rooms: RoomMap, key: string, socket: WebSocket) {
    const sockets = rooms.get(key);
    if (!sockets) return;
    sockets.delete(socket);
    if (sockets.size === 0) rooms.delete(key);
  }

  private broadcast(rooms: RoomMap, key: string, event: string, data: unknown) {
    const sockets = rooms.get(key);
    if (!sockets || sockets.size === 0) return;
    const payload = JSON.stringify({ event, data });
    for (const socket of sockets) {
      if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(payload);
        } catch {
          this.drop(rooms, key, socket);
        }
      } else if (socket.readyState === WebSocket.CLOSING || socket.readyState === WebSocket.CLOSED) {
        this.drop(rooms, key, socket);
      }
    }
  }

  send(socket: WebSocket, event: string, data: unknown) {
    if (socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ event, data }));
  }

  notifyNewOrder(restaurantId: string, orderData: unknown) {
    this.broadcast(this.connections, restaurantId, "NEW_ORDER", orderData);
  }

  notifyStatusUpdate(
    restaurantId: string,
    tableId: string | null,
    orderData: { orderId: string; publicToken: string; status: string; updatedAt: Date | string },
  ) {
    this.broadcast(this.connections, restaurantId, "ORDER_STATUS_UPDATED", orderData);
    if (tableId) {
      this.broadcast(this.tableRooms, `${restaurantId}:${tableId}`, "ORDER_STATUS_UPDATED", {
        publicToken: orderData.publicToken,
        status: orderData.status,
        updatedAt: orderData.updatedAt,
      });
    }
  }

  notifyMenuUpdated(restaurantId: string) {
    const data = { restaurantId };
    this.broadcast(this.connections, restaurantId, "MENU_UPDATED", data);
    this.broadcast(this.publicMenus, restaurantId, "MENU_UPDATED", data);
  }

  notifyCart(restaurantId: string, tableId: string, data: unknown) {
    this.broadcast(this.tableRooms, `${restaurantId}:${tableId}`, "CART_UPDATED", data);
  }

  snapshot() {
    const ids = new Set<string>([...this.connections.keys(), ...this.publicMenus.keys()]);
    for (const key of this.tableRooms.keys()) {
      const split = key.lastIndexOf(":");
      if (split > 0) ids.add(key.slice(0, split));
    }

    return [...ids].map((restaurantId) => {
      let tableClients = 0;
      const prefix = `${restaurantId}:`;
      for (const [key, sockets] of this.tableRooms) {
        if (key.startsWith(prefix)) tableClients += sockets.size;
      }
      return {
        restaurantId,
        kitchen: this.connections.get(restaurantId)?.size ?? 0,
        publicClients: this.publicMenus.get(restaurantId)?.size ?? 0,
        tableClients,
      };
    }).filter((row) => row.kitchen + row.publicClients + row.tableClients > 0);
  }

  closeAll() {
    this.stopHeartbeat();
    const sockets = this.allSockets();
    for (const socket of sockets) {
      try {
        socket.close();
      } catch {
        // O processo está a terminar. Um socket já fechado não impede os outros.
      }
    }
    this.connections.clear();
    this.publicMenus.clear();
    this.tableRooms.clear();
  }
}

export const socketManager = new OrderSocketManager();
