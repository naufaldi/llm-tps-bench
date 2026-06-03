import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isAuthExpired, withFreshExpiry, refreshIfNeeded } from '../../src/auth/refresh';
import { atomicWriteJson } from '../../src/auth/atomic-write';
import type { AuthSession } from '../../src/auth/types';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'llm-tps-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

describe('isAuthExpired', () => {
  it('returns true for past expiresAt (with grace)', () => {
    const s: AuthSession = { accessToken: 't', expiresAt: Date.now() - 1000, raw: {} };
    expect(isAuthExpired(s)).toBe(true);
  });
  it('returns false for future expiresAt beyond grace window', () => {
    const s: AuthSession = { accessToken: 't', expiresAt: Date.now() + 600_000, raw: {} };
    expect(isAuthExpired(s)).toBe(false);
  });
  it('returns false for undefined expiresAt', () => {
    expect(isAuthExpired({ accessToken: 't', raw: {} })).toBe(false);
  });
});

describe('withFreshExpiry', () => {
  it('sets expiresAt to now + ttlSeconds', () => {
    const s = withFreshExpiry({ accessToken: 't', raw: {} }, 3600);
    expect(s.expiresAt).toBeDefined();
    expect(s.expiresAt!).toBeGreaterThan(Date.now() + 3_500_000);
  });
});

describe('refreshIfNeeded', () => {
  it('returns session unchanged when not expired', async () => {
    const s: AuthSession = { accessToken: 't', expiresAt: Date.now() + 600_000, raw: {} };
    const out = await refreshIfNeeded(s, async () => { throw new Error('should not be called'); });
    expect(out).toBe(s);
  });
  it('calls refresher when expired', async () => {
    const s: AuthSession = { accessToken: 'old', expiresAt: Date.now() - 1000, raw: {} };
    const out = await refreshIfNeeded(s, async (cur) => ({ ...cur, accessToken: 'new' }));
    expect(out.accessToken).toBe('new');
  });
});

describe('atomicWriteJson', () => {
  it('writes JSON and reads back identical', async () => {
    const path = join(dir, 'cfg.json');
    await atomicWriteJson(path, { a: 1, b: 'x' });
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ a: 1, b: 'x' });
  });
  it('overwrites an existing file', async () => {
    const path = join(dir, 'cfg.json');
    await writeFile(path, '{"old":true}');
    await atomicWriteJson(path, { new: true });
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ new: true });
  });
  it('replaces contents (no leftover tmp file in dir)', async () => {
    const path = join(dir, 'cfg.json');
    await atomicWriteJson(path, { v: 1 });
    await atomicWriteJson(path, { v: 2 });
    const { readdir } = await import('node:fs/promises');
    const files = await readdir(dir);
    expect(files).toEqual(['cfg.json']);
  });
});
