import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import authPlugin from "./plugins/auth.js"
import { prisma } from "./lib/prisma.js";
import { restaurantRoutes } from "./modules/restaurants/restaurant.routes.js";
import { menuRoutes } from "./modules/menu/menu.routes.js";
import { orderRoutes } from "./modules/orders/orders.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";

const fastify = Fastify({ logger: true });

await fastify.register(cors, { origin: true });
await fastify.register(websocket);

//Plugins customizados
await fastify.register(authPlugin)

// Healthcheck
fastify.get("/health", async () => {
  return { status: "ok", timestamp: new Date().toISOString() };
});

// Registar Módulos
await fastify.register(restaurantRoutes, { prefix: "/api" });
await fastify.register(menuRoutes, { prefix: "/api" });
await fastify.register(orderRoutes, { prefix: "/api" });
await fastify.register(authRoutes, { prefix: "/api" });

const start = async () => {
  try {
    const port = Number(process.env.PORT) || 3333;
    await fastify.listen({ port, host: "0.0.0.0" });
    console.log(`🚀 Servidor a correr em http://localhost:${port}`);
  } catch (err) {
    fastify.log.error(err);
    await prisma.$disconnect();
    process.exit(1);
  }
};

start();
