# Phase 1 — Core runner & SSE parser (Tasks 4–11, ~3–4h)

> TDD throughout. Fixtures first, then parser, then workloads, then aggregate, then runOne, then output, then suite.

**Goal:** A runnable bench command (with a mock provider) that prints a comparison table of (provider × workload) aggregates using captured SSE fixtures.

---

## Task 4: Create minimax SSE fixture

**Files:**
- Create: `fixtures/sse-minimax.txt`

- [ ] **Step 1: Write the fixture** — synthetic but realistic `data: {...}` lines with a final usage event and `[DONE]`

```
data: {"id":"abc123","object":"chat.completion.chunk","created":1717400000,"model":"MiniMax-M3","choices":[{"index":0,"delta":{"role":"assistant","content":"Hello"},"finish_reason":null}]}

data: {"id":"abc123","object":"chat.completion.chunk","created":1717400000,"model":"MiniMax-M3","choices":[{"index":0,"delta":{"content":" world"},"finish_reason":null}]}

data: {"id":"abc123","object":"chat.completion.chunk","created":1717400000,"model":"MiniMax-M3","choices":[{"index":0,"delta":{"content":"!"},"finish_reason":null}]}

data: {"id":"abc123","object":"chat.completion.chunk","created":1717400000,"model":"MiniMax-M3","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":3,"total_tokens":15}}

data: [DONE]

```

(Trailing blank line is the SSE event terminator.)

- [ ] **Step 2: Verify**

```bash
wc -l fixtures/sse-minimax.txt
```

Expected: 13 lines.

- [ ] **Step 3: Commit**

```bash
git add fixtures/sse-minimax.txt
git commit -m "test: add minimax SSE fixture"
```

---

## Task 5: Create codex SSE fixture

**Files:**
- Create: `fixtures/sse-codex.txt`

- [ ] **Step 1: Write the fixture** — Codex Responses API uses named `event:` lines; the final event is `response.completed` with `response.usage.output_tokens`

```
event: response.created
data: {"type":"response.created","response":{"id":"resp_001","object":"response","status":"in_progress"}}

event: response.output_text.delta
data: {"type":"response.output_text.delta","item_id":"msg_001","output_index":0,"content_index":0,"delta":"Hi"}

event: response.output_text.delta
data: {"type":"response.output_text.delta","item_id":"msg_001","output_index":0,"content_index":0,"delta":" there"}

event: response.output_text.delta
data: {"type":"response.output_text.delta","item_id":"msg_001","output_index":0,"content_index":0,"delta":"!"}

event: response.completed
data: {"type":"response.completed","response":{"id":"resp_001","status":"completed","usage":{"input_tokens":10,"output_tokens":3,"total_tokens":13}}}

```

- [ ] **Step 2: Verify**

```bash
wc -l fixtures/sse-codex.txt
```

Expected: 13 lines.

- [ ] **Step 3: Commit**

```bash
git add fixtures/sse-codex.txt
git commit -m "test: add codex SSE fixture"
```

---

## Task 6: TDD SSE parser

**Files:**
- Create: `src/providers/types.ts` (minimal — extended in phase 3)
- Create: `src/runner/stream.ts`
- Test: `test/runner/stream.test.ts`

- [ ] **Step 1: Write `test/runner/stream.test.ts` (failing test)**

