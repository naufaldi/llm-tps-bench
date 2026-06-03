import { describe, it, expect } from 'bun:test';
import { loadCodexAuth } from '../../src/auth/codex';
import { isAuthExpired } from '../../src/auth/refresh';
import { AuthScopeError } from '../../src/errors/auth';

describe('loadCodexAuth', () => {
  it('parses a fresh subscription config', async () => {
    const session = await loadCodexAuth('fixtures/auth-codex.json');
    expect(session.accessToken).toBe('REDACTED_ACCESS');
    expect(session.refreshToken).toBe('REDACTED_REFRESH');
    expect(session.expiresAt).toBe(9999999999 * 1000);
    expect(isAuthExpired(session)).toBe(false);
  });
  it('parses an expired config (isAuthExpired returns true)', async () => {
    const session = await loadCodexAuth('fixtures/auth-codex-expired.json');
    expect(isAuthExpired(session)).toBe(true);
  });
  it('throws AuthScopeError when only raw API key is present', async () => {
    await expect(loadCodexAuth('fixtures/auth-codex-apikey.json')).rejects.toBeInstanceOf(AuthScopeError);
  });
  it('throws AuthMissingError on missing file', async () => {
    await expect(loadCodexAuth('fixtures/does-not-exist.json')).rejects.toThrow(/not found/);
  });
});
