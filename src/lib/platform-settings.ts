import { prisma } from "./prisma.js";

export async function platformSettings() {
  return prisma.platformSetting.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });
}
