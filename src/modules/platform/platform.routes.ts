import { FastifyInstance } from "fastify";
import { authorize } from "../../middlewares/checkRole.js";
import { restaurantParamsSchema } from "../restaurants/restaurant.schema.js";
import {
  auditQuerySchema,
  impersonateSchema,
  impersonationEndSchema,
  settingsSchema,
  tenantAccessSchema,
  userActiveSchema,
  userListQuerySchema,
  userParamsSchema,
} from "./platform.schema.js";
import {
  beginImpersonation,
  connectionSnapshot,
  endImpersonation,
  listAudit,
  listUsers,
  platformSnapshot,
  readSettings,
  setUserActive,
  updateSettings,
  updateTenantAccess,
} from "./platform.service.js";

export async function platformRoutes(fastify: FastifyInstance) {
  const guard = authorize(["SUPER_ADMIN"]);

  fastify.get(
    "/platform/tenants",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Listar tenants e métricas da plataforma",
        description:
          "Requer JWT de SUPER_ADMIN. Devolve restaurantes, plano, limites, MRR das subscrições ativas, pedidos totais e o volume (GMV). Não edita menu, stock nem pedidos.",
        security: [{ bearerAuth: [] }],
      },
    },
    async () => platformSnapshot(),
  );

  fastify.get(
    "/platform/users",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Listar utilizadores da plataforma",
        description:
          "Requer JWT de SUPER_ADMIN. Pesquisa por nome ou email e filtra por papel ou restaurante. Não devolve passwords.",
        security: [{ bearerAuth: [] }],
        querystring: userListQuerySchema,
      },
    },
    async (request) => {
      const query = userListQuerySchema.parse(request.query);
      return { users: await listUsers(query) };
    },
  );

  fastify.patch(
    "/platform/users/:userId",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Suspender ou reativar uma conta",
        description:
          "Requer JWT de SUPER_ADMIN. Uma conta inativa deixa de conseguir entrar. Não suspende a própria sessão nem outra conta SUPER_ADMIN. A ação fica no audit log.",
        security: [{ bearerAuth: [] }],
        params: userParamsSchema,
        body: userActiveSchema,
      },
    },
    async (request) => {
      const { userId } = userParamsSchema.parse(request.params);
      const { active } = userActiveSchema.parse(request.body);
      return setUserActive(request.user.sub, userId, active);
    },
  );

  fastify.patch(
    "/platform/restaurants/:restaurantId/access",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Definir plano, estado e limites do tenant",
        description:
          "Requer JWT de SUPER_ADMIN. Altera o estado da subscrição do plano mensal, o máximo de mesas ativas e as flags de carrinho partilhado e categorias com horário. Com planLocked, o webhook Stripe não volta a escrever o plano nem o estado. A ação fica no audit log.",
        security: [{ bearerAuth: [] }],
        params: restaurantParamsSchema,
        body: tenantAccessSchema,
      },
    },
    async (request) => {
      const { restaurantId } = restaurantParamsSchema.parse(request.params);
      const body = tenantAccessSchema.parse(request.body);
      return updateTenantAccess(request.user.sub, restaurantId, body);
    },
  );

  fastify.get(
    "/platform/connections",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Ligações WebSocket ativas por restaurante",
        description:
          "Requer JWT de SUPER_ADMIN. Conta os sockets desta instância: cozinha, clientes do menu público e mesas com carrinho. Não é um agregado entre vários processos.",
        security: [{ bearerAuth: [] }],
      },
    },
    async () => connectionSnapshot(),
  );

  fastify.get(
    "/platform/audit",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Ler o audit log",
        description:
          "Requer JWT de SUPER_ADMIN. Devolve as ações sensíveis mais recentes: impersonação, suspensão, arquivo, eliminação, override de plano e definições.",
        security: [{ bearerAuth: [] }],
        querystring: auditQuerySchema,
      },
    },
    async (request) => {
      const { limit } = auditQuerySchema.parse(request.query);
      return { entries: await listAudit(limit ?? 40) };
    },
  );

  fastify.get(
    "/platform/settings",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Ler as definições globais",
        description:
          "Requer JWT de SUPER_ADMIN. O fuso horário predefinido é Europe/Lisbon e passa a ser o fuso dos restaurantes criados a partir daqui.",
        security: [{ bearerAuth: [] }],
      },
    },
    async () => readSettings(),
  );

  fastify.patch(
    "/platform/settings",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Atualizar as definições globais",
        description:
          "Requer JWT de SUPER_ADMIN. Grava fuso horário, moeda e línguas suportadas. A ação fica no audit log.",
        security: [{ bearerAuth: [] }],
        body: settingsSchema,
      },
    },
    async (request) => {
      const body = settingsSchema.parse(request.body);
      return updateSettings(request.user.sub, body);
    },
  );

  fastify.post(
    "/platform/impersonate",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Entrar como um utilizador de restaurante",
        description:
          "Requer JWT de SUPER_ADMIN. Emite um JWT de 15 minutos com o papel e o restaurante do alvo e a claim impersonatedBy. Não entra noutra conta SUPER_ADMIN nem numa conta inativa. A sessão fica no audit log.",
        security: [{ bearerAuth: [] }],
        body: impersonateSchema,
      },
    },
    async (request, reply) => {
      const { userId } = impersonateSchema.parse(request.body);
      const { account, expiresIn } = await beginImpersonation(request.user.sub, userId);
      const token = await reply.jwtSign(
        {
          role: account.role,
          restaurantId: account.restaurantId,
          impersonatedBy: request.user.sub,
        },
        { sub: account.id, expiresIn: "15m" },
      );
      return reply.send({
        token,
        user: { ...account, impersonatedBy: request.user.sub },
        impersonation: { expiresIn },
      });
    },
  );

  fastify.post(
    "/platform/impersonation/end",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Registar o fim de uma impersonação",
        description:
          "Requer o JWT original de SUPER_ADMIN. Regista IMPERSONATION_ENDED. Quem chama esta rota é o frontend, com o cookie do super-admin, ao voltar da sessão de apoio.",
        security: [{ bearerAuth: [] }],
        body: impersonationEndSchema,
      },
    },
    async (request) => {
      const { targetUserId } = impersonationEndSchema.parse(request.body ?? {});
      await endImpersonation(request.user.sub, targetUserId);
      return { ok: true };
    },
  );
}
