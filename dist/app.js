import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import { ZodError } from "zod";
import { validatorCompiler } from "fastify-type-provider-zod";
import authPlugin from "./plugins/auth.js";
import docsPlugin from "./plugins/docs.js";
import { prisma } from "./lib/prisma.js";
import { TenantAccessError } from "./lib/tenant.js";
import { restaurantRoutes } from "./modules/restaurants/restaurant.routes.js";
import { menuRoutes } from "./modules/menu/menu.routes.js";
import { orderRoutes } from "./modules/orders/orders.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
export async function buildApp(options) {
    const corsOrigin = process.env.CORS_ORIGIN?.trim();
    if (!corsOrigin) {
        throw new Error("CORS_ORIGIN é obrigatório para arrancar a API.");
    }
    const fastify = Fastify({
        logger: options?.logger ?? true,
        trustProxy: true,
    });
    fastify.setValidatorCompiler(validatorCompiler);
    await fastify.register(cors, {
        origin: corsOrigin.split(",").map((origin) => origin.trim()).filter(Boolean),
        methods: ["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE"],
    });
    await fastify.register(rateLimit, { global: false });
    await fastify.register(websocket, {
        options: {
            handleProtocols: (protocols) => {
                for (const protocol of protocols) {
                    if (protocol.startsWith("bearer."))
                        return protocol;
                }
                return false;
            },
        },
    });
    await fastify.register(authPlugin);
    if (process.env.NODE_ENV !== "production") {
        await fastify.register(docsPlugin);
    }
    fastify.setErrorHandler((error, request, reply) => {
        if (error instanceof ZodError) {
            return reply.status(400).send({
                error: "Dados inválidos.",
                details: error.issues.map((issue) => ({
                    path: issue.path.map(String).join("."),
                    message: issue.message,
                })),
            });
        }
        const businessErrors = {
            CATEGORY_NOT_FOUND: { statusCode: 404, error: "Categoria não encontrada." },
            ORDER_NOT_FOUND: { statusCode: 404, error: "Pedido não encontrado." },
            SLUG_ALREADY_EXISTS: {
                statusCode: 409,
                error: "Já existe um restaurante com este slug.",
            },
            INVALID_STATUS_TRANSITION: {
                statusCode: 409,
                error: "Transição de estado inválida. A sequência é pending, preparing, ready e delivered.",
            },
            INVALID_TABLE: {
                statusCode: 400,
                error: "A mesa indicada não existe, está inativa ou não pertence a este restaurante.",
            },
            INVALID_MENU_ITEMS: {
                statusCode: 400,
                error: "Um ou mais itens do pedido são inválidos ou estão inativos.",
            },
        };
        if (error instanceof Error && error.message in businessErrors) {
            const business = businessErrors[error.message];
            return reply.status(business.statusCode).send({ error: business.error });
        }
        if (error instanceof TenantAccessError) {
            const message = error.code === "NO_RESTAURANT"
                ? "A sua conta ainda não está associada a um restaurante."
                : "Acesso negado aos dados deste restaurante.";
            return reply.status(403).send({ error: message });
        }
        const statusCode = typeof error === "object" &&
            error !== null &&
            "statusCode" in error &&
            typeof error.statusCode === "number"
            ? error.statusCode
            : 500;
        if (statusCode === 429) {
            return reply.status(429).send({
                error: "Demasiados pedidos. Tente novamente mais tarde.",
            });
        }
        if (statusCode >= 500) {
            request.log.error(error);
            return reply.status(500).send({ error: "Erro interno do servidor." });
        }
        const message = error instanceof Error ? error.message : "Pedido rejeitado.";
        return reply.status(statusCode).send({ error: message });
    });
    fastify.get("/health", {
        schema: {
            tags: ["Health"],
            summary: "Verifica se a API está no ar",
            description: "Rota pública. Confirma a ligação à base antes de responder.",
        },
    }, async (_request, reply) => {
        try {
            await prisma.$queryRaw `SELECT 1`;
            return { status: "ok", timestamp: new Date().toISOString() };
        }
        catch (error) {
            reply.log.error(error);
            return reply.status(503).send({ status: "unavailable" });
        }
    });
    await fastify.register(restaurantRoutes, { prefix: "/api" });
    await fastify.register(menuRoutes, { prefix: "/api" });
    await fastify.register(orderRoutes, { prefix: "/api" });
    await fastify.register(authRoutes, { prefix: "/api" });
    return fastify;
}
