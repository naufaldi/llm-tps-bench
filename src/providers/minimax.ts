import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseSseStream } from '../runner/stream';
import { loadMmxAuth, isAuthExpired } from '../auth/mmx';
import { refreshIfNeeded, withFreshExpiry } from '../auth/refresh';
import { AuthExpiredError } from '../errors/auth';
import { ProviderHttpError, RateLimitError, NetworkError } from './errors';
import type { Provider, ProviderRequest, SseEvent } from './types';
import type { AuthSession } from '../auth/types';

const REGION_BASES: Record<string, string> = {
  global: 'https://api.minimax.io',
  cn: 'https://api.minimaxi.com',
};
const DEFAULT_AUTH_PATH = join(homedir(), '.mmx', 'config.json');

async function loadAuthAndMaybeRefresh(): Promise<AuthSession> {
  const session = await loadMmxAuth(DEFAULT_AUTH_PATH);
  return refreshIfNeeded(session, (s) => minimaxProvider.refreshAuth(s));
}

async function refreshAuth(session: AuthSession): Promise<AuthSession> {
  if (!isAuthExpired(session)) return session;
  if (!session.refreshToken) {
    throw new AuthExpiredError('minimax', 'Run `mmx auth login` to re-authenticate.');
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
      throw new AuthExpiredError('minimax', 'Run `mmx auth login` to re-authenticate.');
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
    throw new AuthExpiredError('minimax', 'Run `mmx auth login` to re-authenticate.');
  }
}

async function* send(
  request: ProviderRequest,
  auth: AuthSession,
  signal?: AbortSignal,
): AsyncIterable<SseEvent> {
  const region = auth.region ?? 'global';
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
        authorization: `Bearer ${auth.accessToken}`,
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
    throw new NetworkError('minimax', e instanceof Error ? e.message : String(e));
  }

  if (res.status === 429) {
    throw new RateLimitError('minimax', await res.text());
  }
  if (!res.ok) {
    throw new ProviderHttpError('minimax', res.status, await res.text());
  }
  if (!res.body) throw new NetworkError('minimax', 'empty response body');

  const text = await res.text();
  for await (const ev of parseSseStream(text)) yield ev;
}

export const minimaxProvider: Provider = {
  id: 'minimax',
  displayName: 'minimax',
  defaultModel: 'MiniMax-M3',
  availableModels: ['MiniMax-M3', 'MiniMax-M2.7-highspeed', 'MiniMax-M2.7'],
  loadAuth: loadAuthAndMaybeRefresh,
  refreshAuth,
  send,
};
