/**
 * Client-side two-user access control guardrails.
 *
 * IMPORTANT: The authoritative access-control boundary is the server-side
 * Matrix Synapse configuration + `two_user_guard.py` module + Caddy proxy.
 * These checks provide defense-in-depth inside the browser UI so that even
 * if a server misconfiguration occurs, the client refuses unauthorised users
 * or rooms immediately.
 */

const MATRIX_ID_REGEX = /^@[a-z0-9._=\-/+]+:[a-z0-9.\-:]+$/i;

export function normalizeMatrixId(userId: string): string {
  return userId.trim().toLowerCase();
}

export function isValidMatrixId(userId: string): boolean {
  return MATRIX_ID_REGEX.test(userId.trim());
}

/**
 * Formats a user-entered localpart (e.g. "alex") or full Matrix ID
 * into a canonical full Matrix user ID using the configured server name.
 */
export function resolveMatrixUserId(input: string, serverName: string): string | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;

  if (trimmed.startsWith('@')) {
    return isValidMatrixId(trimmed) ? trimmed : null;
  }

  if (!serverName) return null;
  const candidate = `@${trimmed}:${serverName.toLowerCase()}`;
  return isValidMatrixId(candidate) ? candidate : null;
}

export function isAllowlistedUser(
  userId: string | null | undefined,
  allowlist: readonly string[]
): boolean {
  if (!userId || allowlist.length !== 2) return false;
  const normalized = normalizeMatrixId(userId);
  return allowlist.some((allowed) => normalizeMatrixId(allowed) === normalized);
}

export function getPartnerUserId(
  currentUserId: string,
  allowlist: readonly string[]
): string | null {
  if (allowlist.length !== 2) return null;
  const me = normalizeMatrixId(currentUserId);
  const partner = allowlist.find((id) => normalizeMatrixId(id) !== me);
  return partner ? normalizeMatrixId(partner) : null;
}

export function validateRoomMembership(
  memberUserIds: readonly string[],
  allowlist: readonly string[]
): { ok: boolean; unexpectedUsers: string[] } {
  const unexpectedUsers = memberUserIds.filter((uid) => !isAllowlistedUser(uid, allowlist));
  return {
    ok: unexpectedUsers.length === 0,
    unexpectedUsers,
  };
}

export interface PasswordValidationResult {
  valid: boolean;
  reasons: string[];
}

export function validateStrongPassword(password: string): PasswordValidationResult {
  const reasons: string[] = [];
  if (password.length < 14) reasons.push('At least 14 characters required');
  if (!/[a-z]/.test(password)) reasons.push('Include a lowercase letter');
  if (!/[A-Z]/.test(password)) reasons.push('Include an uppercase letter');
  if (!/[0-9]/.test(password)) reasons.push('Include a number');
  if (!/[^a-zA-Z0-9]/.test(password)) reasons.push('Include a special symbol');
  return { valid: reasons.length === 0, reasons };
}
