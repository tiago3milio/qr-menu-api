import { z } from "zod";
export const registerUserSchema = z.object({
    name: z.string().min(2, "O nome deve ter pelo menos 2 caracteres."),
    email: z.email("Email inválido."),
    password: z.string().min(6, "A password deve ter pelo menos 6 caracteres."),
    role: z
        .literal("OWNER", {
        error: "O registo público só cria uma conta de dono (OWNER).",
    })
        .optional(),
});
export const inviteUserSchema = z.object({
    name: z.string().min(2, "O nome deve ter pelo menos 2 caracteres."),
    email: z.email("Email inválido."),
    password: z.string().min(6, "A password deve ter pelo menos 6 caracteres."),
    role: z.enum(["ADMIN", "STAFF"], {
        error: "O convite só atribui os papéis ADMIN ou STAFF.",
    }),
    restaurantId: z.uuid("ID de restaurante inválido.").optional(),
});
export const memberParamsSchema = z.object({
    userId: z.uuid("ID de utilizador inválido."),
});
export const updateMemberSchema = z.object({
    active: z.boolean(),
});
export const loginSchema = z.object({
    email: z.email("Email inválido."),
    password: z.string().min(1, "A password é obrigatória."),
});
