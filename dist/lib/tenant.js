export class TenantAccessError extends Error {
    code;
    constructor(code) {
        super(code);
        this.code = code;
        this.name = "TenantAccessError";
    }
}
/**
 * Escritas de menu e mesas usam o restaurante do JWT.
 * Um restaurantId no body só é aceite quando coincide com o token.
 * SUPER_ADMIN não opera o menu nem as mesas do dia a dia.
 */
export function restaurantIdForWrite(user, requestedRestaurantId) {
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
