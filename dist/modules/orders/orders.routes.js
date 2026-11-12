import { OrdersController } from "./orders.controller.js";
import { socketManager } from "../../lib/websocket.js";
import { authorize } from "../../middlewares/checkRole.js";
import { createOrderSchema, publicOrderParamsSchema, listOrdersParamsSchema, listOrdersQuerySchema, updateOrderStatusParamsSchema, updateOrderStatusSchema, } from "./orders.schema.js";
const controller = new OrdersController();
export async function orderRoutes(fastify) {
    // --- Rota Pública (Mesa do Cliente) ---
    fastify.post("/public/orders", {
        config: {
            rateLimit: {
                max: 30,
                timeWindow: "1 minute",
            },
        },
        schema: {
            tags: ["Orders"],
            summary: "Criar pedido na mesa",
            description: "Rota pública. O cliente envia o slug do restaurante, o número da mesa e os itens. A mesa tem de estar ativa e o restaurante não pode estar suspenso. Itens esgotados são recusados. O pedido nasce PENDING e a cozinha recebe o evento. Limitada a 30 pedidos por minuto por IP.",
            body: createOrderSchema,
        },
    }, controller.createOrder.bind(controller));
    fastify.get("/public/orders/:publicToken", {
        schema: {
            tags: ["Orders"],
            summary: "Ler um pedido pelo token público",
            description: "Rota pública, sem JWT. O token nasce com o pedido e só mostra esse pedido. Token inválido ou restaurante suspenso devolve 404.",
            params: publicOrderParamsSchema,
        },
    }, controller.getPublicOrder.bind(controller));
    // --- Rotas Privadas (Gestão / Cozinha) ---
    fastify.get("/restaurants/:restaurantId/orders", {
        onRequest: authorize(["OWNER", "ADMIN", "STAFF", "KITCHEN"]),
        schema: {
            tags: ["Orders"],
            summary: "Listar pedidos do restaurante",
            description: "Requer JWT de OWNER, ADMIN, STAFF ou KITCHEN. O restaurantId do caminho tem de ser o do token. SUPER_ADMIN não opera pedidos do dia a dia.",
            security: [{ bearerAuth: [] }],
            params: listOrdersParamsSchema,
            querystring: listOrdersQuerySchema,
        },
    }, controller.listOrders.bind(controller));
    fastify.get("/orders/:orderId", {
        onRequest: authorize(["OWNER", "ADMIN", "STAFF", "KITCHEN"]),
        schema: {
            tags: ["Orders"],
            summary: "Ler um pedido",
            description: "Requer JWT de OWNER, ADMIN, STAFF ou KITCHEN. O pedido tem de pertencer ao restaurante do token.",
            security: [{ bearerAuth: [] }],
            params: updateOrderStatusParamsSchema,
        },
    }, controller.getOrder.bind(controller));
    fastify.patch("/orders/:orderId/status", {
        onRequest: authorize(["OWNER", "ADMIN", "STAFF", "KITCHEN"]),
        schema: {
            tags: ["Orders"],
            summary: "Alterar o estado do pedido",
            description: "Requer JWT de OWNER, ADMIN, STAFF ou KITCHEN. O pedido tem de pertencer ao restaurante do token. Só avança um passo: pending, preparing, ready, delivered. Saltar estado devolve 409.",
            security: [{ bearerAuth: [] }],
            params: updateOrderStatusParamsSchema,
            body: updateOrderStatusSchema,
        },
    }, controller.updateStatus.bind(controller));
    // --- WebSocket Protegido por Autenticação ---
    fastify.get("/ws/kitchen/:restaurantId", {
        websocket: true,
        onRequest: authorize(["OWNER", "ADMIN", "STAFF", "KITCHEN"]),
        schema: {
            tags: ["Orders"],
            summary: "Canal em tempo real da cozinha",
            description: "WebSocket. Requer JWT de OWNER, ADMIN, STAFF ou KITCHEN no header Authorization ou no subprotocolo Sec-WebSocket-Protocol com o valor bearer.<token>. O servidor devolve esse mesmo subprotocolo no handshake. O restaurantId tem de ser o do token. Eventos: CONNECTED, NEW_ORDER, ORDER_STATUS_UPDATED, ERROR.",
            security: [{ bearerAuth: [] }],
            params: listOrdersParamsSchema,
        },
    }, (connection, request) => {
        const socket = connection?.socket ?? connection;
        const { restaurantId } = request.params;
        const user = request.user;
        // Trava Multi-Tenant: Garante que o utilizador só se conecta à sala do SEU próprio restaurante
        if (user.restaurantId !== restaurantId) {
            socket.send(JSON.stringify({
                event: "ERROR",
                message: "Acesso negado ao canal em tempo real deste restaurante.",
            }));
            socket.close();
            return;
        }
        if (!socket || typeof socket.on !== "function") {
            request.log.error("WebSocket connection inválida ou não inicializada.");
            return;
        }
        // Registar conexão na sala do restaurante
        socketManager.addConnection(restaurantId, socket);
        // Mensagem de confirmação de conexão
        socket.send(JSON.stringify({
            event: "CONNECTED",
            message: `Conectado com sucesso ao canal do restaurante ${restaurantId}`,
        }));
    });
}
