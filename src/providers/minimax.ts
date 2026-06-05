import { homedir } from 'node:os';
import { join } from 'node:path';
import { access } from 'node:fs/promises';
import { parseSseResponseStream } from '../runner/stream';
import { loadMmxAuth, isAuthExpired } from '../auth/mmx';
import { refreshIfNeeded, withFreshExpiry } from '../auth/refresh';
import { AuthExpiredError } from '../errors/auth';
import { ProviderHttpError, RateLimitError, NetworkError } from './errors';
import type { Provider, ProviderRequest, SseEvent, AuthContext } from './types';
import type { AuthSession } from '../auth/types';
import { requireSubscriptionSession } from './subscription-auth';

const REGION_BASES: Record<string, string> = {
  global: 'https://api.minimax.io',
  cn: 'https://api.minimaxi.com',
};
const DEFAULT_AUTH_PATH = join(homedir(), '.mmx', 'config.json');

async function authFileExists(): Promise<boolean> {
  try {
    await access(DEFAULT_AUTH_PATH);
    return true;
  } catch {
    return false;
  }
}

async function loadAuthAndMaybeRefresh(): Promise<AuthContext> {
  const session = await loadMmxAuth(DEFAULT_AUTH_PATH);
  const refreshed = await refreshIfNeeded(session, (s) => minimaxProvider.refreshAuth!(s));
  return { kind: 'subscription', session: refreshed };
}

async function refreshAuth(session: AuthSession): Promise<AuthSession> {
  if (!isAuthExpired(session)) return session;
  if (!session.refreshToken) {
    throw new AuthExpiredError('minimax-plan', 'Run `mmx auth login` to re-authenticate.');
  }
  const region = session.region ?? 'global';
  const base = REGION_BASES[region] ?? REGION_BASES.global!;
  try {
    const res = await fetch(`${base}/v1/oauth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refreshToken }),
    });
    if (!res.ok) {
      throw new AuthExpiredError('minimax-plan', 'Run `mmx auth login` to re-authenticate.');
    }
    const data = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
    return withFreshExpiry(
      {
        ...session,
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? session.refreshToken,
      },
      data.expires_in,
    );
  } catch (e) {
    if (e instanceof AuthExpiredError) throw e;
    throw new AuthExpiredError('minimax-plan', 'Run `mmx auth login` to re-authenticate.');
  }
}

async function* send(
  request: ProviderRequest,
  auth: AuthContext,
  signal?: AbortSignal,
): AsyncIterable<SseEvent> {
  const session = requireSubscriptionSession(auth);
  const region = session.region ?? 'global';
  const base = REGION_BASES[region] ?? REGION_BASES.global!;
  const url = `${base}/v1/text/chatcompletion_v2`;

  const messages: { role: string; content: string }[] = [];
  if (request.system) messages.push({ role: 'system', content: request.system });
  messages.push({ role: 'user', content: request.user });

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      ...(signal ? { signal } : {}),
      headers: {
        authorization: `Bearer ${session.accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: request.model,
        messages,
        max_tokens: request.maxOutputTokens,
        stream: true,
      }),
    });
  } catch (e) {
    throw new NetworkError('minimax-plan', e instanceof Error ? e.message : String(e));
  }

  if (res.status === 429) {
    throw new RateLimitError('minimax-plan', await res.text());
  }
  if (!res.ok) {
    throw new ProviderHttpError('minimax-plan', res.status, await res.text());
  }
  if (!res.body) throw new NetworkError('minimax-plan', 'empty response body');

  yield* parseSseResponseStream(res.body);
}

export const minimaxProvider: Provider = {
  id: 'minimax-plan',
  adapter: 'subscription-oauth',
  displayName: 'MiniMax Token Plan',
  defaultModel: 'MiniMax-M3',
  availableModels: ['MiniMax-M3', 'MiniMax-M2.7-highspeed', 'MiniMax-M2.7'],
  available: authFileExists,
  loadAuth: loadAuthAndMaybeRefresh,
  refreshAuth,
  send,
};
