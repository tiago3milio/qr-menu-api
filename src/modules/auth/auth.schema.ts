import { z } from "zod";

export const registerUserSchema = z
  .object({
    restaurantId: z.uuid("ID de restaurante inválido.").optional(),
    name: z.string().min(2, "O nome deve ter pelo menos 2 caracteres."),
    email: z.email("Email inválido."),
    password: z.string().min(6, "A password deve ter pelo menos 6 caracteres."),
    role: z
      .enum(["SUPER_ADMIN", "OWNER", "ADMIN", "STAFF", "KITCHEN"])
      .default("OWNER"),
  })
  .refine(
    (data) => {
      if (data.role !== "SUPER_ADMIN" && !data.restaurantId) {
        return false;
      }
      return true;
    },
    {
      message: "O ID do restaurante é obrigatório para cargos do restaurante.",
      path: ["restaurantId"],
    },
  );

export const loginSchema = z.object({
  email: z.email("Email inválido."),
  password: z.string().min(1, "A password é obrigatória."),
});

export type RegisterUserInput = z.infer<typeof registerUserSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
