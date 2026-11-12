import { z } from "zod";

export const registerUserSchema = z.object({
  name: z.string().min(2, "O nome deve ter pelo menos 2 caracteres."),
  email: z.email("Email inválido."),
  password: z.string().min(6, "A password deve ter pelo menos 6 caracteres."),
});

export const inviteUserSchema = z.object({
  name: z.string().min(2, "O nome deve ter pelo menos 2 caracteres."),
  email: z.email("Email inválido."),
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

export const forgotPasswordSchema = z.object({
  email: z.email("Email inválido."),
});

export const resetPasswordSchema = z.object({
  email: z.email("Email inválido."),
  code: z.string().regex(/^\d{6}$/, "O código tem 6 dígitos."),
  password: z.string().min(6, "A password deve ter pelo menos 6 caracteres."),
});

export type RegisterUserInput = z.infer<typeof registerUserSchema>;
export type InviteUserInput = z.infer<typeof inviteUserSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
