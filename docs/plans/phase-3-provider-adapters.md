# Phase 3 — Provider adapters (Tasks 16–19, ~3–4h)

> TDD. Provider interface, then errors, then minimax adapter, then codex adapter. Live test on real subscriptions is the manual checkpoint at the end.

**Goal:** Two real `Provider` implementations that talk to the actual subscription endpoints with the right auth, headers, and SSE parsing.

---

## Task 16: Provider interface and registry stubs

**Files:**
- Modify: `src/providers/types.ts` (replace with full interface)
- Create: `src/providers/registry.ts`
- Create: `src/providers/minimax.ts` (stub — extended in Task 17)
- Create: `src/providers/codex.ts` (stub — extended in Task 18)

- [ ] **Step 1: Replace `src/providers/types.ts`**

```typescript
import type { AuthSession } from '../auth/types';

export type ProviderId = 'minimax' | 'codex';

export type SseEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; usage: { outputTokens: number; inputTokens?: number } }
  | { type: 'error'; message: string; code?: string };

export interface ProviderRequest {
  model: string;
  system?: string;
  user: string;
  maxOutputTokens: number;
}

export type { AuthSession };

export interface Provider {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly defaultModel: string;
  readonly availableModels: readonly string[];
  loadAuth(): Promise<AuthSession>;
  refreshAuth(session: AuthSession): Promise<AuthSession>;
  send(
    request: ProviderRequest,
    auth: AuthSession,
    signal?: AbortSignal,
  ): AsyncIterable<SseEvent>;
}
```

- [ ] **Step 2: Write `src/providers/errors.ts`** (used in adapter tests)

```typescript
import { TpsError } from '../errors/base';

export class ProviderHttpError extends TpsError {
  constructor(provider: string, status: number, body: string) {
    super('PROVIDER_HTTP', `${provider} HTTP ${status}: ${body.slice(0, 200)}`);
  }
}

export class RateLimitError extends TpsError {
  constructor(provider: string, body: string) {
    super('PROVIDER_RATE_LIMIT', `${provider} rate limited: ${body.slice(0, 200)}`, 'Wait and retry, or use a smaller workload.');
  }
}

export class NetworkError extends TpsError {
  constructor(provider: string, cause: string) {
    super('PROVIDER_NETWORK', `${provider} network error: ${cause}`);
  }
}
```

- [ ] **Step 3: Write `src/providers/registry.ts`**

```typescript
import type { Provider, ProviderId } from './types';
import { minimaxProvider } from './minimax';
import { codexProvider } from './codex';

const REGISTRY: Record<ProviderId, Provider> = {
  minimax: minimaxProvider,
  codex: codexProvider,
};

export function getProvider(id: ProviderId): Provider {
  return REGISTRY[id];
}

export function listProviders(): Provider[] {
  return Object.values(REGISTRY);
}
```

- [ ] **Step 4: Write `src/providers/minimax.ts` (stub)**

```typescript
import type { Provider } from './types';
export const minimaxProvider: Provider = {
  id: 'minimax',
  displayName: 'minimax',
  defaultModel: 'MiniMax-M3',
  availableModels: ['MiniMax-M3', 'MiniMax-M2.7-highspeed', 'MiniMax-M2.7'],
  loadAuth: async () => { throw new Error('not implemented'); },
  refreshAuth: async (s) => s,
  send: async function* () { throw new Error('not implemented'); },
};
```

- [ ] **Step 5: Write `src/providers/codex.ts` (stub)**

```typescript
import type { Provider } from './types';
export const codexProvider: Provider = {
  id: 'codex',
  displayName: 'codex',
  defaultModel: 'gpt-5-codex',
  availableModels: ['gpt-5-codex', 'gpt-5'],
  loadAuth: async () => { throw new Error('not implemented'); },
  refreshAuth: async (s) => s,
  send: async function* () { throw new Error('not implemented'); },
};
```

- [ ] **Step 6: Typecheck + commit**

```bash
bun run typecheck
git add src/providers/
git commit -m "feat(providers): registry with minimax and codex stubs"
```

---

## Task 17: TDD minimax provider adapter

**Files:**
- Modify: `src/providers/minimax.ts` (replace stub with real impl)
- Create: `fixtures/auth-mmx-cn.json`
- Test: `test/providers/minimax.test.ts`

