// Modelo de sessão do app: normalização do retrato, expiração e classificação
// de erros de revogação. Não conhece o cliente Supabase.

export function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isExpired(expiresAt) {
  if (!expiresAt) return true;
  return Number(expiresAt) * 1000 <= Date.now() + 30_000;
}

export function normalizeSession(value) {
  if (!isObject(value) || !isObject(value.user) || typeof value.user.id !== "string") {
    return null;
  }

  const rawUser = value.user;
  const meta = isObject(rawUser.user_metadata) ? rawUser.user_metadata : {};

  return {
    user: {
      id: rawUser.id,
      email: rawUser.email || "",
      name: rawUser.name || meta.full_name || meta.name || "",
      avatar_url: rawUser.avatar_url || meta.avatar_url || meta.picture || "",
    },
    access_token: value.access_token || "",
    refresh_token: value.refresh_token || "",
    expires_at: Number(value.expires_at) || 0,
  };
}

export function isRevokedError(error) {
  const text = `${error?.code || ""} ${error?.message || ""}`.toLowerCase();
  return (
    text.includes("invalid refresh token") ||
    text.includes("refresh_token_not_found") ||
    text.includes("invalid_grant")
  );
}
