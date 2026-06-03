import type { AuthSession } from './types';

const REFRESH_GRACE_MS = 60_000;

export function isAuthExpired(session: AuthSession): boolean {
  if (session.expiresAt === undefined) return false;
  return session.expiresAt - REFRESH_GRACE_MS < Date.now();
}

export function withFreshExpiry(session: AuthSession, ttlSeconds: number): AuthSession {
  return { ...session, expiresAt: Date.now() + ttlSeconds * 1000 };
}

export async function refreshIfNeeded<T extends AuthSession>(
  session: T,
  refresher: (s: T) => Promise<T>,
): Promise<T> {
  if (!isAuthExpired(session)) return session;
  return refresher(session);
}
