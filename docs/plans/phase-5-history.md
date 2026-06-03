# Phase 5 — Persistent history (Tasks 25–27, ~1–2h)

> TDD. Real history store (replaces the phase-1 stub), then `history` subcommand with `--last`, `--since`, `--provider`, `--trend`.

**Goal:** Every successful measured run lands in `~/.llm-tps-bench/history.jsonl`. `llm-tps history` reads it back with all the filters and a trend view.

---

## Task 24: TDD real history store (replace phase-1 stub)

**Files:**
- Modify: `src/history/store.ts` (replace stub with full impl)
- Test: `test/history/store.test.ts` (new)

- [ ] **Step 1: Write `test/history/store.test.ts` (failing test — current stub will fail)**

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendEntry, readEntries, historyPath } from '../../src/history/store';
import type { HistoryEntry } from '../../src/history/types';

let dir: string;
let originalEnv: string | undefined;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'llm-tps-hist-'));
  originalEnv = process.env.LLM_TPS_HISTORY;
  process.env.LLM_TPS_HISTORY = join(dir, 'history.jsonl');
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
  if (originalEnv === undefined) delete process.env.LLM_TPS_HISTORY;
  else process.env.LLM_TPS_HISTORY = originalEnv;
});

const baseEntry = (o: Partial<HistoryEntry>): HistoryEntry => ({
  ts: '2026-06-03T12:00:00.000Z', provider: 'minimax', model: 'MiniMax-M3',
  workload: 'long', run: 1, warmup: false, ttftMs: 300, tps: 100,
  totalTokens: 1000, totalTimeMs: 10000, ...o,
});

describe('appendEntry', () => {
  it('creates the directory and file', async () => {
    await appendEntry(baseEntry({}));
    const text = await readFile(historyPath(), 'utf8');
    expect(text.endsWith('\n')).toBe(true);
    expect((JSON.parse(text.trim()) as HistoryEntry).provider).toBe('minimax');
  });
  it('appends multiple entries as one JSON per line', async () => {
    await appendEntry(baseEntry({ run: 1 }));
    await appendEntry(baseEntry({ run: 2, tps: 110 }));
    const lines = (await readFile(historyPath(), 'utf8')).split('\n').filter((l) => l.length > 0);
    expect(lines.length).toBe(2);
    expect((JSON.parse(lines[0]!) as HistoryEntry).run).toBe(1);
    expect((JSON.parse(lines[1]!) as HistoryEntry).tps).toBe(110);
  });
});

describe('readEntries', () => {
  it('returns [] when no file', async () => {
    expect(await readEntries()).toEqual([]);
  });
  it('reads all entries in file order', async () => {
    await appendEntry(baseEntry({ run: 1 }));
    await appendEntry(baseEntry({ run: 2 }));
    await appendEntry(baseEntry({ run: 3 }));
    const entries = await readEntries();
    expect(entries.map((e) => e.run)).toEqual([1, 2, 3]);
  });
  it('filters by provider', async () => {
    await appendEntry(baseEntry({ provider: 'minimax' }));
    await appendEntry(baseEntry({ provider: 'codex' }));
    const entries = await readEntries({ provider: 'codex' });
    expect(entries.length).toBe(1);
    expect(entries[0]!.provider).toBe('codex');
  });
  it('filters by sinceMs', async () => {
    await appendEntry(baseEntry({ ts: '2026-01-01T00:00:00.000Z' }));
    await appendEntry(baseEntry({ ts: '2026-06-01T00:00:00.000Z' }));
    const entries = await readEntries({ sinceMs: new Date('2026-05-01').getTime() });
    expect(entries.length).toBe(1);
  });
  it('limits to last N', async () => {
    for (let i = 0; i < 5; i++) await appendEntry(baseEntry({ run: i + 1 }));
    const entries = await readEntries({ last: 2 });
    expect(entries.map((e) => e.run)).toEqual([4, 5]);
  });
});

void writeFile;
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/history/store.test.ts
```

- [ ] **Step 3: Replace `src/history/store.ts`**

```typescript
import { mkdir, readFile, appendFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { HistoryEntry } from './types';

const DEFAULT_DIR = join(homedir(), '.llm-tps-bench');
const DEFAULT_FILE = join(DEFAULT_DIR, 'history.jsonl');

export function historyPath(): string {
  return process.env.LLM_TPS_HISTORY ?? DEFAULT_FILE;
}

export async function appendEntry(entry: HistoryEntry): Promise<void> {
  const path = historyPath();
  const dir = join(path, '..');
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
  }
  await appendFile(path, JSON.stringify(entry) + '\n', { mode: 0o600 });
}

