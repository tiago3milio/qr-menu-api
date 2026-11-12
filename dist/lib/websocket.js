import { WebSocket } from 'ws';
class OrderSocketManager {
    connections = new Map();
    addConnection(restaurantId, socket) {
        if (!socket || typeof socket.on !== 'function') {
            return;
        }
        if (!this.connections.has(restaurantId)) {
            this.connections.set(restaurantId, new Set());
        }
        const room = this.connections.get(restaurantId);
        room.add(socket);
        // Eventos de limpeza de socket
        const cleanup = () => this.removeConnection(restaurantId, socket);
        socket.on('close', cleanup);
        socket.on('error', (err) => {
            // Evita unhandled errors no event emitter do socket
            cleanup();
        });
    }
    removeConnection(restaurantId, socket) {
        const sockets = this.connections.get(restaurantId);
        if (sockets) {
            sockets.delete(socket);
            if (sockets.size === 0) {
                this.connections.delete(restaurantId);
            }
        }
    }
    /**
     * Método genérico de transmissão para evitar repetição de código
     * e encapsular o envio seguro de mensagens.
     */
    broadcastToRoom(restaurantId, event, data) {
        const sockets = this.connections.get(restaurantId);
        if (!sockets || sockets.size === 0)
            return;
        const payload = JSON.stringify({ event, data });
        for (const socket of sockets) {
            if (socket.readyState === WebSocket.OPEN) {
                try {
                    socket.send(payload);
                }
                catch (err) {
                    // Se o envio falhar por quebra abrupta de rede, remove o socket imediatamente
                    this.removeConnection(restaurantId, socket);
                }
            }
            else if (socket.readyState === WebSocket.CLOSING ||
                socket.readyState === WebSocket.CLOSED) {
                this.removeConnection(restaurantId, socket);
            }
        }
    }
    notifyNewOrder(restaurantId, orderData) {
        this.broadcastToRoom(restaurantId, 'NEW_ORDER', orderData);
    }
    notifyStatusUpdate(restaurantId, orderData) {
        this.broadcastToRoom(restaurantId, 'ORDER_STATUS_UPDATED', orderData);
    }
    closeAll() {
        for (const sockets of this.connections.values()) {
            for (const socket of sockets) {
                try {
                    socket.close();
                }
                catch {
                    // O processo está a terminar. Um socket já fechado não impede os outros.
                }
            }
        }
        this.connections.clear();
    }
}
export const socketManager = new OrderSocketManager();
