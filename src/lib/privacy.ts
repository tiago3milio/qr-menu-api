import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { prisma } from "./prisma.js";

export async function exportAccount(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      active: true,
      createdAt: true,
      restaurant: { select: { id: true, name: true, slug: true } },
    },
  });
  if (!user) throw new Error("USER_NOT_FOUND");
  return {
    exportedAt: new Date().toISOString(),
    purpose: "Cópia dos dados pessoais da conta. Não inclui pedidos de clientes nem a password.",
    user,
  };
}

export async function eraseAccount(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.role === "SUPER_ADMIN") throw new Error("USER_PROTECTED");

  await prisma.passwordResetToken.deleteMany({ where: { userId } });
  await prisma.user.update({
    where: { id: userId },
    data: {
      active: false,
      name: "Conta removida",
      email: `removed.${userId}@invalid.local`,
      passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 10),
    },
  });
}
