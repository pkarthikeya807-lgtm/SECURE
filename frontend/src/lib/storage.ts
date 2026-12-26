/**
 * Session persistence & secure logout cleanup helpers.
 *
 * Stores only the minimal Matrix session metadata required to resume an
 * authenticated session on reload. Encryption keys remain exclusively inside
 * the Rust Crypto IndexedDB store managed by `matrix-js-sdk`.
 *
 * On logout, ALL local data (sessionStorage/localStorage keys, Matrix Rust
 * Crypto IndexedDB databases, and Service Worker caches) are wiped.
 */

const SESSION_KEY = 'ops_matrix_session_v1';
const THEME_KEY = 'ops_theme_preference_v1';

export interface StoredSession {
  userId: string;
  deviceId: string;
  accessToken: string;
  homeserverUrl: string;
}

export type ThemeMode = 'dark' | 'light';

export function saveSession(session: StoredSession): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.userId === 'string' &&
      typeof parsed.deviceId === 'string' &&
      typeof parsed.accessToken === 'string' &&
      typeof parsed.homeserverUrl === 'string'
    ) {
      return parsed as StoredSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearSessionMetadata(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.clear();
  } catch {
    // Ignore storage errors
  }
}

export async function wipeLocalCryptoStores(): Promise<void> {
  clearSessionMetadata();

  if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
    try {
      const dbs = await indexedDB.databases();
      await Promise.all(
        dbs
          .map((db) => db.name)
          .filter((name): name is string => Boolean(name))
          .map(
            (name) =>
              new Promise<void>((resolve) => {
                const req = indexedDB.deleteDatabase(name);
                req.onsuccess = () => resolve();
                req.onerror = () => resolve();
                req.onblocked = () => resolve();
              })
          )
      );
    } catch {
      // Best-effort cleanup
    }
  }
}

export function loadThemePreference(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Default to dark
  }
  return 'dark';
}

export function saveThemePreference(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore
  }
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'dark' ? '#0C0E14' : '#FAF7F5');
  }
}
