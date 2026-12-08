/**
 * Cầu nối trạng thái Auth nhẹ (0 dependency) để các store local
 * không phải import tĩnh SDK Firebase vào initial bundle.
 */

export interface ActiveAuthLike {
  currentUser: { uid: string } | null;
  authStateReady?: () => Promise<void>;
}

let boundAuthInstance: ActiveAuthLike | null = null;
let activeAuthUserSnapshot: { uid: string } | null = null;

export function bindAuthInstance(instance: ActiveAuthLike | null): void {
  boundAuthInstance = instance;
}

export function setActiveAuthUserSnapshot(user: { uid: string } | null): void {
  activeAuthUserSnapshot = user ? { uid: user.uid } : null;
}

export function getSyncedAuthInstance(): ActiveAuthLike | null {
  return boundAuthInstance;
}

export function getCurrentAuthUserSync(): { uid: string } | null {
  if (boundAuthInstance) {
    return boundAuthInstance.currentUser || null;
  }
  return activeAuthUserSnapshot;
}

export async function getOrLoadAuthInstance(): Promise<ActiveAuthLike | null> {
  if (boundAuthInstance) return boundAuthInstance;
  try {
    const fb = await import("./firebase");
    if (fb.auth) {
      boundAuthInstance = fb.auth;
    }
  } catch {}
  return boundAuthInstance;
}
