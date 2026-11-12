import { prisma } from "../lib/prisma.js";
function tokenFromSubprotocol(header) {
    const values = (Array.isArray(header) ? header.join(",") : header ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean);
    const protocol = values.find((value) => value.startsWith("bearer."));
    return protocol?.slice("bearer.".length);
}
export function authorize(allowedRoles) {
    return async (request, reply) => {
        try {
            const protocolToken = tokenFromSubprotocol(request.headers["sec-websocket-protocol"]);
            if (protocolToken) {
                request.user = request.server.jwt.verify(protocolToken);
            }
            else {
                await request.jwtVerify();
            }
        }
        catch {
            return reply.status(401).send({
                error: "Token de autenticação inválido, expirado ou ausente.",
            });
        }
        const record = await prisma.user.findUnique({
            where: { id: request.user.sub },
            select: { active: true, role: true, restaurantId: true },
        });
        if (!record?.active) {
            return reply.status(401).send({ error: "Sessão revogada." });
        }
        request.user = {
            ...request.user,
            role: record.role,
            restaurantId: record.restaurantId,
        };
        if (!allowedRoles.includes(request.user.role)) {
            return reply.status(403).send({
                error: "Acesso negado. O seu cargo não tem permissão para esta ação.",
            });
        }
    };
}
