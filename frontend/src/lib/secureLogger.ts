/**
 * Privacy-safe logger that redacts sensitive values (access tokens, passwords,
 * recovery keys, encryption keys, Authorization headers, and message bodies).
 */

const SENSITIVE_KEY_PATTERN =
  /password|token|secret|key|auth|bearer|passphrase|recovery|cipher|plaintext|body|content/i;

const TOKEN_VALUE_PATTERN = /\b(syt_[A-Za-z0-9_.\-]+|Bearer\s+[A-Za-z0-9_.\-]+)\b/gi;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 3) return '[truncated]';
  if (typeof value === 'string') {
    return value.replace(TOKEN_VALUE_PATTERN, '[REDACTED]');
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message.replace(TOKEN_VALUE_PATTERN, '[REDACTED]'),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      clean[k] = SENSITIVE_KEY_PATTERN.test(k) ? '[REDACTED]' : sanitizeValue(v, depth + 1);
    }
    return clean;
  }
  return value;
}

export const secureLogger = {
  info(message: string, meta?: unknown): void {
    if (import.meta.env.DEV) {
      if (meta !== undefined) {
        console.info(`[OPS] ${message}`, sanitizeValue(meta));
      } else {
        console.info(`[OPS] ${message}`);
      }
    }
  },
  warn(message: string, meta?: unknown): void {
    if (meta !== undefined) {
      console.warn(`[OPS] ${message}`, sanitizeValue(meta));
    } else {
      console.warn(`[OPS] ${message}`);
    }
  },
  error(message: string, meta?: unknown): void {
    if (meta !== undefined) {
      console.error(`[OPS] ${message}`, sanitizeValue(meta));
    } else {
      console.error(`[OPS] ${message}`);
    }
  },
};
