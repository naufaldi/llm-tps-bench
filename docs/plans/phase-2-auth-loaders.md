# Phase 2 — Auth loaders (Tasks 12–15, ~2–3h)

> TDD. Fixtures for auth files first, then loaders, then refresh helpers, then error types.

**Goal:** Reliable auth session loading from `~/.mmx/config.json` and `~/.codex/auth.json`, with expiry detection, atomic write-back for token refresh, and typed error hierarchy.

---

## Task 12: TDD mmx auth loader

**Files:**
- Create: `fixtures/auth-mmx.json`, `fixtures/auth-mmx-apikey.json`
- Create: `src/auth/types.ts`
- Create: `src/auth/mmx.ts`
- Test: `test/auth/mmx.test.ts`

- [ ] **Step 1: Write `fixtures/auth-mmx.json`** (oauth, fresh)

```json
{
  "region": "global",
  "auth": {
    "type": "oauth",
    "accessToken": "REDACTED_ACCESS",
    "refreshToken": "REDACTED_REFRESH",
    "expiresAt": 9999999999999
  }
}
```

- [ ] **Step 2: Write `fixtures/auth-mmx-apikey.json`**

```json
{
  "region": "global",
  "auth": {
    "type": "apikey",
    "apiKey": "REDACTED_KEY"
  }
}
```

- [ ] **Step 3: Write `src/auth/types.ts`**

```typescript
export interface AuthSession {
  accessToken: string;
  expiresAt?: number;
  refreshToken?: string;
  region?: string;
  raw: unknown;
}

export interface MmxAuth {
  type: 'oauth' | 'apikey';
  accessToken?: string;
  apiKey?: string;
  refreshToken?: string;
  expiresAt?: number;
}

export interface MmxConfig {
  region?: string;
  auth: MmxAuth;
}
```

- [ ] **Step 4: Write `test/auth/mmx.test.ts` (failing test)**

```typescript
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
  it('throws AuthMissingError on missing file', async () => {
    await expect(loadMmxAuth('fixtures/does-not-exist.json')).rejects.toThrow(/not found/);
  });
});
```

- [ ] **Step 5: Run test — expect FAIL**

```bash
bun test test/auth/mmx.test.ts
```

- [ ] **Step 6: Write `src/errors/base.ts`**

```typescript
export class TpsError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = code;
  }
}
```

- [ ] **Step 7: Write `src/errors/auth.ts`**

```typescript
import { TpsError } from './base';

export class AuthMissingError extends TpsError {
  constructor(path: string, hint: string) {
    super('AUTH_MISSING', `Auth file not found: ${path}`, hint);
  }
}

export class AuthExpiredError extends TpsError {
  constructor(provider: string, hint: string) {
    super('AUTH_EXPIRED', `${provider} auth expired and refresh failed`, hint);
  }
}

export class AuthScopeError extends TpsError {
  constructor(provider: string, hint: string) {
    super('AUTH_SCOPE', `${provider} only has raw API key auth; subscription auth required`, hint);
  }
}
```

- [ ] **Step 8: Write `src/auth/refresh.ts`** (used by mmx tests above)

```typescript
import type { AuthSession } from './types';

const REFRESH_GRACE_MS = 60_000;

export function isAuthExpired(session: AuthSession): boolean {
  if (session.expiresAt === undefined) return false;
  return session.expiresAt - REFRESH_GRACE_MS < Date.now();
}

export function withFreshExpiry(session: AuthSession, ttlSeconds: number): AuthSession {
  return { ...session, expiresAt: Date.now() + ttlSeconds * 1000 };
}

export async function refreshIfNeeded<T extends AuthSession>(
  session: T,
  refresher: (s: T) => Promise<T>,
): Promise<T> {
  if (!isAuthExpired(session)) return session;
  return refresher(session);
}
```

- [ ] **Step 9: Write `src/auth/mmx.ts`**

```typescript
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

export function parseMmxAuth(parsed: MmxConfig, raw: string): AuthSession {
  if (parsed.auth.type === 'apikey') {
    if (!parsed.auth.apiKey) {
      throw new AuthMissingError('mmx auth.apikey', LOGIN_HINT);
    }
    return {
      accessToken: parsed.auth.apiKey,
      region: parsed.region,
      raw: JSON.parse(raw),
    };
  }
  if (!parsed.auth.accessToken) {
    throw new AuthMissingError('mmx auth.accessToken', LOGIN_HINT);
  }
  return {
    accessToken: parsed.auth.accessToken,
    refreshToken: parsed.auth.refreshToken,
    expiresAt: parsed.auth.expiresAt,
    region: parsed.region,
    raw: JSON.parse(raw),
  };
}

export { isAuthExpired };
```

- [ ] **Step 10: Run test — expect PASS**

```bash
bun test test/auth/mmx.test.ts
```

- [ ] **Step 11: Commit**

```bash
git add fixtures/auth-mmx*.json src/auth/types.ts src/auth/mmx.ts src/auth/refresh.ts src/errors/ test/auth/mmx.test.ts
git commit -m "feat(auth): mmx-cli config.json loader with oauth and apikey support"
```

---

## Task 13: TDD codex auth loader

**Files:**
- Create: `fixtures/auth-codex.json`, `auth-codex-expired.json`, `auth-codex-apikey.json`
- Create: `src/auth/codex.ts`
- Test: `test/auth/codex.test.ts`

- [ ] **Step 1: Write the three fixtures**

`fixtures/auth-codex.json`:
```json
{
  "OPENAI_API_KEY": null,
  "tokens": {
    "id_token": "REDACTED_ID",
    "access_token": "REDACTED_ACCESS",
    "refresh_token": "REDACTED_REFRESH",
    "account_id": "acc_REDACTED",
    "expires_at": 9999999999
  },
  "last_refresh": "2026-05-30T00:00:00Z"
}
```

