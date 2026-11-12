type AuthUser = {
  role: string;
  restaurantId: string | null;
};

export class TenantAccessError extends Error {
  constructor(
    readonly code: "TENANT_MISMATCH" | "NO_RESTAURANT",
  ) {
    super(code);
    this.name = "TenantAccessError";
  }
}

/**
 * Escritas de menu, mesas, pedidos e equipa usam o restaurante do JWT.
 * Um restaurantId no body só é aceite quando coincide com o token.
 * SUPER_ADMIN gere tenants, planos, definições e auditoria, e não opera o dia a dia.
 */
export function restaurantIdForWrite(
  user: AuthUser,
  requestedRestaurantId?: string,
): string {
  if (user.role === "SUPER_ADMIN") {
    throw new TenantAccessError("TENANT_MISMATCH");
  }

  if (!user.restaurantId) {
    throw new TenantAccessError("NO_RESTAURANT");
  }

  if (requestedRestaurantId && requestedRestaurantId !== user.restaurantId) {
    throw new TenantAccessError("TENANT_MISMATCH");
  }

  return user.restaurantId;
}
