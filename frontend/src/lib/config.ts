/**
 * Public application configuration.
 * All VITE_* values are embedded into the browser bundle and are NOT secret.
 * Never store passwords, API keys, TURN secrets, or admin tokens here.
 */

export interface AppConfig {
  readonly appName: string;
  readonly homeserverUrl: string;
  readonly serverName: string;
  readonly allowedUserIds: readonly string[];
  readonly maxImageSizeBytes: number;
  readonly maxVideoSizeBytes: number;
  readonly elementCallUrl: string | null;
  readonly isConfigured: boolean;
  readonly isHttpsEnforced: boolean;
}

function parsePositiveNumber(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  return trimmed;
}

export function isLocalhostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]'
    );
  } catch {
    return false;
  }
}

export function isSecureEndpoint(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || isLocalhostUrl(url);
  } catch {
    return false;
  }
}

export function loadAppConfig(env: ImportMetaEnv = import.meta.env): AppConfig {
  const homeserverUrl = normalizeUrl(env.VITE_MATRIX_HOMESERVER_URL);
  const serverName = (env.VITE_MATRIX_SERVER_NAME ?? '').trim();
  const allowedUserIds = (env.VITE_ALLOWED_USER_IDS ?? '')
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter(Boolean);

  const maxImageMb = parsePositiveNumber(env.VITE_MAX_IMAGE_SIZE_MB, 15);
  const maxVideoMb = parsePositiveNumber(env.VITE_MAX_VIDEO_SIZE_MB, 50);
  const rawCallUrl = normalizeUrl(env.VITE_ELEMENT_CALL_URL);
  const elementCallUrl = rawCallUrl && isSecureEndpoint(rawCallUrl) ? rawCallUrl : null;

  const isHttpsEnforced = homeserverUrl ? isSecureEndpoint(homeserverUrl) : false;
  const isConfigured =
    Boolean(homeserverUrl) &&
    isHttpsEnforced &&
    allowedUserIds.length === 2 &&
    new Set(allowedUserIds).size === 2;

  return {
    appName: (env.VITE_APP_NAME ?? 'Our Private Space').trim() || 'Our Private Space',
    homeserverUrl,
    serverName,
    allowedUserIds,
    maxImageSizeBytes: Math.round(maxImageMb * 1024 * 1024),
    maxVideoSizeBytes: Math.round(maxVideoMb * 1024 * 1024),
    elementCallUrl,
    isConfigured,
    isHttpsEnforced,
  };
}
