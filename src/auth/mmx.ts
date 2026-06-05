import { readFile } from 'node:fs/promises';
import { AuthMissingError } from '../errors/auth';
import type { AuthSession, MmxConfig } from './types';
import { isAuthExpired } from './refresh';

const LOGIN_HINT = 'Run `mmx auth login` to authenticate.';

export async function loadMmxAuth(path: string): Promise<AuthSession> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch {
    throw new AuthMissingError(path, LOGIN_HINT);
  }
  return parseMmxAuth(JSON.parse(raw) as MmxConfig, raw);
}

type MmxConfigRaw = MmxConfig & { api_key?: string };

export function parseMmxAuth(parsed: MmxConfigRaw, raw: string): AuthSession {
  if (!parsed.auth && typeof parsed.api_key === 'string' && parsed.api_key.length > 0) {
    return {
      accessToken: parsed.api_key,
      ...(parsed.region !== undefined ? { region: parsed.region } : {}),
      raw: JSON.parse(raw),
    };
  }
  if (!parsed.auth) {
    throw new AuthMissingError('mmx auth', LOGIN_HINT);
  }
  if (parsed.auth.type === 'apikey') {
    if (!parsed.auth.apiKey) {
      throw new AuthMissingError('mmx auth.apikey', LOGIN_HINT);
    }
    return {
      accessToken: parsed.auth.apiKey,
      ...(parsed.region !== undefined ? { region: parsed.region } : {}),
      raw: JSON.parse(raw),
    };
  }
  if (!parsed.auth.accessToken) {
    throw new AuthMissingError('mmx auth.accessToken', LOGIN_HINT);
  }
  return {
    accessToken: parsed.auth.accessToken,
    ...(parsed.auth.refreshToken !== undefined ? { refreshToken: parsed.auth.refreshToken } : {}),
    ...(parsed.auth.expiresAt !== undefined ? { expiresAt: parsed.auth.expiresAt } : {}),
    ...(parsed.region !== undefined ? { region: parsed.region } : {}),
    raw: JSON.parse(raw),
  };
}

export { isAuthExpired };