export interface ReadFilter {
  last?: number;
  provider?: string;
  sinceMs?: number;
}

export async function readEntries(filter: ReadFilter = {}): Promise<HistoryEntry[]> {
  const path = historyPath();
  if (!existsSync(path)) return [];
  const statResult = await stat(path);
  if (statResult.size === 0) return [];
  const text = await readFile(path, 'utf8');
  let entries = text
    .split('\n')
    .filter((l) => l.length > 0)
    .map((l) => JSON.parse(l) as HistoryEntry);

  if (filter.provider) entries = entries.filter((e) => e.provider === filter.provider);
  if (filter.sinceMs !== undefined) {
    const sinceMs = filter.sinceMs;
    entries = entries.filter((e) => new Date(e.ts).getTime() >= sinceMs);
  }
  if (filter.last !== undefined) entries = entries.slice(-filter.last);
  return entries;
}
```

- [ ] **Step 4: Run test — expect PASS**

```bash
bun test test/history/store.test.ts
```

- [ ] **Step 5: Run full suite — confirm `runner/run.ts` still works (it already calls appendEntry)**

```bash
bun run typecheck && bun test
```

- [ ] **Step 6: Commit**

```bash
git add src/history/store.ts test/history/store.test.ts
git commit -m "feat(history): real jsonl append/reader with filtering and LLM_TPS_HISTORY override"
```

---

## Task 25: TDD --trend

**Files:**
- Create: `src/cli/commands/history.ts` (full impl with trend)
- Test: `test/history/trend.test.ts`
- Modify: `src/main.ts` (wire history subcommand)

- [ ] **Step 1: Write `test/history/trend.test.ts` (failing test)**

```typescript
import { describe, it, expect } from 'bun:test';
import { computeTrend, type TrendBucket } from '../../src/cli/commands/history';
import type { HistoryEntry } from '../../src/history/types';

const e = (o: Partial<HistoryEntry>): HistoryEntry => ({
  ts: '2026-06-03T12:00:00.000Z', provider: 'minimax', model: 'MiniMax-M3',
  workload: 'long', run: 1, warmup: false, ttftMs: 300, tps: 100,
  totalTokens: 1000, totalTimeMs: 10000, ...o,
});

