import { FastifyInstance } from "fastify";
import { authorize } from "../../middlewares/checkRole.js";
import { restaurantParamsSchema } from "../restaurants/restaurant.schema.js";
import {
  auditQuerySchema,
  impersonateSchema,
  impersonationEndSchema,
  settingsSchema,
  tenantAccessSchema,
  createUserSchema,
  updateUserSchema,
  userListQuerySchema,
  userParamsSchema,
} from "./platform.schema.js";
import {
  beginImpersonation,
  connectionSnapshot,
  createUser,
  deleteUser,
  endImpersonation,
  listAudit,
  listUsers,
  platformSnapshot,
  readSettings,
  updateSettings,
  updateTenantAccess,
  updateUser,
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

  fastify.post(
    "/platform/users",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Criar uma conta",
        description:
          "Requer JWT de SUPER_ADMIN. Cria gestor, cozinha ou outro super-admin. A palavra-passe fica definida aqui. Um super-admin não fica ligado a um restaurante. A ação fica no audit log.",
        security: [{ bearerAuth: [] }],
        body: createUserSchema,
      },
    },
    async (request, reply) => {
      const body = createUserSchema.parse(request.body);
      const user = await createUser(request.user.sub, body);
      return reply.status(201).send(user);
    },
  );

  fastify.patch(
    "/platform/users/:userId",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Editar uma conta",
        description:
          "Requer JWT de SUPER_ADMIN. Altera nome, email, papel, restaurante, estado e palavra-passe. Não dá para despromover ou suspender a própria conta, nem o último super-admin. A ação fica no audit log.",
        security: [{ bearerAuth: [] }],
        params: userParamsSchema,
        body: updateUserSchema,
      },
    },
    async (request) => {
      const { userId } = userParamsSchema.parse(request.params);
      const body = updateUserSchema.parse(request.body);
      return updateUser(request.user.sub, userId, body);
    },
  );

  fastify.delete(
    "/platform/users/:userId",
    {
      onRequest: guard,
      schema: {
        tags: ["Platform"],
        summary: "Eliminar uma conta",
        description:
          "Requer JWT de SUPER_ADMIN. Apaga a conta e os códigos de reposição. O histórico de auditoria mantém-se, sem o autor. Não apaga a própria conta nem o último super-admin.",
        security: [{ bearerAuth: [] }],
        params: userParamsSchema,
      },
    },
    async (request, reply) => {
      const { userId } = userParamsSchema.parse(request.params);
      await deleteUser(request.user.sub, userId);
      return reply.status(204).send();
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
          "Requer JWT de SUPER_ADMIN. Grava fuso horário, moeda, línguas suportadas e o preço mensal do plano. A ação fica no audit log.",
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
      const { account, tokenVersion, expiresIn } = await beginImpersonation(request.user.sub, userId);
      const token = await reply.jwtSign(
        {
          role: account.role,
          restaurantId: account.restaurantId,
          tokenVersion,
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
