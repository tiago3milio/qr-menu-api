function isLocalUrl(value: string) {
  try {
    const host = new URL(value).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  } catch {
    return false;
  }
}

function firstNonLocalCorsOrigin() {
  const raw = process.env.CORS_ORIGIN?.trim();
  if (!raw) return null;
  const origins = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return origins.find((origin) => !isLocalUrl(origin)) ?? null;
}

export function publicAppUrl(): string {
  const configured = process.env.PUBLIC_APP_URL?.trim();
  const isProd = process.env.NODE_ENV === "production";

  if (configured) {
    if (isProd && isLocalUrl(configured)) {
      throw new Error("PUBLIC_APP_URL não pode apontar para localhost em produção.");
    }
    return configured.replace(/\/$/, "");
  }

  const inferred = firstNonLocalCorsOrigin();
  if (inferred) return inferred.replace(/\/$/, "");

  if (isProd) {
    throw new Error("PUBLIC_APP_URL é obrigatório em produção.");
  }

  return "http://localhost:3000";
}
