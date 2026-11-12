import assert from "node:assert/strict";
import test from "node:test";
import { assertImageBytes } from "../src/lib/images.js";
import { subscriptionServes } from "../src/lib/subscription.js";
import { registerUserSchema } from "../src/modules/auth/auth.schema.js";

test("password de registo exige 10 caracteres, letra e número", () => {
  const weak = registerUserSchema.safeParse({
    name: "Ana Silva",
    email: "ana@example.com",
    password: "secret1",
  });
  const strong = registerUserSchema.safeParse({
    name: "Ana Silva",
    email: "ana@example.com",
    password: "secret1234",
  });
  assert.equal(weak.success, false);
  assert.equal(strong.success, true);
});

test("subscrição em atraso fecha depois da tolerância", () => {
  const now = Date.parse("2026-11-12T12:00:00.000Z");
  assert.equal(subscriptionServes({ id: "r1", subscriptionStatus: "ACTIVE" }, now), true);
  assert.equal(
    subscriptionServes(
      { id: "r1", subscriptionStatus: "PAST_DUE", pastDueAt: new Date(now - 2 * 24 * 60 * 60 * 1000) },
      now,
    ),
    true,
  );
  assert.equal(
    subscriptionServes(
      { id: "r1", subscriptionStatus: "PAST_DUE", pastDueAt: new Date(now - 4 * 24 * 60 * 60 * 1000) },
      now,
    ),
    false,
  );
  assert.equal(subscriptionServes({ id: "r1", subscriptionStatus: "CANCELED" }, now), false);
});

test("upload rejeita bytes que não são imagem", () => {
  assert.throws(() => assertImageBytes(Buffer.from("<?php echo 1;")), /UPLOAD_TYPE_INVALID/);
  assert.doesNotThrow(() => assertImageBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0])));
});
