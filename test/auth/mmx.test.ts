import { describe, it, expect } from 'bun:test';
import { loadMmxAuth } from '../../src/auth/mmx';
import { isAuthExpired } from '../../src/auth/refresh';

describe('loadMmxAuth', () => {
  it('parses a fresh oauth config', async () => {
    const session = await loadMmxAuth('fixtures/auth-mmx.json');
    expect(session.accessToken).toBe('REDACTED_ACCESS');
    expect(session.refreshToken).toBe('REDACTED_REFRESH');
    expect(session.region).toBe('global');
    expect(isAuthExpired(session)).toBe(false);
  });
  it('parses apikey config', async () => {
    const session = await loadMmxAuth('fixtures/auth-mmx-apikey.json');
    expect(session.accessToken).toBe('REDACTED_KEY');
    expect(session.expiresAt).toBeUndefined();
    expect(isAuthExpired(session)).toBe(false);
  });
  it('parses top-level api_key (mmx CLI format)', async () => {
    const session = await loadMmxAuth('fixtures/auth-mmx-top-level-key.json');
    expect(session.accessToken).toBe('REDACTED_TOP_LEVEL_KEY');
    expect(session.region).toBe('global');
  });
  it('throws AuthMissingError on missing file', async () => {
    await expect(loadMmxAuth('fixtures/does-not-exist.json')).rejects.toThrow(/not found/);
  });
});
