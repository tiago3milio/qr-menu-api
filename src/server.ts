import { prisma } from "./lib/prisma.js";
import { buildApp } from "./app.js";
import { socketManager } from "./lib/websocket.js";

const fastify = await buildApp();

let closing = false;

async function shutdown() {
  if (closing) return;
  closing = true;
  socketManager.closeAll();
  await fastify.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGTERM", () => {
  void shutdown();
});
process.on("SIGINT", () => {
  void shutdown();
});

try {
  const port = Number(process.env.PORT) || 3333;
  await fastify.listen({ port, host: "0.0.0.0" });
  if (process.env.NODE_ENV === "production") {
    console.log(`Servidor a correr na porta ${port}`);
  } else {
    console.log(`Servidor a correr em http://localhost:${port}`);
    console.log(`Documentação em http://localhost:${port}/docs`);
  }
} catch (err) {
  fastify.log.error(err);
  await prisma.$disconnect();
  process.exit(1);
}
