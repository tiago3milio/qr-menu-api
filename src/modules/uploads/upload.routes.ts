import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authorize } from "../../middlewares/checkRole.js";
import { assertImageBytes, assertImageType, uploadImage } from "../../lib/images.js";

const uploadQuerySchema = z.object({
  kind: z.enum(["logo", "dish"], { error: "Indica kind=logo ou kind=dish." }),
});

const uploadLimit = {
  rateLimit: {
    max: 20,
    timeWindow: "1 minute",
  },
};

export async function uploadRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/uploads",
    {
      onRequest: authorize(["ADMIN", "SUPER_ADMIN"]),
      config: uploadLimit,
      schema: {
        tags: ["Uploads"],
        summary: "Enviar uma imagem para o Cloudinary",
        description:
          "Requer JWT de ADMIN ou SUPER_ADMIN. O corpo é multipart/form-data com o campo file (JPEG, PNG, WebP ou GIF, até 5 MB). A query kind é logo ou dish. Pratos exigem um restaurante no token. A resposta traz o URL https gravado no logótipo ou na foto do prato.",
        security: [{ bearerAuth: [] }],
        consumes: ["multipart/form-data"],
        querystring: uploadQuerySchema,
      },
    },
    async (request, reply) => {
      const { kind } = uploadQuerySchema.parse(request.query);
      if (kind === "dish" && request.user.role === "SUPER_ADMIN") {
        return reply.status(403).send({ error: "Acesso negado. O seu cargo não tem permissão para esta ação." });
      }
      if (kind === "dish" && !request.user.restaurantId) {
        return reply.status(403).send({ error: "A sua conta ainda não está associada a um restaurante." });
      }

      if (!request.isMultipart()) {
        return reply.status(400).send({ error: "Envia a imagem como multipart, no campo file." });
      }

      const file = await request.file();
      if (!file) {
        return reply.status(400).send({ error: "Falta o ficheiro no campo file." });
      }
      assertImageType(file.mimetype);
      const buffer = await file.toBuffer();
      if (buffer.length === 0) {
        return reply.status(400).send({ error: "O ficheiro está vazio." });
      }
      assertImageBytes(buffer);

      const scope = request.user.restaurantId ?? `accounts/${request.user.sub}`;
      const url = await uploadImage(buffer, `qr-menu/${scope}/${kind}`);
      return reply.status(201).send({ url });
    },
  );
}
