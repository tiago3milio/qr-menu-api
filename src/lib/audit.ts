import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";

type AuditEntry = {
  actorId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  payload?: Record<string, unknown>;
};

export async function recordAudit(entry: AuditEntry) {
  await prisma.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      ...(entry.payload ? { payload: entry.payload as Prisma.InputJsonValue } : {}),
    },
  });
}

export async function auditSuperAdmin(
  user: { sub: string; role: string; impersonatedBy?: string },
  entry: Omit<AuditEntry, "actorId">,
) {
  if (user.role !== "SUPER_ADMIN" || user.impersonatedBy) return;
  await recordAudit({ ...entry, actorId: user.sub });
}
