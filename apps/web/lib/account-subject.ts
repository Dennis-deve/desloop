/**
 * Namespace local state by the subject named in an access token. Decoding is not token
 * verification or an authorization boundary; the server is responsible for authentication.
 */
export function accessTokenClaims(token: string): { subject: string; role: string | null } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.typ !== 'access' || typeof payload.sub !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.sub)) return null;
    const roles = ['student', 'parent', 'teacher', 'school_admin', 'platform_admin'];
    return { subject: payload.sub.toLowerCase(), role: roles.includes(payload.role) ? payload.role : null };
  } catch {
    return null;
  }
}

export function accessTokenSubject(token: string): string | null {
  return accessTokenClaims(token)?.subject ?? null;
}
