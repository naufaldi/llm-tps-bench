import type { AuthContext } from './types';
import type { AuthSession } from '../auth/types';

export function requireSubscriptionSession(auth: AuthContext): AuthSession {
  if (auth.kind !== 'subscription') {
    throw new Error('expected subscription auth context');
  }
  return auth.session;
}
