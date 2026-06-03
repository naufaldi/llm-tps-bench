import { readFile } from 'node:fs/promises';
import { AuthMissingError, AuthScopeError } from '../errors/auth';
import type { AuthSession } from './types';
import { isAuthExpired } from './refresh';

const LOGIN_HINT = 'Run `codex login` to authenticate.';
const SCOPE_HINT = 'llm-tps requires subscription OAuth auth, not a raw API key.';

interface CodexTokens {
  id_token?: string;
  access_token?: string;
  refresh_token?: string;
  account_id?: string;
  expires_at?: number;
}

interface CodexAuth {
  OPENAI_API_KEY?: string | null;
  tokens?: CodexTokens | null;
  last_refresh?: string;
}

export async function loadCodexAuth(path: string): Promise<AuthSession> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch {
    throw new AuthMissingError(path, LOGIN_HINT);
  }
  return parseCodexAuth(JSON.parse(raw) as CodexAuth);
}

export function parseCodexAuth(parsed: CodexAuth): AuthSession {
  if (!parsed.tokens || !parsed.tokens.access_token) {
    if (parsed.OPENAI_API_KEY) {
      throw new AuthScopeError('codex', SCOPE_HINT);
    }
    throw new AuthMissingError('codex auth.json', LOGIN_HINT);
  }
  const expiresAtMs = parsed.tokens.expires_at ? parsed.tokens.expires_at * 1000 : undefined;
  return {
    accessToken: parsed.tokens.access_token,
    ...(parsed.tokens.refresh_token !== undefined ? { refreshToken: parsed.tokens.refresh_token } : {}),
    ...(expiresAtMs !== undefined ? { expiresAt: expiresAtMs } : {}),
    raw: parsed,
  };
}

export { isAuthExpired };
