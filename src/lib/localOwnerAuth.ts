import {
  getCurrentAuthUserSync,
  getSyncedAuthInstance,
  getOrLoadAuthInstance,
} from "./authSessionState";

const CACHED_AUTH_USER_KEY = "nanaflix_cached_auth_user";

/**
 * Reads cached Firebase auth UID from localStorage (SSR-safe).
 */
export function getCachedAuthUid(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHED_AUTH_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: unknown };
    return typeof parsed?.uid === "string" && parsed.uid ? parsed.uid : null;
  } catch {
    return null;
  }
}

/**
 * Reads and JSON-parses owner metadata from localStorage (SSR-safe).
 */
export function readOwnerMetaJson<T>(storageKey: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Writes or removes owner metadata in localStorage (SSR-safe).
 */
export function writeOwnerMetaJson<T>(storageKey: string, meta: T | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!meta) {
      localStorage.removeItem(storageKey);
      return;
    }
    localStorage.setItem(storageKey, JSON.stringify(meta));
  } catch {}
}

/**
 * Resolves authenticated user, awaiting Firebase authStateReady (bounded to 2.5s)
 * only when a cached UID indicates an existing session.
 */
export async function resolveAuthenticatedUserWithReady(
  getSyncUser: () => { uid: string } | null,
  hasCustomProvider: boolean,
): Promise<{ uid: string } | null> {
  const syncUser = getSyncUser();
  if (syncUser) return syncUser;
  if (hasCustomProvider) return null;
  if (!getCachedAuthUid()) return null;
  const authInst = getSyncedAuthInstance() || (await getOrLoadAuthInstance());
  if (authInst && typeof authInst.authStateReady === "function") {
    await Promise.race([
      authInst.authStateReady(),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]).catch(() => {});
  }
  return authInst?.currentUser || getCurrentAuthUserSync();
}
