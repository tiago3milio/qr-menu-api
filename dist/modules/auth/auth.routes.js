import { AuthController } from "./auth.controller.js";
import { authorize } from "../../middlewares/checkRole.js";
import { inviteUserSchema, loginSchema, memberParamsSchema, registerUserSchema, updateMemberSchema, } from "./auth.schema.js";
const controller = new AuthController();
const authLimit = {
    rateLimit: {
        max: 10,
        timeWindow: "1 minute",
    },
};
export async function authRoutes(fastify) {
    fastify.post("/auth/register", {
        config: authLimit,
        schema: {
            tags: ["Auth"],
            summary: "Registar dono do restaurante",
            description: "Rota pública. Cria apenas OWNER, sem restaurante. Enviar role SUPER_ADMIN, ADMIN ou STAFF devolve 400. O restaurante cria-se depois, em POST /api/restaurants.",
            body: registerUserSchema,
        },
    }, controller.register.bind(controller));
    fastify.post("/auth/login", {
        config: authLimit,
        schema: {
            tags: ["Auth"],
            summary: "Iniciar sessão",
            description: "Rota pública. Devolve o utilizador e um JWT com role, restaurantId e sub. Expira em 7 dias.",
            body: loginSchema,
        },
    }, controller.login.bind(controller));
    fastify.post("/auth/invite", {
        onRequest: authorize(["OWNER"]),
        schema: {
            tags: ["Auth"],
            summary: "Convidar ADMIN ou STAFF",
            description: "Requer JWT de OWNER. O funcionário fica no restaurante do token. Se o body trouxer outro restaurantId, a resposta é 403. SUPER_ADMIN, OWNER e KITCHEN não se criam por aqui.",
            security: [{ bearerAuth: [] }],
            body: inviteUserSchema,
        },
    }, controller.invite.bind(controller));
    fastify.get("/auth/team", {
        onRequest: authorize(["OWNER"]),
        schema: {
            tags: ["Auth"],
            summary: "Listar a equipa do restaurante",
            description: "Requer JWT de OWNER. Devolve os utilizadores do restaurante do token, sem a password.",
            security: [{ bearerAuth: [] }],
        },
    }, controller.listTeam.bind(controller));
    fastify.patch("/auth/members/:userId", {
        onRequest: authorize(["OWNER"]),
        schema: {
            tags: ["Auth"],
            summary: "Ativar ou desativar um membro",
            description: "Requer JWT de OWNER. STAFF e ADMIN do mesmo restaurante podem ser desativados. O dono não desativa a própria conta nem outro OWNER. Uma conta inativa deixa de conseguir entrar.",
            security: [{ bearerAuth: [] }],
            params: memberParamsSchema,
            body: updateMemberSchema,
        },
    }, controller.updateMember.bind(controller));
    fastify.get("/auth/me", {
        onRequest: [fastify.authenticate],
        schema: {
            tags: ["Auth"],
            summary: "Ler a sessão atual",
            description: "Requer JWT. Devolve sub, role e restaurantId do token.",
            security: [{ bearerAuth: [] }],
        },
    }, async (request) => {
        return request.user;
    });
}
