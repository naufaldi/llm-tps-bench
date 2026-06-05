import { homedir } from 'node:os';
import { join } from 'node:path';
import { access } from 'node:fs/promises';
import { parseSseStream } from '../runner/stream';
import { loadCodexAuth, isAuthExpired } from '../auth/codex';
import { refreshIfNeeded, withFreshExpiry } from '../auth/refresh';
import { AuthExpiredError } from '../errors/auth';
import { ProviderHttpError, RateLimitError, NetworkError } from './errors';
import type { Provider, ProviderRequest, SseEvent, AuthContext } from './types';
import type { AuthSession } from '../auth/types';
import { requireSubscriptionSession } from './subscription-auth';
import {
  readCodexConfigInstructions,
  readCodexConfigModel,
  readCodexConfigReasoningEffort,
} from '../config/codex-config';
import { CODEX_CHATGPT_MODELS } from '../config/codex-models';

const ENDPOINT = 'https://chatgpt.com/backend-api/codex/responses';
const DEFAULT_AUTH_PATH = join(homedir(), '.codex', 'auth.json');

interface CodexTokenPayload {
  account_id?: string;
}

async function authFileExists(): Promise<boolean> {
  try {
    await access(DEFAULT_AUTH_PATH);
    return true;
  } catch {
    return false;
  }
}

async function loadAuthAndMaybeRefresh(): Promise<AuthContext> {
  const session = await loadCodexAuth(DEFAULT_AUTH_PATH);
  const refreshed = await refreshIfNeeded(session, (s) => codexProvider.refreshAuth!(s));
  return { kind: 'subscription', session: refreshed };
}

async function refreshAuth(session: AuthSession): Promise<AuthSession> {
  if (!isAuthExpired(session)) return session;
  if (!session.refreshToken) {
    throw new AuthExpiredError('codex-pro', 'Run `codex login` to re-authenticate.');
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
      throw new AuthExpiredError('codex-pro', 'Run `codex login` to re-authenticate.');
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
    throw new AuthExpiredError('codex-pro', 'Run `codex login` to re-authenticate.');
  }
}

async function* send(
  request: ProviderRequest,
  auth: AuthContext,
  signal?: AbortSignal,
): AsyncIterable<SseEvent> {
  const session = requireSubscriptionSession(auth);
  const tokens = (session.raw as { tokens?: CodexTokenPayload }).tokens;
  const accountId = tokens?.account_id ?? '';

  const instructions = request.system ?? readCodexConfigInstructions();
  const input = [{ role: 'user', content: request.user }];
  const body: Record<string, unknown> = {
    model: request.model,
    instructions,
    input,
    stream: true,
    store: false,
  };
  const reasoningEffort = readCodexConfigReasoningEffort();
  if (reasoningEffort) body.reasoning = { effort: reasoningEffort };

  const headers: Record<string, string> = {
    authorization: `Bearer ${session.accessToken}`,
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
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new NetworkError('codex-pro', e instanceof Error ? e.message : String(e));
  }

  if (res.status === 429) throw new RateLimitError('codex-pro', await res.text());
  if (!res.ok) throw new ProviderHttpError('codex-pro', res.status, await res.text());
  if (!res.body) throw new NetworkError('codex-pro', 'empty response body');

  const text = await res.text();
  for await (const ev of parseSseStream(text)) yield ev;
}

export const codexProvider: Provider = {
  id: 'codex-pro',
  adapter: 'subscription-oauth',
  displayName: 'ChatGPT Codex Pro',
  defaultModel: readCodexConfigModel(),
  availableModels: CODEX_CHATGPT_MODELS,
  available: authFileExists,
  loadAuth: loadAuthAndMaybeRefresh,
  refreshAuth,
  send,
};