```typescript
import { describe, it, expect } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { parseSseStream } from '../../src/runner/stream';

describe('parseSseStream', () => {
  it('parses minimax format (data: {...} lines ending with [DONE])', async () => {
    const text = await readFile('fixtures/sse-minimax.txt', 'utf8');
    const events: unknown[] = [];
    for await (const ev of parseSseStream(text)) events.push(ev);
    expect(events.length).toBe(4);
    expect(events[0]).toEqual({ type: 'delta', text: 'Hello' });
    expect(events[1]).toEqual({ type: 'delta', text: ' world' });
    expect(events[2]).toEqual({ type: 'delta', text: '!' });
    expect(events[3]).toEqual({ type: 'done', usage: { outputTokens: 3, inputTokens: 12 } });
  });

  it('parses codex format (event: <name> + data: {...})', async () => {
    const text = await readFile('fixtures/sse-codex.txt', 'utf8');
    const events: unknown[] = [];
    for await (const ev of parseSseStream(text)) events.push(ev);
    expect(events.length).toBe(4);
    expect(events[0]).toEqual({ type: 'delta', text: 'Hi' });
    expect(events[1]).toEqual({ type: 'delta', text: ' there' });
    expect(events[2]).toEqual({ type: 'delta', text: '!' });
    expect(events[3]).toEqual({ type: 'done', usage: { outputTokens: 3, inputTokens: 10 } });
  });

  it('skips events with no delta or done payload', async () => {
    const text = `event: ping\ndata: {"x":1}\n\ndata: {"choices":[{"index":0,"delta":{"content":"x"}}]}\n\n`;
    const events: unknown[] = [];
    for await (const ev of parseSseStream(text)) events.push(ev);
    expect(events.length).toBe(1);
    expect(events[0]).toEqual({ type: 'delta', text: 'x' });
  });

  it('yields error event when data: line contains error field', async () => {
    const text = `data: {"error":{"message":"rate limited","code":"rate_limit"}}\n\n`;
    const events: unknown[] = [];
    for await (const ev of parseSseStream(text)) events.push(ev);
    expect(events[0]).toEqual({ type: 'error', message: 'rate limited', code: 'rate_limit' });
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/runner/stream.test.ts
```

- [ ] **Step 3: Write `src/providers/types.ts` (minimal)**

```typescript
export type SseEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; usage: { outputTokens: number; inputTokens?: number } }
  | { type: 'error'; message: string; code?: string };
```

- [ ] **Step 4: Write `src/runner/stream.ts`**

```typescript
import type { SseEvent } from '../providers/types';

export async function* parseSseStream(body: string): AsyncIterable<SseEvent> {
  const blocks = body.split(/\n\n+/);
  for (const block of blocks) {
    if (!block.trim()) continue;

    let eventName: string | undefined;
    const dataLines: string[] = [];
    for (const line of block.split(/\n/)) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    const data = dataLines.join('\n');
    if (!data) continue;
    if (data === '[DONE]') continue;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(data);
    } catch {
      continue;
    }

    if (parsed.error && typeof parsed.error === 'object') {
      const e = parsed.error as { message?: string; code?: string };
      yield { type: 'error', message: e.message ?? 'unknown error', code: e.code };
      continue;
    }

    if (Array.isArray(parsed.choices)) {
      const choice = parsed.choices[0] as { delta?: { content?: string } } | undefined;
      const text = choice?.delta?.content;
      if (text) {
        yield { type: 'delta', text };
        continue;
      }
      const usage = parsed.usage as { completion_tokens?: number; prompt_tokens?: number } | undefined;
      if (usage && typeof usage.completion_tokens === 'number') {
        yield { type: 'done', usage: { outputTokens: usage.completion_tokens, inputTokens: usage.prompt_tokens } };
        continue;
      }
      continue;
    }

    if (eventName === 'response.output_text.delta' && typeof parsed.delta === 'string') {
      yield { type: 'delta', text: parsed.delta };
      continue;
    }

    if (eventName === 'response.completed' && parsed.response && typeof parsed.response === 'object') {
      const resp = parsed.response as { usage?: { output_tokens?: number; input_tokens?: number } };
      if (resp.usage && typeof resp.usage.output_tokens === 'number') {
        yield { type: 'done', usage: { outputTokens: resp.usage.output_tokens, inputTokens: resp.usage.input_tokens } };
      }
    }
  }
}
```

- [ ] **Step 5: Run test — expect PASS**

```bash
bun test test/runner/stream.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add src/runner/stream.ts src/providers/types.ts test/runner/stream.test.ts
git commit -m "feat(runner): SSE parser supporting minimax and codex formats"
```

---

## Task 7: Workload types and three presets

**Files:**
- Create: `src/workloads/types.ts`, `short.ts`, `long.ts`, `code.ts`, `index.ts`

- [ ] **Step 1: Write `src/workloads/types.ts`**

```typescript
export type WorkloadId = 'short' | 'long' | 'code';

export interface Workload {
  readonly id: WorkloadId;
  readonly description: string;
  readonly maxOutputTokens: number;
  buildMessages(): { system?: string; user: string };
}
```

- [ ] **Step 2: Write `src/workloads/short.ts`**

