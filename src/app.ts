import "dotenv/config";
import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import { ZodError } from "zod";
import { validatorCompiler } from "fastify-type-provider-zod";
import authPlugin from "./plugins/auth.js";
import docsPlugin from "./plugins/docs.js";
import { prisma } from "./lib/prisma.js";
import { publicAppUrl } from "./lib/public-url.js";
import { TenantAccessError } from "./lib/tenant.js";
import { restaurantRoutes } from "./modules/restaurants/restaurant.routes.js";
import { menuRoutes } from "./modules/menu/menu.routes.js";
import { orderRoutes } from "./modules/orders/orders.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { platformRoutes } from "./modules/platform/platform.routes.js";
import { billingRoutes } from "./modules/billing/billing.routes.js";
import { uploadRoutes } from "./modules/uploads/upload.routes.js";

function readableValidation(error: unknown): string | null {
  const zod = error instanceof ZodError ? error : error instanceof Error && error.cause instanceof ZodError ? error.cause : null;
  if (zod) return zod.issues[0]?.message ?? "Dados inválidos.";

  if (typeof error === "object" && error && "validation" in error && Array.isArray(error.validation)) {
    const issue = error.validation.find((entry) => entry && typeof entry === "object" && "message" in entry && typeof entry.message === "string");
    if (issue && typeof issue === "object" && "message" in issue && typeof issue.message === "string") return issue.message;
  }

  if (error instanceof Error && /^(body|querystring|params|headers)\//.test(error.message)) {
    return error.message.replace(/^(body|querystring|params|headers)\/\S+\s+/, "");
  }

  return null;
}

function isDevOriginAllowed(origin: string | undefined, configured: string[]): boolean {
  if (!origin || configured.includes(origin)) return true;
  if (process.env.NODE_ENV === "production") return false;
  try {
    const host = new URL(origin).hostname;
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)
    );
  } catch {
    return false;
  }
}