describe('computeTrend', () => {
  it('groups by (provider, model, workload, day) and reports median tps', () => {
    const buckets = computeTrend([
      e({ ts: '2026-06-01T10:00:00Z', tps: 100 }),
      e({ ts: '2026-06-01T14:00:00Z', tps: 110 }),
      e({ ts: '2026-06-01T18:00:00Z', tps: 120 }),
      e({ ts: '2026-06-02T10:00:00Z', tps: 130 }),
    ]);
    expect(buckets.length).toBe(2);
    expect(buckets[0]!.day).toBe('2026-06-01');
    expect(buckets[0]!.medianTps).toBe(110);
    expect(buckets[1]!.day).toBe('2026-06-02');
    expect(buckets[1]!.medianTps).toBe(130);
  });
  it('excludes warmup and zero-tps entries', () => {
    const buckets = computeTrend([
      e({ tps: 100, warmup: true }),
      e({ tps: 0 }),
      e({ tps: 110, warmup: false }),
    ]);
    expect(buckets[0]!.medianTps).toBe(110);
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/history/trend.test.ts
```

- [ ] **Step 3: Write `src/cli/commands/history.ts`**

```typescript
import { readEntries, type ReadFilter } from '../../history/store';
import { renderTable } from '../../output/table';
import { renderJson } from '../../output/json';
import { renderCsv } from '../../output/csv';
import { renderMarkdown } from '../../output/markdown';
import type { OutputFormat } from './bench';
import { median } from '../../runner/aggregate';
import type { HistoryEntry } from '../../history/types';

export interface HistoryCommandOptions {
  last: number;
  provider?: string;
  since?: string;
  trend: boolean;
  output: OutputFormat;
  outFile?: string;
}

export interface TrendBucket {
  day: string;
  provider: string;
  model: string;
  workload: string;
  medianTps: number;
  meanTtftMs: number;
  count: number;
}

export function computeTrend(entries: HistoryEntry[]): TrendBucket[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const e of entries) {
    if (e.warmup || e.tps <= 0) continue;
    const day = e.ts.slice(0, 10); // YYYY-MM-DD
    const key = `${e.provider}|${e.model}|${e.workload}|${day}`;
    const arr = groups.get(key) ?? [];
    arr.push(e);
    groups.set(key, arr);
  }
  const out: TrendBucket[] = [];
  for (const [key, items] of groups) {
    const [provider, model, workload, day] = key.split('|') as [string, string, string, string];
    out.push({
      day, provider, model, workload,
      medianTps: median(items.map((i) => i.tps)),
      meanTtftMs: items.reduce((s, i) => s + i.ttftMs, 0) / items.length,
      count: items.length,
    });
  }
  out.sort((a, b) => a.day.localeCompare(b.day) || a.provider.localeCompare(b.provider) || a.workload.localeCompare(b.workload));
  return out;
}

export function parseDuration(s: string): number {
  const m = /^(\d+)([dhms])$/.exec(s);
  if (!m) throw new Error(`Invalid duration: ${s} (use Nd, Nh, Nm, Ns)`);
  const n = Number(m[1]);
  switch (m[2]) {
    case 'd': return n * 24 * 60 * 60 * 1000;
    case 'h': return n * 60 * 60 * 1000;
    case 'm': return n * 60 * 1000;
    case 's': return n * 1000;
    default: return 0;
  }
}

export async function runHistory(opts: HistoryCommandOptions): Promise<{ exitCode: number }> {
  const filter: ReadFilter = { last: opts.last };
  if (opts.provider) filter.provider = opts.provider;
  if (opts.since) filter.sinceMs = Date.now() - parseDuration(opts.since);
  const entries = await readEntries(filter);

  let rendered: string;
  if (opts.trend) {
    const buckets = computeTrend(entries);
    rendered = buckets.length === 0 ? 'No trend data.' : renderTrendTable(buckets);
  } else {
    rendered = entries.length === 0 ? 'No history yet.' : renderEntriesTable(entries);
  }

  if (opts.outFile) await Bun.write(opts.outFile, rendered);
  else console.log(rendered);

  return { exitCode: 0 };
}

function renderEntriesTable(entries: HistoryEntry[]): string {
  const lines = ['History (most recent last):', ''];
  for (const e of entries) {
    lines.push(`${e.ts}  ${e.provider}/${e.model}/${e.workload}  run=${e.run}${e.warmup ? ' (warmup)' : ''}  ttft=${e.ttftMs.toFixed(0)}ms  tps=${e.tps.toFixed(1)}`);
  }
  return lines.join('\n');
}

function renderTrendTable(buckets: TrendBucket[]): string {
  const lines = ['Trend (per-day medians):', ''];
  for (const b of buckets) {
    lines.push(`${b.day}  ${b.provider}/${b.model}/${b.workload}  medianTps=${b.medianTps.toFixed(1)}  meanTtft=${b.meanTtftMs.toFixed(0)}ms  n=${b.count}`);
  }
  return lines.join('\n');
}

// Allow importing helpers for tests
export { renderJson, renderCsv, renderMarkdown, renderTable };
```

- [ ] **Step 4: Run test — expect PASS**

```bash
bun test test/history/trend.test.ts
```

- [ ] **Step 5: Wire `history` into `src/main.ts` — replace the bottom of the file with:**

Append inside `main`, just before `console.error(\`Unknown command: ${cmd}\`);`:

```typescript
  if (cmd === 'history') {
    runHistoryCommand(flags).then(({ exitCode }) => process.exit(exitCode), (e) => printErrorAndExit(e));
    return;
  }
```

Add at the top of the file (with the other imports):

```typescript
import { runHistory } from './cli/commands/history';
```

Add this function before `printHelp`:

```typescript
async function runHistoryCommand(flags: Record<string, unknown>): Promise<{ exitCode: number }> {
  const last = Number(flags.last ?? 20);
  const provider = flags.provider as string | undefined;
  const since = flags.since as string | undefined;
  const trend = Boolean(flags.trend);
  const output = (flags.output as OutputFormat | undefined) ?? 'table';
  const outFile = flags.out as string | undefined;
  return runHistory({ last, provider, since, trend, output, outFile });
}
```

Also extend the `printHelp` to mention history, and add a `history` sub-help block (mirror the bench one with the flags: --last, --provider, --since, --trend, --output, --out).

- [ ] **Step 6: Run full suite**

```bash
bun run typecheck && bun run lint && bun test
```

- [ ] **Step 7: Smoke test**

```bash
bun run dev -- bench --provider codex --workload short --runs 1  # may fail auth, but should not crash
bun run dev history
bun run dev history --last 5
```

- [ ] **Step 8: Commit**

```bash
git add src/cli/commands/history.ts src/main.ts test/history/trend.test.ts
git commit -m "feat(history): history subcommand with --last, --since, --provider, --trend"
```

---

## End of Phase 5

Run: `bun run typecheck && bun run lint && bun test`

Expected: all green. Proceed to [phase-6-validation.md](phase-6-validation.md).
