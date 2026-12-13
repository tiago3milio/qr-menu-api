import fp from "fastify-plugin";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

const errorBody = {
  type: "object" as const,
  required: ["error"],
  properties: {
    error: { type: "string" as const },
    details: {
      type: "array" as const,
      items: {
        type: "object" as const,
        properties: {
          path: { type: "string" as const },
          message: { type: "string" as const },
        },
      },
    },
  },
};

const orderStatus = {
  type: "string" as const,
  enum: ["PENDING", "PREPARING", "READY", "DELIVERED"],
};

const orderItem = {
  type: "object" as const,
  properties: {
    name: { type: "string" as const },
    unitPrice: { type: "string" as const, description: "Decimal serializado como string." },
    quantity: { type: "integer" as const },
    notes: { type: "string" as const },
  },
};

function jsonResponse(description: string, schema: object) {
  return {
    description,
    content: { "application/json": { schema } },
  };
}

const errorResponse = (description: string) =>
  jsonResponse(description, { $ref: "#/components/schemas/ErrorBody" });

type Operation = {
  summary?: string;
  description?: string;
  security?: unknown[];
  responses?: Record<string, unknown>;
};

const documentedResponse: Record<string, { status: string; description: string; schema: object }> = {
  "get /health": {
    status: "200",
    description: "A base respondeu.",
    schema: { $ref: "#/components/schemas/Health" },
  },
  "post /api/uploads": {
    status: "201",
    description: "Imagem guardada. O URL https fica no logótipo ou na foto do prato.",
    schema: {
      type: "object",
      required: ["url"],
      properties: { url: { type: "string" } },
    },
  },
  "post /api/auth/register": {
    status: "201",
    description: "ADMIN criado, ainda sem restaurante.",
    schema: { $ref: "#/components/schemas/User" },
  },
  "post /api/auth/login": {
    status: "200",
    description: "Sessão. O token expira em 7 dias.",
    schema: { $ref: "#/components/schemas/Session" },
  },
  "post /api/auth/invite": {
    status: "201",
    description: "Conta criada no restaurante do token, como gestor ou cozinha. A API gera a password e envia o código por email.",
    schema: { $ref: "#/components/schemas/User" },
  },
  "get /api/auth/team": {
    status: "200",
    description: "Equipa do restaurante, sem password.",
    schema: { type: "array", items: { $ref: "#/components/schemas/User" } },
  },
  "get /api/auth/me": {
    status: "200",
    description: "sub, role e restaurantId atualizados a partir da base.",
    schema: { $ref: "#/components/schemas/TokenUser" },
  },
  "post /api/auth/forgot-password": {
    status: "200",
    description: "Pedido aceite. O email só sai se a conta existir e estiver ativa.",
    schema: { $ref: "#/components/schemas/Message" },
  },
  "post /api/auth/verify-reset-code": {
    status: "200",
    description: "O código confere com um registo ainda válido. Continua por usar.",
    schema: { $ref: "#/components/schemas/Message" },
  },
  "post /api/auth/reset-password": {
    status: "200",
    description: "Password substituída. O código fica inutilizado.",
    schema: { $ref: "#/components/schemas/Message" },
  },
  "get /api/restaurants/me": {
    status: "200",
    description: "Identidade do restaurante. O frontend desenha o QR a partir do slug.",
    schema: { $ref: "#/components/schemas/Restaurant" },
  },
  "post /api/restaurants": {
    status: "201",
    description: "Restaurante criado. ADMIN recebe um JWT novo. SUPER_ADMIN cria o tenant com o gestor indicado.",
    schema: { $ref: "#/components/schemas/CreatedRestaurant" },
  },
  "get /api/public/restaurants/{slug}/menu": {
    status: "200",
    description: "Menu público. Esgotados visíveis. Inativos omitidos.",
    schema: { $ref: "#/components/schemas/PublicMenu" },
  },
  "get /api/public/tables/{qrToken}": {
    status: "200",
    description: "Mesa ativa resolvida pelo UUID opaco.",
    schema: { $ref: "#/components/schemas/ResolvedTable" },
  },
  "post /api/public/orders": {
    status: "201",
    description: "Pedido PENDING. Guarde publicToken para ler o estado.",
    schema: { $ref: "#/components/schemas/CreatedOrder" },
  },
  "get /api/public/orders/{publicToken}": {
    status: "200",
    description: "Apenas o pedido deste token.",
    schema: { $ref: "#/components/schemas/PublicOrder" },
  },
};

