import { FastifyInstance } from "fastify";
import { AuthController } from "./auth.controller.js";
import { authorize } from "../../middlewares/checkRole.js";
import { eraseAccount, exportAccount } from "../../lib/privacy.js";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  inviteUserSchema,
  loginSchema,
  memberParamsSchema,
  registerUserSchema,
  resetPasswordSchema,
  updateMemberSchema,
  updateProfileSchema,
  verifyResetCodeSchema,
} from "./auth.schema.js";

const controller = new AuthController();

const authLimit = {
  rateLimit: {
    max: 10,
    timeWindow: "1 minute",
  },
};

const registerLimit = {
  rateLimit: {
    max: 5,
    timeWindow: "1 minute",
  },
};

export async function authRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/auth/register",
    {
      config: registerLimit,
      schema: {
        tags: ["Auth"],
        summary: "Registar gestor do restaurante",
        description:
          "Rota pública. Cria um ADMIN, ainda sem restaurante. O estabelecimento cria-se depois, em POST /api/restaurants, e a conta fica presa a esse restaurantId.",
        body: registerUserSchema,
      },
    },
    controller.register.bind(controller),
  );

  fastify.post(
    "/auth/login",
    {
      config: authLimit,
      schema: {
        tags: ["Auth"],
        summary: "Iniciar sessão",
        description:
          "Rota pública. Devolve o utilizador e um JWT com role, restaurantId e sub. Expira em 7 dias.",
        body: loginSchema,
      },
    },
    controller.login.bind(controller),
  );

  fastify.post(
    "/auth/forgot-password",
    {
      config: authLimit,
      schema: {
        tags: ["Auth"],
        summary: "Pedir reposição da password",
        description:
          "Rota pública. Se a conta existir e estiver ativa, envia um email SMTP com um código OTP de 6 dígitos. O código expira em 10 minutos e só pode ser usado uma vez. A resposta é a mesma quando o email não existe, para não revelar contas. Requer SMTP_HOST, SMTP_USER, SMTP_PASS e SMTP_FROM. No Gmail, o remetente tem de ser a conta autenticada. Limitada a 10 pedidos por minuto por IP.",
        body: forgotPasswordSchema,
      },
    },
    controller.forgotPassword.bind(controller),
  );

  fastify.post(
    "/auth/verify-reset-code",
    {
      config: authLimit,
      schema: {
        tags: ["Auth"],
        summary: "Confirmar o código de reposição",
        description:
          "Rota pública. Compara o email e o código de 6 dígitos com o registo ainda válido. Não gasta o código. Código inválido, expirado ou já usado devolve 400.",
        body: verifyResetCodeSchema,
      },
    },
    controller.verifyResetCode.bind(controller),
  );

  fastify.post(
    "/auth/reset-password",
    {
      config: authLimit,
      schema: {
        tags: ["Auth"],
        summary: "Definir uma password nova",
        description:
          "Rota pública. Recebe o email, o código OTP de 6 dígitos e a password nova. Código inválido, expirado ou já usado devolve 400. A password antiga deixa de servir.",
        body: resetPasswordSchema,
      },
    },
    controller.resetPassword.bind(controller),
  );

  fastify.post(
    "/auth/invite",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Auth"],
        summary: "Convidar outro gestor",
        description:
          "Requer JWT de ADMIN com restaurante. A conta nova fica no mesmo restaurantId. O papel é ADMIN (gestor) ou KITCHEN (cozinha: KDS, estado do pedido e pratos esgotados). Sem papel, nasce gestor. A API gera a password e envia um código por email para a pessoa a definir em /login/repor. Outro restaurantId no body devolve 403.",
        security: [{ bearerAuth: [] }],
        body: inviteUserSchema,
      },
    },
    controller.invite.bind(controller),
  );

  fastify.get(
    "/auth/team",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Auth"],
        summary: "Listar a equipa do restaurante",
        description:
          "Requer JWT de ADMIN. Devolve os gestores do restaurante do token, sem a password.",
        security: [{ bearerAuth: [] }],
      },
    },
    controller.listTeam.bind(controller),
  );

  fastify.patch(
    "/auth/members/:userId",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Auth"],
        summary: "Ativar ou desativar um gestor",
        description:
          "Requer JWT de ADMIN. Desativa ou reativa outro gestor do mesmo restaurante. A própria conta não pode ser desativada. Uma conta inativa deixa de conseguir entrar.",
        security: [{ bearerAuth: [] }],
        params: memberParamsSchema,
        body: updateMemberSchema,
      },
    },
    controller.updateMember.bind(controller),
  );

  fastify.get(
    "/auth/me",
    {
      onRequest: authorize(["ADMIN", "KITCHEN", "SUPER_ADMIN"]),
      schema: {
        tags: ["Auth"],
        summary: "Ler a sessão atual",
        description: "Requer JWT. Confirma a conta na base e devolve sub, role e restaurantId.",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request) => ({
      sub: request.user.sub,
      role: request.user.role,
      restaurantId: request.user.restaurantId,
    }),
  );

  fastify.get(
    "/me",
    {
      onRequest: authorize(["ADMIN", "KITCHEN", "SUPER_ADMIN"]),
      schema: {
        tags: ["Auth"],
        summary: "Ler o perfil do utilizador autenticado",
        description: "Requer JWT. Devolve nome, email, papel e restaurantId da conta atual.",
        security: [{ bearerAuth: [] }],
      },
    },
    controller.getProfile.bind(controller),
  );

  fastify.patch(
    "/me",
    {
      onRequest: authorize(["ADMIN", "KITCHEN", "SUPER_ADMIN"]),
      schema: {
        tags: ["Auth"],
        summary: "Atualizar o perfil do utilizador autenticado",
        description: "Requer JWT. Atualiza o nome da conta autenticada.",
        security: [{ bearerAuth: [] }],
        body: updateProfileSchema,
      },
    },
    controller.updateProfile.bind(controller),
  );

  fastify.patch(
    "/me/password",
    {
      config: authLimit,
      onRequest: authorize(["ADMIN", "KITCHEN", "SUPER_ADMIN"]),
      schema: {
        tags: ["Auth"],
        summary: "Alterar a palavra-passe do utilizador autenticado",
        description: "Requer JWT. Valida a palavra-passe atual e guarda a nova palavra-passe.",
        security: [{ bearerAuth: [] }],
        body: changePasswordSchema,
      },
    },
    controller.changePassword.bind(controller),
  );

  fastify.get(
    "/account/export",
    {
      onRequest: authorize(["ADMIN", "KITCHEN", "SUPER_ADMIN"]),
      schema: {
        tags: ["Auth"],
        summary: "Exportar os dados da conta",
        description: "Requer JWT. Devolve os dados pessoais da conta autenticada, sem a password.",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request) => exportAccount(request.user.sub),
  );

  fastify.delete(
    "/account",
    {
      onRequest: authorize(["ADMIN", "KITCHEN", "SUPER_ADMIN"]),
      schema: {
        tags: ["Auth"],
        summary: "Apagar a conta",
        description:
          "Requer JWT de ADMIN. Desativa a conta, anonimiza nome e email e invalida a password. Não apaga pedidos do restaurante. A conta de super-admin não se apaga por aqui.",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request) => {
      await eraseAccount(request.user.sub);
      return { erased: true };
    },
  );
}
