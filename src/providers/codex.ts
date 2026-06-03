import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseSseStream } from '../runner/stream';
import { loadCodexAuth, isAuthExpired } from '../auth/codex';
import { refreshIfNeeded, withFreshExpiry } from '../auth/refresh';
import { AuthExpiredError } from '../errors/auth';
import { ProviderHttpError, RateLimitError, NetworkError } from './errors';
import type { Provider, ProviderRequest, SseEvent } from './types';
import type { AuthSession } from '../auth/types';

const ENDPOINT = 'https://chatgpt.com/backend-api/codex/responses';
const DEFAULT_AUTH_PATH = join(homedir(), '.codex', 'auth.json');

interface CodexTokenPayload {
  account_id?: string;
}

async function loadAuthAndMaybeRefresh(): Promise<AuthSession> {
  const session = await loadCodexAuth(DEFAULT_AUTH_PATH);
  return refreshIfNeeded(session, (s) => codexProvider.refreshAuth(s));
}

async function refreshAuth(session: AuthSession): Promise<AuthSession> {
  if (!isAuthExpired(session)) return session;
  if (!session.refreshToken) {
    throw new AuthExpiredError('codex', 'Run `codex login` to re-authenticate.');
  }
  try {
    const res = await fetch('https://auth.openai.com/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
        client_id: 'app_EMoamEEZ73f0CkXaXp7hrann',
      }),
    });
    if (!res.ok) {
      throw new AuthExpiredError('codex', 'Run `codex login` to re-authenticate.');
    }
    const data = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    };
    return withFreshExpiry(
      { ...session, accessToken: data.access_token, refreshToken: data.refresh_token ?? session.refreshToken },
      data.expires_in,
    );
  } catch (e) {
    if (e instanceof AuthExpiredError) throw e;
    throw new AuthExpiredError('codex', 'Run `codex login` to re-authenticate.');
  }
}

async function* send(
  request: ProviderRequest,
  auth: AuthSession,
  signal?: AbortSignal,
): AsyncIterable<SseEvent> {
  const tokens = (auth.raw as { tokens?: CodexTokenPayload }).tokens;
  const accountId = tokens?.account_id ?? '';

  const inputParts: string[] = [];
  if (request.system) inputParts.push(request.system);
  inputParts.push(request.user);
  const input = inputParts.join('\n\n');

  const headers: Record<string, string> = {
    authorization: `Bearer ${auth.accessToken}`,
    'content-type': 'application/json',
    'user-agent': 'codex_cli_rs/0.0.0',
  };
  if (accountId) headers['chatgpt-account-id'] = accountId;

  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      ...(signal ? { signal } : {}),
      headers,
      body: JSON.stringify({ model: request.model, input, stream: true }),
    });
  } catch (e) {
    throw new NetworkError('codex', e instanceof Error ? e.message : String(e));
  }

  if (res.status === 429) throw new RateLimitError('codex', await res.text());
  if (!res.ok) throw new ProviderHttpError('codex', res.status, await res.text());
  if (!res.body) throw new NetworkError('codex', 'empty response body');

  const text = await res.text();
  for await (const ev of parseSseStream(text)) yield ev;
}

export const codexProvider: Provider = {
  id: 'codex',
  displayName: 'codex',
  defaultModel: 'gpt-5-codex',
  availableModels: ['gpt-5-codex', 'gpt-5'],
  loadAuth: loadAuthAndMaybeRefresh,
  refreshAuth,
  send,
};