export default fp(async (fastify) => {
  await fastify.register(swagger, {
    openapi: {
      info: {
        title: "QR Menu API",
        description:
          "Cardápio digital multi-restaurante. Escritas do estabelecimento usam o restaurante do JWT. O registo público cria um ADMIN. No botão Authorize use o JWT sem a palavra Bearer. A cozinha liga o WebSocket com o subprotocolo bearer.<token>, não com query string. A imagem do QR é desenhada no frontend a partir do slug ou do qrToken da mesa.",
        version: "1.0.0",
      },
      servers: [
        {
          url: (process.env.PUBLIC_API_URL?.trim() || "http://localhost:3333").replace(/\/$/, ""),
          description: process.env.PUBLIC_API_URL?.trim() ? "Servidor configurado" : "Ambiente local",
        },
      ],
      tags: [
        { name: "Health", description: "Estado do serviço" },
        { name: "Auth", description: "Registo, sessão, convites e reposição de password" },
        { name: "Restaurants", description: "Estabelecimento, mesas e QR opaco" },
        { name: "Menu", description: "Categorias e itens" },
        { name: "Orders", description: "Pedidos da mesa e cozinha" },
        { name: "Billing", description: "Planos e subscrição mensal Stripe" },
        { name: "Platform", description: "Super-admin: tenants, contas, métricas, impersonação e auditoria" },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT",
          },
        },
        schemas: {
          ErrorBody: errorBody,
          Health: {
            type: "object",
            required: ["status", "timestamp"],
            properties: {
              status: { type: "string", enum: ["ok"] },
              timestamp: { type: "string", format: "date-time" },
            },
          },
          User: {
            type: "object",
            properties: {
              id: { type: "string", format: "uuid" },
              name: { type: "string" },
              email: { type: "string", format: "email" },
              role: { type: "string", enum: ["SUPER_ADMIN", "ADMIN", "KITCHEN"] },
              restaurantId: { type: "string", format: "uuid" },
              active: { type: "boolean" },
            },
          },
          TokenUser: {
            type: "object",
            properties: {
              sub: { type: "string", format: "uuid" },
              role: { type: "string" },
              restaurantId: { type: "string", format: "uuid" },
            },
          },
          Session: {
            type: "object",
            required: ["token", "user"],
            properties: {
              token: { type: "string" },
              user: { $ref: "#/components/schemas/User" },
            },
          },
          Message: {
            type: "object",
            required: ["message"],
            properties: {
              message: { type: "string" },
            },
          },
          Restaurant: {
            type: "object",
            properties: {
              id: { type: "string", format: "uuid" },
              name: { type: "string" },
              slug: { type: "string", description: "O QR do estabelecimento aponta para /m/{slug}." },
              logoUrl: { type: "string" },
              primaryColor: { type: "string" },
              accentColor: { type: "string" },
              openingHours: { type: "string" },
              suspended: { type: "boolean" },
            },
          },
          CreatedRestaurant: {
            type: "object",
            properties: {
              restaurant: { $ref: "#/components/schemas/Restaurant" },
              token: { type: "string", description: "Presente quando quem cria é ADMIN." },
            },
          },
          PublicMenu: {
            type: "object",
            properties: {
              restaurant: { $ref: "#/components/schemas/Restaurant" },
              categories: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    id: { type: "string", format: "uuid" },
                    name: { type: "string" },
                    soldOut: { type: "boolean" },
                    items: { type: "array", items: { type: "object" } },
                  },
                },
              },
            },
          },
          ResolvedTable: {
            type: "object",
            properties: {
              id: { type: "string", format: "uuid" },
              number: { type: "integer" },
              restaurant: { $ref: "#/components/schemas/Restaurant" },
            },
          },
          PublicOrder: {
            type: "object",
            properties: {
              id: { type: "string", format: "uuid" },
              publicToken: { type: "string", format: "uuid" },
              status: orderStatus,
              notes: { type: "string" },
              totalAmount: { type: "string" },
              createdAt: { type: "string", format: "date-time" },
              updatedAt: { type: "string", format: "date-time" },
              table: {
                type: "object",
                properties: { number: { type: "integer" } },
              },
              items: { type: "array", items: orderItem },
            },
          },
          CreatedOrder: {
            allOf: [
              { $ref: "#/components/schemas/PublicOrder" },
              {
                type: "object",
                description: "Inclui publicToken para o cliente acompanhar o pedido sem listar a mesa.",
              },
            ],
          },
          SocketEnvelope: {
            type: "object",
            required: ["event", "data"],
            properties: {
              event: {
                type: "string",
                enum: ["CONNECTED", "NEW_ORDER", "ORDER_STATUS_UPDATED", "MENU_UPDATED", "ERROR"],
              },
              data: { type: "object" },
            },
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
          description:
            "WebSocket. O plugin esconde a rota do gerador, por isso fica descrita aqui. JWT de ADMIN ou KITCHEN no header Authorization ou no subprotocolo Sec-WebSocket-Protocol: bearer.<token>. O servidor ecoa esse subprotocolo. O restaurantId tem de ser o da base. Cada mensagem é { event, data }.",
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
              description: "bearer.<jwt>. Obrigatório no browser, que não envia Authorization no upgrade.",
              schema: { type: "string" },
            },
          ],
          responses: {
            "101": jsonResponse(
              "Ligação promovida. Mensagens seguintes usam SocketEnvelope.",
              { $ref: "#/components/schemas/SocketEnvelope" },
            ),
            "401": errorResponse("Token ausente, inválido ou sessão revogada."),
            "403": errorResponse("Papel sem acesso ou restaurante diferente do token."),
          },
        },
      };

      const methods = ["get", "post", "patch", "put", "delete"] as const;
      for (const [path, item] of Object.entries(spec.paths)) {
        if (!item) continue;
        for (const method of methods) {
          const operation = (item as Record<string, Operation | undefined>)[method];
          if (!operation || path === "/api/ws/kitchen/{restaurantId}") continue;
          operation.responses ??= {};

          const documented = documentedResponse[`${method} ${path}`];
          const forceDocumented =
            path === "/api/auth/forgot-password" ||
            path === "/api/auth/verify-reset-code" ||
            path === "/api/auth/reset-password";
          if (documented && (!operation.responses[documented.status] || forceDocumented)) {
            operation.responses[documented.status] = jsonResponse(
              documented.description,
              documented.schema,
            );
          }
          if (documented?.status === "201") {
            delete operation.responses["200"];
          }
          if (path === "/health") {
            operation.responses["503"] ??= jsonResponse("A base não respondeu.", {
              type: "object",
              properties: { status: { type: "string", enum: ["unavailable"] } },
            });
          }

          const success = ["200", "201", "204"].find((code) => operation.responses?.[code]);
          if (!success && path !== "/api/ws/kitchen/{restaurantId}") {
            operation.responses[method === "post" ? "201" : "200"] = {
              description: operation.summary ?? "Sucesso.",
            };
          }

          if (method !== "get" || path.includes("{")) {
            operation.responses["400"] ??= errorResponse("Dados inválidos. details lista os campos Zod.");
          }
          if (operation.security?.length) {
            operation.responses["401"] ??= errorResponse(
              "Token ausente, expirado ou sessão revogada.",
            );
            operation.responses["403"] ??= errorResponse(
              "Papel sem permissão ou restaurante diferente do JWT.",
            );
          }
          if (path.startsWith("/api/public") || path.includes("{")) {
            operation.responses["404"] ??= errorResponse("Recurso inexistente ou restaurante suspenso.");
          }
          if (path.startsWith("/api/public")) {
            operation.responses["403"] ??= errorResponse("Este estabelecimento ainda não está aberto ao público.");
          }
          if (path.includes("/status") || path.endsWith("/restaurants")) {
            operation.responses["409"] ??= errorResponse(
              "Conflito: slug repetido ou transição de estado inválida.",
            );
          }
          if (path === "/api/auth/register" || path === "/api/auth/login" || path === "/api/auth/forgot-password" || path === "/api/auth/verify-reset-code" || path === "/api/auth/reset-password" || path === "/api/public/orders") {
            operation.responses["429"] ??= errorResponse("Demasiados pedidos deste IP.");
          }
          if (path === "/api/auth/forgot-password") {
            operation.responses["502"] ??= errorResponse("O servidor SMTP não aceitou o email.");
            operation.responses["503"] ??= errorResponse("SMTP_HOST, SMTP_USER, SMTP_PASS ou SMTP_FROM em falta.");
          }
          if (path === "/api/auth/verify-reset-code" || path === "/api/auth/reset-password") {
            operation.responses["400"] = errorResponse("Dados inválidos ou código expirado, inválido ou já usado.");
          }
          if (path.startsWith("/api/billing") && path !== "/api/billing/webhook" && method === "post") {
            operation.responses["503"] ??= errorResponse("STRIPE_SECRET_KEY em falta.");
          }
          if (path === "/api/billing/webhook") {
            operation.responses["400"] = errorResponse("Assinatura do webhook inválida.");
          }
          operation.responses["500"] ??= errorResponse("Erro interno.");
        }
      }

      return spec;
    },
  });

  await fastify.register(swaggerUi, {
    routePrefix: "/docs",
  });
});