- [ ] **Step 1: Write `fixtures/auth-mmx-cn.json`**

```json
{
  "region": "cn",
  "auth": {
    "type": "oauth",
    "accessToken": "TOK",
    "refreshToken": "RTOK",
    "expiresAt": 9999999999999
  }
}
```

- [ ] **Step 2: Write `test/providers/minimax.test.ts` (failing test)**

```typescript
import { describe, it, expect, mock, beforeEach, afterEach } from 'bun:test';
import { minimaxProvider } from '../../src/providers/minimax';
import { readFile } from 'node:fs/promises';
import { loadMmxAuth } from '../../src/auth/mmx';

const FIXTURE_BODY = await readFile('fixtures/sse-minimax.txt', 'utf8');

describe('minimaxProvider.send', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => { originalFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = originalFetch; });

  it('POSTs to {regionBase}/v1/text/chatcompletion_v2 with bearer and streams events', async () => {
    const fakeFetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.minimax.io/v1/text/chatcompletion_v2');
      expect(init?.method).toBe('POST');
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer REDACTED_ACCESS');
      expect(headers.get('content-type')).toBe('application/json');
      const body = JSON.parse(init?.body as string);
      expect(body.model).toBe('MiniMax-M3');
      expect(body.stream).toBe(true);
      expect(body.messages[0].role).toBe('user');
      expect(body.messages[0].content).toBe('hi');
      expect(body.max_tokens).toBe(200);
      return new Response(FIXTURE_BODY, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const auth = await loadMmxAuth('fixtures/auth-mmx.json');
    const events: unknown[] = [];
    for await (const ev of minimaxProvider.send({ model: 'MiniMax-M3', user: 'hi', maxOutputTokens: 200 }, auth)) {
      events.push(ev);
    }
    expect(events.length).toBe(4);
    expect((events[0] as { type: string }).type).toBe('delta');
    expect((events[3] as { type: string }).type).toBe('done');
  });

  it('uses api.minimaxi.com base when region=cn', async () => {
    let capturedUrl = '';
    const fakeFetch = mock(async (url: string | URL | Request) => {
      capturedUrl = String(url);
      return new Response(FIXTURE_BODY, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const auth = await loadMmxAuth('fixtures/auth-mmx-cn.json');
    for await (const _ of minimaxProvider.send({ model: 'MiniMax-M3', user: 'hi', maxOutputTokens: 200 }, auth)) {
      void _;
    }
    expect(capturedUrl.startsWith('https://api.minimaxi.com/')).toBe(true);
  });
});
```

- [ ] **Step 3: Run test — expect FAIL**

```bash
bun test test/providers/minimax.test.ts
```

- [ ] **Step 4: Replace `src/providers/minimax.ts` with the real implementation**

```typescript
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseSseStream } from '../runner/stream';
import { loadMmxAuth, isAuthExpired, withFreshExpiry } from '../auth/mmx';
import { refreshIfNeeded } from '../auth/refresh';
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
      signal,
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
```

- [ ] **Step 5: Run test — expect PASS**

```bash
bun test test/providers/minimax.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add src/providers/minimax.ts src/providers/errors.ts fixtures/auth-mmx-cn.json test/providers/minimax.test.ts
git commit -m "feat(providers): minimax adapter hitting chatcompletion_v2 with region base"
```

---

## Task 18: TDD codex provider adapter

**Files:**
- Modify: `src/providers/codex.ts` (replace stub with real impl)
- Test: `test/providers/codex.test.ts`

- [ ] **Step 1: Write `test/providers/codex.test.ts` (failing test)**