```typescript
import type { Workload } from './types';
export const short: Workload = {
  id: 'short',
  description: 'Quick factual answer (~50 in / ~200 out)',
  maxOutputTokens: 200,
  buildMessages: () => ({ user: 'Explain a mutex in exactly three sentences. Be concise.' }),
};
```

- [ ] **Step 3: Write `src/workloads/long.ts`**

```typescript
import type { Workload } from './types';
export const long: Workload = {
  id: 'long',
  description: 'Detailed explainer (~200 in / ~1500 out)',
  maxOutputTokens: 1500,
  buildMessages: () => ({
    system: 'You are a patient technical writer.',
    user: 'Explain how a CPU works in detail. Cover the fetch-decode-execute cycle, pipelining, branch prediction, and cache hierarchy (L1/L2/L3). Use paragraphs, not bullet points.',
  }),
};
```

- [ ] **Step 4: Write `src/workloads/code.ts`**

```typescript
import type { Workload } from './types';
export const code: Workload = {
  id: 'code',
  description: 'Code generation (~300 in / ~800 out)',
  maxOutputTokens: 800,
  buildMessages: () => ({
    system: 'You are an expert Go programmer. Output only Go code, no commentary.',
    user: 'Write a thread-safe LRU cache in Go with the following requirements:\n- Generic over key type (comparable) and value type (any)\n- Configurable capacity\n- O(1) Get and Put\n- Use sync.Mutex for concurrency\n- Include a small test in a _test.go file using the standard library only\n- No external dependencies',
  }),
};
```

- [ ] **Step 5: Write `src/workloads/index.ts`**

```typescript
import type { Workload, WorkloadId } from './types';
import { short } from './short';
import { long } from './long';
import { code } from './code';

export const workloads: Record<WorkloadId, Workload> = { short, long, code };

export function getWorkload(id: WorkloadId): Workload {
  const w = workloads[id];
  if (!w) throw new Error(`Unknown workload: ${id}`);
  return w;
}

export function listWorkloadIds(): WorkloadId[] {
  return ['short', 'long', 'code'];
}

export type { Workload, WorkloadId } from './types';
```

- [ ] **Step 6: Typecheck + commit**

```bash
bun run typecheck
git add src/workloads/
git commit -m "feat(workloads): define short, long, and code workload presets"
```

---

## Task 8: TDD aggregate function

**Files:**
- Create: `src/runner/types.ts`
- Create: `src/runner/aggregate.ts`
- Test: `test/runner/aggregate.test.ts`

- [ ] **Step 1: Write `test/runner/aggregate.test.ts` (failing test)**

```typescript
import { describe, it, expect } from 'bun:test';
import { aggregate, median, mean, stdev } from '../../src/runner/aggregate';
import type { BenchResult } from '../../src/runner/types';

const base = (overrides: Partial<BenchResult>): BenchResult => ({
  provider: 'minimax',
  model: 'MiniMax-M3',
  workload: 'long',
  run: 1,
  warmup: false,
  ttftMs: 300,
  tps: 100,
  totalTokens: 1000,
  totalTimeMs: 10000,
  ...overrides,
});

describe('median', () => {
  it('returns middle of odd-length sorted array', () => expect(median([1, 2, 3, 4, 5])).toBe(3));
  it('returns mean of two middle values for even-length', () => expect(median([1, 2, 3, 4])).toBe(2.5));
  it('handles single value', () => expect(median([42])).toBe(42));
});

describe('mean', () => {
  it('returns 0 for empty array', () => expect(mean([])).toBe(0));
  it('returns sum/n', () => expect(mean([1, 2, 3, 4, 5])).toBe(3));
});

describe('stdev', () => {
  it('returns 0 for single value', () => expect(stdev([5])).toBe(0));
  it('returns sample stdev for [2,4,4,4,5,5,7,9]', () => expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 2));
});

describe('aggregate', () => {
  it('excludes warmup and error rows', () => {
    const agg = aggregate([
      base({ tps: 50, warmup: true, run: 0 }),
      base({ tps: 100, run: 1 }),
      base({ tps: 200, run: 2, error: 'boom' }),
      base({ tps: 110, run: 3 }),
    ]);
    expect(agg.runs).toBe(2);
    expect(agg.medianTps).toBe(105);
  });
  it('reports error aggregate when all rows errored', () => {
    const agg = aggregate([base({ error: 'fail', tps: 0 }), base({ error: 'fail', tps: 0 })]);
    expect(agg.error).toBe('all runs failed');
    expect(agg.runs).toBe(0);
  });
  it('computes median, mean, stdev for tps and ttft', () => {
    const results = [100, 110, 120].map((tps, i) => base({ tps, ttftMs: 200 + i * 10, run: i + 1 }));
    const agg = aggregate(results);
    expect(agg.medianTps).toBe(110);
    expect(agg.meanTps).toBe(110);
    expect(agg.stdevTps).toBe(10);
    expect(agg.medianTtftMs).toBe(210);
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/runner/aggregate.test.ts
```

