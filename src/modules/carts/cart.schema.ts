import { z } from "zod";

export const cartOpSchema = z
  .object({
    op: z.enum(["add", "note"]),
    menuItemId: z.uuid("ID do item de menu inválido."),
    delta: z.number().int().min(-20).max(20).optional(),
    notes: z.string().max(140).optional(),
    opId: z.string().max(80).optional(),
  })
  .refine((data) => data.op === "note" || (typeof data.delta === "number" && data.delta !== 0), {
    message: "Indica a quantidade a alterar.",
  });

export type CartOp = z.infer<typeof cartOpSchema>;
