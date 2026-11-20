import { FastifyInstance } from "fastify";
import { authorize } from "../../middlewares/checkRole.js";
import { applyCheckoutSession, billingSnapshot, refreshBilling, startCheckout, startPortal, syncSubscription } from "./billing.service.js";
import { publicPlans } from "./plans.js";
import { stripeClient } from "./stripe.js";
import { platformSettings } from "../../lib/platform-settings.js";

export async function billingRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/billing/plans",
    {
      schema: {
        tags: ["Billing"],
        summary: "Listar planos mensais",
        description: "Rota pública. Devolve o plano mensal único e o preço em euros.",
      },
    },
    async () => ({ plans: publicPlans((await platformSettings()).monthlyPriceCents) }),
  );

  fastify.get(
    "/billing/me",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Billing"],
        summary: "Ver o plano do restaurante",
        description: "Requer JWT de ADMIN, limitado ao restaurante do token. Devolve o plano mensal, o estado da subscrição Stripe e o preço.",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request) => billingSnapshot(request.user),
  );

  fastify.post(
    "/billing/checkout",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Billing"],
        summary: "Iniciar a subscrição mensal",
        description:
          "Requer JWT de ADMIN, limitado ao restaurante do token. Cria uma sessão Stripe Checkout do plano mensal, com o preço definido no painel, e devolve o URL. Requer STRIPE_SECRET_KEY. Não recebe escolha de plano.",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request) => startCheckout(request.user),
  );

  fastify.post(
    "/billing/portal",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Billing"],
        summary: "Abrir o portal de faturação",
        description: "Requer JWT de ADMIN com cliente Stripe. Devolve o URL do portal para gerir ou cancelar a subscrição.",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request) => startPortal(request.user),
  );

  fastify.post(
    "/billing/sync",
    {
      onRequest: authorize(["ADMIN"]),
      schema: {
        tags: ["Billing"],
        summary: "Confirmar a subscrição no Stripe",
        description:
          "Requer JWT de ADMIN. Lê a subscrição do cliente Stripe e grava o estado no restaurante. Usado quando o Checkout regressa, sem depender do webhook.",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request) => refreshBilling(request.user),
  );

  await fastify.register(async (scope) => {
    scope.removeContentTypeParser("application/json");
    scope.addContentTypeParser("application/json", { parseAs: "buffer" }, (_request, body, done) => {
      done(null, body);
    });

    scope.post(
      "/billing/webhook",
      {
        schema: {
          tags: ["Billing"],
          summary: "Webhook do Stripe",
          description:
            "Rota pública chamada pelo Stripe. Confirma a assinatura com STRIPE_WEBHOOK_SECRET e atualiza plano e estado da subscrição. Não leva JWT.",
        },
      },
      async (request, reply) => {
        const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
        const signature = request.headers["stripe-signature"];
        if (!secret || typeof signature !== "string" || !Buffer.isBuffer(request.body)) {
          return reply.status(400).send({ error: "Webhook do Stripe inválido." });
        }

        try {
          const stripe = stripeClient();
          const event = stripe.webhooks.constructEvent(request.body, signature, secret);
          if (event.type === "checkout.session.completed") {
            await applyCheckoutSession(event.data.object);
          }
          if (
            event.type === "customer.subscription.created" ||
            event.type === "customer.subscription.updated" ||
            event.type === "customer.subscription.deleted"
          ) {
            await syncSubscription(event.data.object);
          }
          return { received: true };
        } catch (error) {
          request.log.error(error);
          return reply.status(400).send({ error: "Webhook do Stripe inválido." });
        }
      },
    );
  });
}