- [ ] **Step 3: Write `src/runner/types.ts`** (imports `WorkloadId` from `workloads/types` to avoid duplication)

```typescript
import type { WorkloadId } from '../workloads/types';

export interface BenchResult {
  provider: 'minimax' | 'codex';
  model: string;
  workload: WorkloadId;
  run: number;
  warmup: boolean;
  ttftMs: number;
  tps: number;
  totalTokens: number;
  totalTimeMs: number;
  error?: string;
}

export interface BenchAggregate {
  provider: 'minimax' | 'codex';
  model: string;
  workload: WorkloadId;
  runs: number;
  medianTps: number;
  meanTps: number;
  stdevTps: number;
  medianTtftMs: number;
  meanTtftMs: number;
  totalTokens: number;
  totalTimeMs: number;
  error?: string;
}
```

- [ ] **Step 4: Write `src/runner/aggregate.ts`**

```typescript
import type { BenchResult, BenchAggregate } from './types';

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const variance = xs.reduce((acc, x) => acc + (x - m) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(variance);
}

export function aggregate(results: BenchResult[]): BenchAggregate {
  const valid = results.filter((r) => !r.warmup && !r.error);
  const any = results[0];
  if (!any) throw new Error('aggregate: empty results array');
  if (valid.length === 0) {
    return {
      provider: any.provider, model: any.model, workload: any.workload,
      runs: 0, medianTps: 0, meanTps: 0, stdevTps: 0,
      medianTtftMs: 0, meanTtftMs: 0, totalTokens: 0, totalTimeMs: 0,
      error: 'all runs failed',
    };
  }
  return {
    provider: any.provider, model: any.model, workload: any.workload,
    runs: valid.length,
    medianTps: median(valid.map((r) => r.tps)),
    meanTps: mean(valid.map((r) => r.tps)),
    stdevTps: stdev(valid.map((r) => r.tps)),
    medianTtftMs: median(valid.map((r) => r.ttftMs)),
    meanTtftMs: mean(valid.map((r) => r.ttftMs)),
    totalTokens: Math.round(mean(valid.map((r) => r.totalTokens))),
    totalTimeMs: Math.round(mean(valid.map((r) => r.totalTimeMs))),
  };
}
```

- [ ] **Step 5: Run test — expect PASS**

```bash
bun test test/runner/aggregate.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add src/runner/aggregate.ts src/runner/types.ts test/runner/aggregate.test.ts
git commit -m "feat(runner): aggregate with median/mean/stdev and warmup/error exclusion"
```

---

## Task 9: TDD runOne

**Files:**
- Create: `src/utils/time.ts`, `src/utils/log.ts`
- Create: `src/runner/run.ts`
- Test: `test/runner/run.test.ts`

- [ ] **Step 1: Write `src/utils/time.ts`**

```typescript
export const perf = (): number => performance.now();
```

- [ ] **Step 2: Write `src/utils/log.ts`**

```typescript
type Level = 'debug' | 'info' | 'warn' | 'error';
let level: Level = (process.env.LLM_TPS_LOG as Level) ?? 'info';
const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export function setLogLevel(l: Level): void { level = l; }
function shouldLog(l: Level): boolean { return order[l] >= order[level]; }

export const log = {
  debug(msg: string, ...rest: unknown[]): void { if (shouldLog('debug')) console.log(`[debug] ${msg}`, ...rest); },
  info(msg: string, ...rest: unknown[]): void { if (shouldLog('info')) console.log(msg, ...rest); },
  warn(msg: string, ...rest: unknown[]): void { if (shouldLog('warn')) console.warn(`[warn] ${msg}`, ...rest); },
  error(msg: string, ...rest: unknown[]): void { if (shouldLog('error')) console.error(`[error] ${msg}`, ...rest); },
};
```