`fixtures/auth-codex-expired.json`:
```json
{
  "OPENAI_API_KEY": null,
  "tokens": {
    "access_token": "REDACTED_ACCESS",
    "refresh_token": "REDACTED_REFRESH",
    "account_id": "acc_REDACTED",
    "expires_at": 1700000000
  }
}
```

`fixtures/auth-codex-apikey.json`:
```json
{
  "OPENAI_API_KEY": "sk-REDACTED",
  "tokens": null
}
```

- [ ] **Step 2: Write `test/auth/codex.test.ts` (failing test)**

```typescript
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
```

- [ ] **Step 3: Run test — expect FAIL**

```bash
bun test test/auth/codex.test.ts
```

- [ ] **Step 4: Write `src/auth/codex.ts`**

```typescript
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
    refreshToken: parsed.tokens.refresh_token,
    expiresAt: expiresAtMs,
    raw: parsed,
  };
}

export { isAuthExpired };
```

- [ ] **Step 5: Run test — expect PASS**

```bash
bun test test/auth/codex.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add fixtures/auth-codex*.json src/auth/codex.ts test/auth/codex.test.ts
git commit -m "feat(auth): codex-cli auth.json loader with apikey/scope detection"
```

---

## Task 14: TDD atomic write + refresh helpers

**Files:**
- Create: `src/auth/atomic-write.ts`
- Test: `test/auth/refresh.test.ts` (covers both `withFreshExpiry` and `atomicWriteJson`)

- [ ] **Step 1: Write `src/auth/atomic-write.ts`**

```typescript
import { writeFile, rename, chmod } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function atomicWriteJson(path: string, data: unknown): Promise<void> {
  const dir = dirname(path);
  const tmp = join(dir, `.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
  await writeFile(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  await rename(tmp, path);
  await chmod(path, 0o600);
}
```

- [ ] **Step 2: Write `test/auth/refresh.test.ts` (failing test)**

```typescript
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
```

- [ ] **Step 3: Run test — expect FAIL (withFreshExpiry/refreshIfNeeded not yet exported)**

```bash
bun test test/auth/refresh.test.ts
```

- [ ] **Step 4: Update `src/auth/refresh.ts`** — already includes `withFreshExpiry` and `refreshIfNeeded` from Task 12. Verify they exist; if not, add them.

- [ ] **Step 5: Run test — expect PASS**

```bash
bun test test/auth/refresh.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add src/auth/refresh.ts src/auth/atomic-write.ts test/auth/refresh.test.ts
git commit -m "feat(auth): refresh helpers + atomic write with mode 0o600"
```

---

## Task 15: Error handler with exit code mapping

**Files:**
- Create: `src/errors/handler.ts`
- Test: `test/errors/handler.test.ts`

- [ ] **Step 1: Write `test/errors/handler.test.ts` (failing test)**

```typescript
import { describe, it, expect } from 'bun:test';
import { formatError } from '../../src/errors/handler';
import { AuthMissingError, AuthExpiredError, AuthScopeError } from '../../src/errors/auth';
import { TpsError } from '../../src/errors/base';

describe('formatError', () => {
  it('returns exit 3 for AuthMissingError with hint', () => {
    const e = new AuthMissingError('~/.mmx/config.json', 'Run `mmx auth login`');
    const out = formatError(e);
    expect(out.exitCode).toBe(3);
    expect(out.message).toContain('Auth file not found');
    expect(out.message).toContain('mmx auth login');
  });
  it('returns exit 3 for AuthExpiredError', () => {
    const out = formatError(new AuthExpiredError('codex', 'Run `codex login`'));
    expect(out.exitCode).toBe(3);
    expect(out.message).toContain('expired');
  });
  it('returns exit 3 for AuthScopeError', () => {
    const out = formatError(new AuthScopeError('codex', 'subscription OAuth only'));
    expect(out.exitCode).toBe(3);
  });
  it('returns exit 4 for generic TpsError', () => {
    const out = formatError(new TpsError('BOOM', 'something bad'));
    expect(out.exitCode).toBe(4);
    expect(out.message).toContain('something bad');
  });
  it('returns exit 4 for unknown Error', () => {
    const out = formatError(new Error('network gone'));
    expect(out.exitCode).toBe(4);
    expect(out.message).toBe('network gone');
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/errors/handler.test.ts
```

- [ ] **Step 3: Write `src/errors/handler.ts`**

```typescript
import { TpsError } from './base';
import { AuthMissingError, AuthExpiredError, AuthScopeError } from './auth';

export interface FormattedError {
  exitCode: number;
  message: string;
}

export function formatError(err: unknown): FormattedError {
  if (err instanceof TpsError) {
    let exitCode = 4;
    if (err instanceof AuthMissingError || err instanceof AuthExpiredError || err instanceof AuthScopeError) {
      exitCode = 3;
    }
    const hint = err.hint ? `\n  → ${err.hint}` : '';
    return { exitCode, message: `${err.message}${hint}` };
  }
  if (err instanceof Error) return { exitCode: 4, message: err.message };
  return { exitCode: 4, message: String(err) };
}

export function printErrorAndExit(err: unknown): never {
  const { exitCode, message } = formatError(err);
  console.error(message);
  process.exit(exitCode);
}
```

- [ ] **Step 4: Run test — expect PASS**

```bash
bun test test/errors/handler.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/errors/handler.ts test/errors/handler.test.ts
git commit -m "feat(errors): handler maps TpsError types to exit codes and hints"
```

---

## End of Phase 2

Run: `bun run typecheck && bun run lint && bun test`

Expected: all green. Proceed to [phase-3-provider-adapters.md](phase-3-provider-adapters.md).