```typescript
import { describe, it, expect, mock, beforeEach, afterEach } from 'bun:test';
import { codexProvider } from '../../src/providers/codex';
import { readFile } from 'node:fs/promises';
import { loadCodexAuth } from '../../src/auth/codex';

const FIXTURE_BODY = await readFile('fixtures/sse-codex.txt', 'utf8');

describe('codexProvider.send', () => {
  let originalFetch: typeof fetch;
  beforeEach(() => { originalFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = originalFetch; });

  it('POSTs to chatgpt.com/backend-api/codex/responses with required headers and parses SSE', async () => {
    const fakeFetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://chatgpt.com/backend-api/codex/responses');
      expect(init?.method).toBe('POST');
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer REDACTED_ACCESS');
      expect(headers.get('chatgpt-account-id')).toBe('acc_REDACTED');
      expect(headers.get('content-type')).toBe('application/json');
      const body = JSON.parse(init?.body as string);
      expect(body.model).toBe('gpt-5-codex');
      expect(body.stream).toBe(true);
      expect(typeof body.input).toBe('string');
      expect(body.input).toContain('hi');
      return new Response(FIXTURE_BODY, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const auth = await loadCodexAuth('fixtures/auth-codex.json');
    const events: unknown[] = [];
    for await (const ev of codexProvider.send({ model: 'gpt-5-codex', user: 'hi', maxOutputTokens: 200 }, auth)) {
      events.push(ev);
    }
    expect(events.length).toBe(4);
    expect((events[0] as { type: string }).type).toBe('delta');
    expect((events[3] as { type: string }).type).toBe('done');
  });

  it('prepends system message to input when provided', async () => {
    let capturedBody = '';
    const fakeFetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = init?.body as string;
      return new Response(FIXTURE_BODY, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const auth = await loadCodexAuth('fixtures/auth-codex.json');
    for await (const _ of codexProvider.send(
      { model: 'gpt-5-codex', system: 'You are X.', user: 'hi', maxOutputTokens: 200 },
      auth,
    )) {
      void _;
    }
    const parsed = JSON.parse(capturedBody);
    expect(parsed.input).toContain('You are X.');
    expect(parsed.input).toContain('hi');
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/providers/codex.test.ts
```

- [ ] **Step 3: Replace `src/providers/codex.ts` with the real implementation**

```typescript
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseSseStream } from '../runner/stream';
import { loadCodexAuth, isAuthExpired, withFreshExpiry } from '../auth/codex';
import { refreshIfNeeded } from '../auth/refresh';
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
    res = await fetch(ENDPOINT, { method: 'POST', signal, headers, body: JSON.stringify({ model: request.model, input, stream: true }) });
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
```

- [ ] **Step 4: Run test — expect PASS**

```bash
bun test test/providers/codex.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/providers/codex.ts test/providers/codex.test.ts
git commit -m "feat(providers): codex adapter hitting chatgpt.com/codex/responses"
```

---

## Task 19: Manual live test (sanity checkpoint)

> This task is **manual, not automated**. It's the only place in the plan where you make a real network call. Do not skip — confirms the fixtures match reality.

- [ ] **Step 1: Ensure both auth files exist and are fresh**

```bash
ls -la ~/.mmx/config.json ~/.codex/auth.json
```

If either is missing or expired, run the auth command:
```bash
mmx auth login
codex login
```

- [ ] **Step 2: Run the bench against just one provider × one workload, 1 warmup + 1 measured**

```bash
bun run dev -- bench --provider codex --workload short --runs 1
```

Expected: a table row for `codex/gpt-5-codex/short` with plausible TPS (>20) and TTFT (<10s). If it errors, check the error message and resolve (probably an auth issue or endpoint mismatch).

- [ ] **Step 3: Run against minimax**

```bash
bun run dev -- bench --provider minimax --workload short --runs 1
```

Expected: a table row for `minimax/MiniMax-M3/short` with plausible TPS.

- [ ] **Step 4: Capture one real SSE stream from each provider into the fixture files**

Add a temporary `--debug-fixture` flag to the bench command (or write a 10-line one-off Bun script under `fixtures/capture.ts`) that calls `provider.send` and writes the raw response to `fixtures/sse-{minimax,codex}.txt`. Run it, then restore the original fixture file content. Confirm the real stream parses correctly through `parseSseStream`.

- [ ] **Step 5: Re-run all tests to confirm the updated fixtures still parse**

```bash
bun test
```

- [ ] **Step 6: Commit any fixture updates**

```bash
git add fixtures/
git commit -m "test: replace synthetic SSE fixtures with real captured streams" --allow-empty
```

---

## End of Phase 3

Run: `bun run typecheck && bun run lint && bun test`

Expected: all green. Proceed to [phase-4-cli-surface.md](phase-4-cli-surface.md).