export async function buildApp(options?: { logger?: boolean }): Promise<FastifyInstance> {
  const corsOrigin = process.env.CORS_ORIGIN?.trim();
  if (!corsOrigin) {
    throw new Error("CORS_ORIGIN é obrigatório para arrancar a API.");
  }
  if (process.env.NODE_ENV === "production") {
    publicAppUrl();
  }

  const fastify = Fastify({
    logger:
      options?.logger === false
        ? false
        : {
            level: "info",
            redact: {
              paths: ["req.headers.authorization", "req.headers.cookie", "req.headers.sec-websocket-protocol"],
              censor: "[redacted]",
            },
          },
    trustProxy: true,
  });
  fastify.setValidatorCompiler(validatorCompiler);

  await fastify.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  });
  const configuredOrigins = corsOrigin.split(",").map((origin) => origin.trim()).filter(Boolean);
  await fastify.register(cors, {
    origin: (origin, callback) => {
      callback(null, isDevOriginAllowed(origin, configuredOrigins));
    },
    methods: ["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE"],
  });
  await fastify.register(rateLimit, { global: false });
  await fastify.register(multipart, {
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  });
  await fastify.register(websocket, {
    options: {
      handleProtocols: (protocols: Set<string>) => {
        for (const protocol of protocols) {
          if (protocol.startsWith("bearer.")) return protocol;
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
    const validation = readableValidation(error);
    if (validation) {
      return reply.status(400).send({ error: validation });
    }

    const businessErrors: Record<string, { statusCode: number; error: string }> = {
      CATEGORY_NOT_FOUND: { statusCode: 404, error: "Categoria não encontrada." },
      ORDER_NOT_FOUND: { statusCode: 404, error: "Pedido não encontrado." },
      SLUG_ALREADY_EXISTS: {
        statusCode: 409,
        error: "Já existe um restaurante com este slug.",
      },
      INVALID_STATUS_TRANSITION: {
        statusCode: 409,
        error:
          "Transição de estado inválida. A sequência é pending, preparing, ready e delivered.",
      },
      INVALID_TABLE: {
        statusCode: 400,
        error:
          "A mesa indicada não existe, está inativa ou não pertence a este restaurante.",
      },
      INVALID_MENU_ITEMS: {
        statusCode: 400,
        error: "Um ou mais itens do pedido são inválidos ou estão inativos.",
      },
      CATEGORY_CLOSED: {
        statusCode: 400,
        error: "Um prato já não está no menu deste horário.",
      },
      CART_EMPTY: {
        statusCode: 409,
        error: "O carrinho desta mesa está vazio.",
      },
      ITEM_UNAVAILABLE: {
        statusCode: 409,
        error: "Este prato está esgotado.",
      },
      SUGGESTION_INVALID: {
        statusCode: 400,
        error: "A sugestão tem de ser outro prato deste restaurante.",
      },
      RESET_CODE_INVALID: {
        statusCode: 400,
        error: "O código é inválido, expirou ou já foi usado.",
      },
      EMAIL_NOT_CONFIGURED: {
        statusCode: 503,
        error: "O envio de email não está configurado.",
      },
      UPLOAD_NOT_CONFIGURED: {
        statusCode: 503,
        error: "O envio de imagens não está configurado.",
      },
      UPLOAD_FAILED: {
        statusCode: 502,
        error: "Não foi possível guardar a imagem.",
      },
      UPLOAD_TYPE_INVALID: {
        statusCode: 400,
        error: "A imagem tem de ser JPEG, PNG, WebP ou GIF.",
      },
      EMAIL_DELIVERY_FAILED: {
        statusCode: 502,
        error: "Não foi possível enviar o email de reposição.",
      },
      BILLING_NOT_CONFIGURED: {
        statusCode: 503,
        error: "A faturação Stripe não está configurada.",
      },
      BILLING_NO_CUSTOMER: {
        statusCode: 409,
        error: "Este restaurante ainda não tem uma subscrição Stripe.",
      },
      RESTAURANT_ARCHIVED: {
        statusCode: 409,
        error: "Este restaurante está arquivado.",
      },
      RESTAURANT_NOT_FOUND: {
        statusCode: 404,
        error: "Restaurante não encontrado.",
      },
      ORDER_NOT_DELIVERED: {
        statusCode: 409,
        error: "A avaliação abre quando o pedido está entregue.",
      },
      REVIEW_EXISTS: {
        statusCode: 409,
        error: "Este pedido já foi avaliado.",
      },
      SUBSCRIPTION_INACTIVE: {
        statusCode: 403,
        error: "Este estabelecimento ainda não está aberto ao público.",
      },
      ACCOUNT_UNAVAILABLE: {
        statusCode: 409,
        error: "Este email já pertence a uma conta que não pode gerir este restaurante.",
      },
      TABLE_LIMIT: {
        statusCode: 409,
        error: "Este restaurante já atingiu o máximo de mesas ativas.",
      },
      SHARED_CART_DISABLED: {
        statusCode: 409,
        error: "O carrinho partilhado não está disponível neste restaurante.",
      },
      USER_NOT_FOUND: {
        statusCode: 404,
        error: "Utilizador não encontrado.",
      },
      USER_INACTIVE: {
        statusCode: 409,
        error: "Esta conta está inativa.",
      },
      USER_SELF: {
        statusCode: 409,
        error: "Não podes suspender a tua própria conta.",
      },
      USER_PROTECTED: {
        statusCode: 409,
        error: "A conta de super-admin não se suspende por aqui.",
      },
      USER_LAST_SUPER: {
        statusCode: 409,
        error: "Tem de ficar pelo menos um super-admin.",
      },
      EMAIL_ALREADY_EXISTS: {
        statusCode: 409,
        error: "Este email já está registado.",
      },
      IMPERSONATION_FORBIDDEN: {
        statusCode: 403,
        error: "Não é possível entrar nesta conta.",
      },
    };

    if (error instanceof Error && error.message === "EMAIL_DELIVERY_FAILED") {
      const cause = typeof error.cause === "string" ? error.cause : "";
      return reply.status(502).send({
        error: cause || "Não foi possível enviar o email.",
      });
    }

    if (error instanceof Error && error.message === "BILLING_PROVIDER_ERROR") {
      const cause = typeof error.cause === "string" ? error.cause : "";
      return reply.status(502).send({
        error: cause || "O Stripe recusou o pedido de faturação.",
      });
    }

    if (error instanceof Error && error.message in businessErrors) {
      const business = businessErrors[error.message];
      if (error.message === "UPLOAD_FAILED") {
        request.log.error({ cause: error.cause }, "upload failed");
      }
      return reply.status(business.statusCode).send({ error: business.error });
    }

    if (error instanceof TenantAccessError) {
      const message =
        error.code === "NO_RESTAURANT"
          ? "A sua conta ainda não está associada a um restaurante."
          : "Acesso negado aos dados deste restaurante.";
      return reply.status(403).send({ error: message });
    }

    const statusCode =
      typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      typeof error.statusCode === "number"
        ? error.statusCode
        : 500;

    if (statusCode === 413) {
      return reply.status(413).send({ error: "A imagem pode ter no máximo 5 MB." });
    }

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

  fastify.get(
    "/health",
    {
      schema: {
        tags: ["Health"],
        summary: "Verifica se a API está no ar",
        description: "Rota pública. Confirma a ligação à base antes de responder.",
      },
    },
    async (_request, reply) => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        return { status: "ok", timestamp: new Date().toISOString() };
      } catch (error) {
        reply.log.error(error);
        return reply.status(503).send({ status: "unavailable" });
      }
    },
  );

  await fastify.register(restaurantRoutes, { prefix: "/api" });
  await fastify.register(menuRoutes, { prefix: "/api" });
  await fastify.register(orderRoutes, { prefix: "/api" });
  await fastify.register(authRoutes, { prefix: "/api" });
  await fastify.register(platformRoutes, { prefix: "/api" });
  await fastify.register(billingRoutes, { prefix: "/api" });
  await fastify.register(uploadRoutes, { prefix: "/api" });

  return fastify;
}
