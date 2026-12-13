import { FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "../lib/prisma.js";

function tokenFromSubprotocol(header: string | string[] | undefined) {
  const values = (Array.isArray(header) ? header.join(",") : header ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  const protocol = values.find((value) => value.startsWith("bearer."));
  return protocol?.slice("bearer.".length);
}

export function authorize(allowedRoles: string[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const protocolToken = tokenFromSubprotocol(
        request.headers["sec-websocket-protocol"],
      );

      if (protocolToken) {
        request.user = request.server.jwt.verify(protocolToken) as typeof request.user;
      } else {
        await request.jwtVerify();
      }
    } catch {
      return reply.status(401).send({
        error: "Token de autenticação inválido, expirado ou ausente.",
      });
    }

    const record = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { active: true, role: true, restaurantId: true, tokenVersion: true },
    });

    if (!record?.active) {
      return reply.status(401).send({ error: "Sessão revogada." });
    }

    const tokenVersion = typeof request.user.tokenVersion === "number" ? request.user.tokenVersion : 0;
    if (tokenVersion !== record.tokenVersion) {
      return reply.status(401).send({ error: "Sessão revogada." });
    }

    const impersonatedBy = request.user.impersonatedBy;
    request.user = {
      sub: request.user.sub,
      role: record.role,
      restaurantId: record.restaurantId,
      tokenVersion: record.tokenVersion,
      ...(impersonatedBy ? { impersonatedBy } : {}),
    };

    if (impersonatedBy && record.role === "SUPER_ADMIN") {
      return reply.status(403).send({
        error: "Uma sessão de apoio não pode agir como super-admin.",
      });
    }

    if (!allowedRoles.includes(request.user.role)) {
      return reply.status(403).send({
        error: "Acesso negado. O seu cargo não tem permissão para esta ação.",
      });
    }
  };
}