- [ ] **Step 3: Write `test/runner/run.test.ts` (failing test)**

```typescript
import { describe, it, expect } from 'bun:test';
import { runOne } from '../../src/runner/run';
import type { Provider, ProviderRequest, SseEvent, AuthSession } from '../../src/providers/types';
import { parseSseStream } from '../../src/runner/stream';
import { readFile } from 'node:fs/promises';
import type { Workload } from '../../src/workloads/types';

const dummyAuth: AuthSession = { accessToken: 't', raw: {} };

function makeProvider(stream: AsyncIterable<SseEvent>): Provider {
  return {
    id: 'minimax', displayName: 'minimax', defaultModel: 'MiniMax-M3',
    availableModels: ['MiniMax-M3'],
    loadAuth: async () => dummyAuth,
    refreshAuth: async (s) => s,
    send: async function* () { for await (const ev of stream) yield ev; },
  };
}

const dummyWorkload: Workload = {
  id: 'long', description: 'test', maxOutputTokens: 1500,
  buildMessages: () => ({ user: 'hi' }),
};

async function streamFromFile(path: string): Promise<AsyncIterable<SseEvent>> {
  return parseSseStream(await readFile(path, 'utf8'));
}

describe('runOne', () => {
  it('does 1 warmup + N measured runs', async () => {
    const provider = makeProvider(await streamFromFile('fixtures/sse-minimax.txt'));
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 3, warmup: true });
    expect(results.length).toBe(4);
    expect(results[0]!.warmup).toBe(true);
    expect(results[0]!.run).toBe(0);
    expect(results.slice(1).every((r) => !r.warmup)).toBe(true);
    expect(results.slice(1).map((r) => r.run)).toEqual([1, 2, 3]);
  });

  it('skips warmup when warmup=false', async () => {
    const provider = makeProvider(await streamFromFile('fixtures/sse-minimax.txt'));
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 2, warmup: false });
    expect(results.length).toBe(2);
    expect(results.every((r) => !r.warmup)).toBe(true);
  });

  it('records ttft on first delta, tps from usage, totalTime from wall clock', async () => {
    const provider = makeProvider(await streamFromFile('fixtures/sse-minimax.txt'));
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 1, warmup: false });
    const r = results[0]!;
    expect(r.ttftMs).toBeGreaterThan(0);
    expect(r.totalTokens).toBe(3);
    expect(r.totalTimeMs).toBeGreaterThanOrEqual(r.ttftMs);
    expect(r.tps).toBeGreaterThan(0);
  });

  it('captures error from stream and continues next run', async () => {
    let emitted = false;
    const provider: Provider = {
      id: 'minimax', displayName: 'minimax', defaultModel: 'MiniMax-M3',
      availableModels: ['MiniMax-M3'],
      loadAuth: async () => dummyAuth,
      refreshAuth: async (s) => s,
      send: async function* () {
        if (!emitted) {
          emitted = true;
          yield { type: 'error', message: 'boom' };
        } else {
          yield { type: 'delta', text: 'ok' };
          yield { type: 'done', usage: { outputTokens: 1 } };
        }
      },
    };
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 2, warmup: false });
    expect(results[0]!.error).toBe('boom');
    expect(results[1]!.error).toBeUndefined();
    expect(results[1]!.tps).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 4: Run test — expect FAIL**

```bash
bun test test/runner/run.test.ts
```

- [ ] **Step 5: Write `src/runner/run.ts`**

```typescript
import type { Provider, AuthSession, ProviderRequest, SseEvent } from '../providers/types';
import type { Workload } from '../workloads/types';
import type { BenchResult } from './types';
import { perf } from '../utils/time';
import { appendEntry } from '../history/store';
import type { HistoryEntry } from '../history/types';

export interface RunOptions {
  runs: number;
  warmup: boolean;
}

