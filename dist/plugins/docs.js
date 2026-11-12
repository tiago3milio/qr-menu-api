import fp from "fastify-plugin";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { jsonSchemaTransform } from "fastify-type-provider-zod";
export default fp(async (fastify) => {
    await fastify.register(swagger, {
        openapi: {
            info: {
                title: "QR Menu API",
                description: "Cardápio digital multi-restaurante. Rotas de escrita de menu e mesas usam o restaurante do JWT. O registo público só cria OWNER.",
                version: "1.0.0",
            },
            tags: [
                { name: "Health", description: "Estado do serviço" },
                { name: "Auth", description: "Registo, sessão e convites" },
                { name: "Restaurants", description: "Estabelecimento e mesas" },
                { name: "Menu", description: "Categorias e itens" },
                { name: "Orders", description: "Pedidos da mesa e cozinha" },
            ],
            components: {
                securitySchemes: {
                    bearerAuth: {
                        type: "http",
                        scheme: "bearer",
                        bearerFormat: "JWT",
                    },
                },
            },
        },
        transform: jsonSchemaTransform,
        transformObject: (documentObject) => {
            if (!("openapiObject" in documentObject) || !documentObject.openapiObject) {
                return "swaggerObject" in documentObject ? documentObject.swaggerObject : {};
            }
            const spec = documentObject.openapiObject;
            spec.paths ??= {};
            spec.paths["/api/ws/kitchen/{restaurantId}"] = {
                get: {
                    tags: ["Orders"],
                    summary: "Canal em tempo real da cozinha",
                    description: "WebSocket. O plugin de WebSocket esconde a rota do gerador automático, por isso fica descrita aqui. Requer JWT de OWNER, ADMIN, STAFF ou KITCHEN no header Authorization ou no subprotocolo Sec-WebSocket-Protocol com o valor bearer.<token>. O restaurantId tem de ser o do token. Eventos enviados: CONNECTED, NEW_ORDER, ORDER_STATUS_UPDATED e ERROR.",
                    security: [{ bearerAuth: [] }],
                    parameters: [
                        {
                            name: "restaurantId",
                            in: "path",
                            required: true,
                            schema: { type: "string", format: "uuid" },
                        },
                        {
                            name: "Sec-WebSocket-Protocol",
                            in: "header",
                            required: false,
                            description: "Subprotocolo bearer.<jwt>. O servidor devolve o mesmo valor no handshake.",
                            schema: { type: "string" },
                        },
                    ],
                    responses: {
                        "101": {
                            description: "Ligação promovida a WebSocket.",
                        },
                        "401": {
                            description: "Token ausente ou inválido.",
                        },
                        "403": {
                            description: "Papel sem acesso ou restaurante diferente do token.",
                        },
                    },
                },
            };
            return spec;
        },
    });
    await fastify.register(swaggerUi, {
        routePrefix: "/docs",
    });
});
