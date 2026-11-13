import { createHash, randomInt } from "node:crypto";

export function newResetCode() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function resetCodeHash(userId: string, code: string) {
  return createHash("sha256").update(`${userId}:${code}`).digest("hex");
}

export function resetCodeExpiry(minutes = 10) {
  return new Date(Date.now() + minutes * 60 * 1000);
}