export async function runOne(
  provider: Provider,
  workload: Workload,
  model: string,
  options: RunOptions,
): Promise<BenchResult[]> {
  const auth = await provider.loadAuth();
  const results: BenchResult[] = [];
  const totalCalls = (options.warmup ? 1 : 0) + options.runs;

  for (let i = 0; i < totalCalls; i++) {
    const isWarmup = options.warmup && i === 0;
    const run = options.warmup ? (isWarmup ? 0 : i) : i + 1;
    const result = await runSingle(provider, workload, model, auth, run, isWarmup);
    results.push(result);
    if (result.error && isWarmup) break;
  }

  return results;
}

async function runSingle(
  provider: Provider,
  workload: Workload,
  model: string,
  auth: AuthSession,
  run: number,
  warmup: boolean,
): Promise<BenchResult> {
  const messages = workload.buildMessages();
  const t0 = perf();
  let ttftMs = 0;
  let totalTokens = 0;
  let error: string | undefined;

  try {
    for await (const ev of provider.send(
      { model, system: messages.system, user: messages.user, maxOutputTokens: workload.maxOutputTokens },
      auth,
    )) {
      if (ev.type === 'delta') {
        if (ttftMs === 0) ttftMs = perf() - t0;
      } else if (ev.type === 'done') {
        totalTokens = ev.usage.outputTokens;
      } else if (ev.type === 'error') {
        error = ev.message;
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const totalTimeMs = perf() - t0;
  const streamingMs = totalTimeMs - ttftMs;
  const tps = streamingMs > 0 && totalTokens > 0 ? (totalTokens / streamingMs) * 1000 : 0;

  // Append to history (skip warmup and error rows). Failures here should not
  // affect the bench result — log and move on.
  if (!warmup && !error) {
    try {
      const entry: HistoryEntry = {
        ts: new Date().toISOString(),
        provider: provider.id,
        model,
        workload: workload.id,
        run,
        warmup,
        ttftMs,
        tps,
        totalTokens,
        totalTimeMs,
        ...(auth.region ? { region: auth.region } : {}),
      };
      await appendEntry(entry);
    } catch {
      // ignore history errors
    }
  }

  return {
    provider: provider.id,
    model,
    workload: workload.id,
    run,
    warmup,
    ttftMs,
    tps,
    totalTokens,
    totalTimeMs,
    ...(error ? { error } : {}),
  };
}

// Allow import as type-only — keep the side-effect imports referenced
export type { ProviderRequest, SseEvent };
```

- [ ] **Step 6: Create stub `src/history/store.ts` and `src/history/types.ts` so the import compiles (full implementation in phase 5)**

`src/history/types.ts`:
```typescript
import type { ProviderId } from '../providers/types';
import type { WorkloadId } from '../workloads/types';

export interface HistoryEntry {
  ts: string;
  provider: ProviderId;
  model: string;
  workload: WorkloadId;
  run: number;
  warmup: boolean;
  ttftMs: number;
  tps: number;
  totalTokens: number;
  totalTimeMs: number;
  region?: string;
}
```

`src/history/store.ts`:
```typescript
import type { HistoryEntry } from './types';
// Stub — full implementation in phase 5
export async function appendEntry(_entry: HistoryEntry): Promise<void> {
  // no-op
}
```

- [ ] **Step 7: Run test — expect PASS**

```bash
bun test test/runner/run.test.ts
```

- [ ] **Step 8: Commit**

```bash
git add src/utils/ src/runner/run.ts src/history/ test/runner/run.test.ts
git commit -m "feat(runner): runOne with 1 warmup + N measured, ttft and tps from stream"
```

---

## Task 10: TDD output/table

**Files:**
- Create: `src/output/table.ts`
- Test: `test/output/table.test.ts`

- [ ] **Step 1: Write `test/output/table.test.ts` (failing test)**

```typescript
import { describe, it, expect } from 'bun:test';
import { renderTable } from '../../src/output/table';
import type { BenchAggregate } from '../../src/runner/types';

const baseAgg = (overrides: Partial<BenchAggregate>): BenchAggregate => ({
  provider: 'minimax', model: 'MiniMax-M3', workload: 'long', runs: 3,
  medianTps: 100, meanTps: 99, stdevTps: 2.1, medianTtftMs: 300, meanTtftMs: 305,
  totalTokens: 1500, totalTimeMs: 15000, ...overrides,
});

describe('renderTable', () => {
  it('renders header and one row per aggregate', () => {
    const out = renderTable([baseAgg({})]);
    expect(out).toContain('LLM TPS Benchmark');
    expect(out).toContain('Median TPS');
    expect(out).toContain('minimax');
    expect(out).toContain('100.0');
  });
  it('groups all rows sorted by provider then workload', () => {
    const out = renderTable([
      baseAgg({ provider: 'codex', model: 'gpt-5-codex', workload: 'short' }),
      baseAgg({ provider: 'minimax', workload: 'long' }),
      baseAgg({ provider: 'minimax', workload: 'short' }),
    ]);
    const ims = out.indexOf('minimax');
    const ic = out.indexOf('codex');
    expect(ims).toBeGreaterThan(-1);
    expect(ic).toBeGreaterThan(ims);
  });
  it('shows error rows as ERR with the error message', () => {
    const out = renderTable([baseAgg({ error: 'auth failed', medianTps: 0, runs: 0 })]);
    expect(out).toContain('ERR');
    expect(out).toContain('auth failed');
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/output/table.test.ts
```

- [ ] **Step 3: Write `src/output/table.ts`**

```typescript
import type { BenchAggregate } from '../runner/types';
import type { WorkloadId } from '../workloads/types';

const WORKLOAD_ORDER: WorkloadId[] = ['short', 'long', 'code'];
const PROVIDER_ORDER = ['minimax', 'codex'] as const;

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + ' '.repeat(n - s.length);
}

export function renderTable(aggregates: BenchAggregate[]): string {
  const sorted = [...aggregates].sort((a, b) => {
    const pa = PROVIDER_ORDER.indexOf(a.provider);
    const pb = PROVIDER_ORDER.indexOf(b.provider);
    if (pa !== pb) return pa - pb;
    return WORKLOAD_ORDER.indexOf(a.workload) - WORKLOAD_ORDER.indexOf(b.workload);
  });

  const lines: string[] = ['LLM TPS Benchmark', ''];
  const headerCols = ['Provider', 'Model', 'Workload', 'Median TPS', 'Mean (σ)', 'TTFT (ms)', 'Total t (s)', 'Status'];
  const widths = [9, 14, 9, 11, 14, 10, 12, 8];
  const sep = '+' + widths.map((w) => '-'.repeat(w + 2)).join('+') + '+';

  lines.push(sep);
  lines.push('| ' + headerCols.map((c, i) => pad(c, widths[i]!)).join(' | ') + ' |');
  lines.push(sep);

  for (const a of sorted) {
    const status = a.error ? 'ERR' : 'OK';
    const cells = [
      pad(a.provider, widths[0]!),
      pad(a.model, widths[1]!),
      pad(a.workload, widths[2]!),
      pad(a.error ? '-' : a.medianTps.toFixed(1), widths[3]!),
      pad(a.error ? '-' : `${a.meanTps.toFixed(1)} (${a.stdevTps.toFixed(1)})`, widths[4]!),
      pad(a.error ? '-' : a.medianTtftMs.toFixed(0), widths[5]!),
      pad(a.error ? '-' : (a.totalTimeMs / 1000).toFixed(1), widths[6]!),
      pad(status, widths[7]!),
    ];
    lines.push('| ' + cells.join(' | ') + ' |');
  }
  lines.push(sep);

  if (sorted.some((a) => a.error)) {
    lines.push('');
    lines.push('Errors:');
    for (const a of sorted.filter((a) => a.error)) {
      lines.push(`  - ${a.provider}/${a.model}/${a.workload}: ${a.error}`);
    }
  }
  return lines.join('\n');
}
```

- [ ] **Step 4: Run test — expect PASS**

```bash
bun test test/output/table.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/output/table.ts test/output/table.test.ts
git commit -m "feat(output): table formatter with provider/workload sort and error rows"
```

---

## Task 11: Wire bench command with mock send (suite level)

**Files:**
- Create: `src/runner/suite.ts`
- Create: `src/cli/commands/bench.ts`
- Test: `test/integration/suite.test.ts`

- [ ] **Step 1: Write `test/integration/suite.test.ts` (failing test)**

```typescript
import { describe, it, expect } from 'bun:test';
import { runSuite, type SuiteProvider } from '../../src/runner/suite';
import { parseSseStream } from '../../src/runner/stream';
import { readFile } from 'node:fs/promises';
import type { Provider, AuthSession } from '../../src/providers/types';

const dummyAuth: AuthSession = { accessToken: 't', raw: {} };

async function makeStreamProvider(): Promise<Provider> {
  return {
    id: 'minimax', displayName: 'minimax', defaultModel: 'MiniMax-M3',
    availableModels: ['MiniMax-M3'],
    loadAuth: async () => dummyAuth,
    refreshAuth: async (s) => s,
    send: async function* () {
      const text = await readFile('fixtures/sse-minimax.txt', 'utf8');
      for await (const ev of parseSseStream(text)) yield ev;
    },
  };
}

describe('runSuite', () => {
  it('produces one aggregate per (provider, workload) tuple', async () => {
    const provider = await makeStreamProvider();
    const suites: SuiteProvider[] = [{ provider, workloads: ['short', 'long'] }];
    const agg = await runSuite(suites, { runs: 2, warmup: true });
    expect(agg.length).toBe(2);
    expect(agg.map((a) => a.workload).sort()).toEqual(['long', 'short']);
    for (const a of agg) {
      expect(a.runs).toBe(2);
      expect(a.medianTps).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/integration/suite.test.ts
```

- [ ] **Step 3: Write `src/runner/suite.ts`**

```typescript
import type { Provider } from '../providers/types';
import type { WorkloadId } from '../workloads/types';
import { getWorkload } from '../workloads';
import { runOne } from './run';
import { aggregate } from './aggregate';
import type { BenchAggregate, BenchResult } from './types';

export interface SuiteProvider {
  provider: Provider;
  workloads: WorkloadId[];
}

export interface SuiteOptions {
  runs: number;
  warmup: boolean;
}

export async function runSuite(providers: SuiteProvider[], options: SuiteOptions): Promise<BenchAggregate[]> {
  const out: BenchAggregate[] = [];
  for (const sp of providers) {
    for (const workloadId of sp.workloads) {
      const workload = getWorkload(workloadId);
      let results: BenchResult[];
      try {
        results = await runOne(sp.provider, workload, sp.provider.defaultModel, options);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        out.push({
          provider: sp.provider.id, model: sp.provider.defaultModel, workload: workloadId,
          runs: 0, medianTps: 0, meanTps: 0, stdevTps: 0,
          medianTtftMs: 0, meanTtftMs: 0, totalTokens: 0, totalTimeMs: 0,
          error: message,
        });
        continue;
      }
      out.push(aggregate(results));
    }
  }
  return out;
}
```

- [ ] **Step 4: Write `src/cli/commands/bench.ts` (minimal)**

```typescript
import { runSuite, type SuiteProvider } from '../../runner/suite';
import { renderTable } from '../../output/table';
import type { Provider } from '../../providers/types';
import type { WorkloadId } from '../../workloads/types';
import type { BenchAggregate } from '../../runner/types';

export type OutputFormat = 'table' | 'json' | 'csv' | 'markdown';

export interface BenchCommandOptions {
  providers: Provider[];
  workloads: WorkloadId[];
  runs: number;
  warmup: boolean;
  output: OutputFormat;
  outFile?: string;
}

export async function runBench(opts: BenchCommandOptions): Promise<{ exitCode: number; aggregates: BenchAggregate[] }> {
  const suites: SuiteProvider[] = opts.providers.map((p) => ({ provider: p, workloads: opts.workloads }));
  const aggregates = await runSuite(suites, { runs: opts.runs, warmup: opts.warmup });

  const rendered = renderTable(aggregates);
  if (opts.outFile) await Bun.write(opts.outFile, rendered);
  else console.log(rendered);

  const exitCode = aggregates.some((a) => a.error) ? 2 : 0;
  return { exitCode, aggregates };
}
```

- [ ] **Step 5: Run integration test — expect PASS**

```bash
bun test test/integration/suite.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add src/runner/suite.ts src/cli/commands/bench.ts test/integration/suite.test.ts
git commit -m "feat(suite): runSuite + bench command scaffold with mock providers"
```

---

## End of Phase 1

Run: `bun run typecheck && bun run lint && bun test`

Expected: all green. Proceed to [phase-2-auth-loaders.md](phase-2-auth-loaders.md).
