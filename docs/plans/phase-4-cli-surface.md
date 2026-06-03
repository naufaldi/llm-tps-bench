# Phase 4 — CLI surface (Tasks 20–24, ~2h)

> TDD. Args parser, then the remaining three output formatters, then full bench command + main wiring with all flags and help text.

**Goal:** `llm-tps bench` works end-to-end with every flag, every output format, and proper help text. `llm-tps history` is wired in phase 5.

---

## Task 20: TDD args parser

**Files:**
- Create: `src/cli/args.ts`
- Test: `test/cli/args.test.ts`

- [ ] **Step 1: Write `test/cli/args.test.ts` (failing test)**

```typescript
import { describe, it, expect } from 'bun:test';
import { parseArgs } from '../../src/cli/args';

describe('parseArgs', () => {
  it('parses --flag value pairs', () => {
    const r = parseArgs(['--provider', 'codex', '--runs', '5']);
    expect(r.flags.provider).toBe('codex');
    expect(r.flags.runs).toBe(5);
  });
  it('parses --flag=value', () => {
    const r = parseArgs(['--provider=minimax']);
    expect(r.flags.provider).toBe('minimax');
  });
  it('parses --flag a,b,c as comma-separated', () => {
    const r = parseArgs(['--workload', 'short,code']);
    expect(r.flags.workload).toEqual(['short', 'code']);
  });
  it('parses --no-flag as false', () => {
    const r = parseArgs(['--no-warmup']);
    expect(r.flags.warmup).toBe(false);
  });
  it('parses repeated --flag as array', () => {
    const r = parseArgs(['--workload', 'short', '--workload', 'long']);
    expect(r.flags.workload).toEqual(['short', 'long']);
  });
  it('returns positional args separately', () => {
    const r = parseArgs(['bench', '--provider', 'codex']);
    expect(r.positionals).toEqual(['bench']);
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/cli/args.test.ts
```

- [ ] **Step 3: Write `src/cli/args.ts`**

```typescript
export interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | number | boolean | string[]>;
}

export function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: ParsedArgs['flags'] = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    if (arg.startsWith('--no-')) {
      flags[arg.slice(5)] = false;
      continue;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = coerce(arg.slice(eq + 1), flags[arg.slice(2, eq)]);
        continue;
      }
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = coerce(next, flags[key]);
        i++;
      }
      continue;
    }
    positionals.push(arg);
  }
  return { positionals, flags };
}

function coerce(val: string, prev: unknown): string | number | boolean | string[] {
  if (prev !== undefined) {
    if (Array.isArray(prev)) {
      if (val.includes(',')) return [...prev, ...val.split(',')];
      return [...prev, val];
    }
    if (typeof prev === 'string' && prev.includes(',')) {
      return [...prev.split(','), val];
    }
    return [String(prev), val];
  }
  if (val.includes(',')) return val.split(',');
  if (/^-?\d+(\.\d+)?$/.test(val)) return Number(val);
  if (val === 'true') return true;
  if (val === 'false') return false;
  return val;
}
```

- [ ] **Step 4: Run test — expect PASS**

```bash
bun test test/cli/args.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/cli/args.ts test/cli/args.test.ts
git commit -m "feat(cli): minimal arg parser supporting --flag, --flag=v, --no-flag, comma-split, repeat"
```

---

## Task 21: TDD output/json, output/csv, output/markdown

**Files:**
- Create: `src/output/json.ts` + test
- Create: `src/output/csv.ts` + test
- Create: `src/output/markdown.ts` + test

- [ ] **Step 1: Write all three tests in one file (or separate) and run — expect FAIL**

`test/output/json.test.ts`:
```typescript
import { describe, it, expect } from 'bun:test';
import { renderJson } from '../../src/output/json';
import type { BenchAggregate } from '../../src/runner/types';

const baseAgg = (o: Partial<BenchAggregate>): BenchAggregate => ({
  provider: 'minimax', model: 'MiniMax-M3', workload: 'long', runs: 3,
  medianTps: 100, meanTps: 99, stdevTps: 2.1, medianTtftMs: 300, meanTtftMs: 305,
  totalTokens: 1500, totalTimeMs: 15000, ...o,
});

describe('renderJson', () => {
  it('returns valid JSON array of aggregates', () => {
    const parsed = JSON.parse(renderJson([baseAgg({})])) as BenchAggregate[];
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed[0]?.provider).toBe('minimax');
    expect(parsed[0]?.medianTps).toBe(100);
  });
  it('emits one object per aggregate in input order', () => {
    const parsed = JSON.parse(renderJson([baseAgg({ workload: 'short' }), baseAgg({ workload: 'long' })])) as BenchAggregate[];
    expect(parsed.map((a) => a.workload)).toEqual(['short', 'long']);
  });
});
```

`test/output/csv.test.ts`:
```typescript
import { describe, it, expect } from 'bun:test';
import { renderCsv } from '../../src/output/csv';
import type { BenchAggregate } from '../../src/runner/types';

const baseAgg = (o: Partial<BenchAggregate>): BenchAggregate => ({
  provider: 'minimax', model: 'MiniMax-M3', workload: 'long', runs: 3,
  medianTps: 100, meanTps: 99, stdevTps: 2.1, medianTtftMs: 300, meanTtftMs: 305,
  totalTokens: 1500, totalTimeMs: 15000, ...o,
});

describe('renderCsv', () => {
  it('emits header + one row per aggregate', () => {
    const out = renderCsv([baseAgg({})]);
    const lines = out.split('\n');
    expect(lines[0]).toBe('provider,model,workload,runs,medianTps,meanTps,stdevTps,medianTtftMs,meanTtftMs,totalTokens,totalTimeMs');
    expect(lines[1]).toBe('minimax,MiniMax-M3,long,3,100,99,2.1,300,305,1500,15000');
  });
  it('quotes fields with commas/quotes', () => {
    const out = renderCsv([baseAgg({ model: 'M,M3', provider: 'a"b' })]);
    const data = out.split('\n')[1]!;
    expect(data).toContain('"M,M3"');
    expect(data).toContain('"a""b"');
  });
});
```

`test/output/markdown.test.ts`:
```typescript
import { describe, it, expect } from 'bun:test';
import { renderMarkdown } from '../../src/output/markdown';
import type { BenchAggregate } from '../../src/runner/types';

const baseAgg = (o: Partial<BenchAggregate>): BenchAggregate => ({
  provider: 'minimax', model: 'MiniMax-M3', workload: 'long', runs: 3,
  medianTps: 100, meanTps: 99, stdevTps: 2.1, medianTtftMs: 300, meanTtftMs: 305,
  totalTokens: 1500, totalTimeMs: 15000, ...o,
});

describe('renderMarkdown', () => {
  it('emits header + separator + one row per aggregate', () => {
    const out = renderMarkdown([baseAgg({})]);
    const lines = out.split('\n');
    expect(lines[0]).toContain('| Provider |');
    expect(lines[1]).toContain('---');
    expect(lines[2]).toContain('| minimax | MiniMax-M3 | long |');
  });
});
```

```bash
bun test test/output/json.test.ts test/output/csv.test.ts test/output/markdown.test.ts
```

Expected: all 5 tests FAIL (modules not found).

- [ ] **Step 2: Write `src/output/json.ts`**

```typescript
import type { BenchAggregate } from '../runner/types';
export function renderJson(aggregates: BenchAggregate[]): string {
  return JSON.stringify(aggregates, null, 2);
}
```

- [ ] **Step 3: Write `src/output/csv.ts`**

```typescript
import type { BenchAggregate } from '../runner/types';

const COLUMNS = [
  'provider', 'model', 'workload', 'runs',
  'medianTps', 'meanTps', 'stdevTps',
  'medianTtftMs', 'meanTtftMs',
  'totalTokens', 'totalTimeMs',
] as const;

function escape(v: string | number): string {
  const s = String(v);
  if (/[,"\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function renderCsv(aggregates: BenchAggregate[]): string {
  const header = COLUMNS.join(',');
  const rows = aggregates.map((a) =>
    COLUMNS.map((col) => escape(a[col as keyof BenchAggregate] as string | number)).join(','),
  );
  return [header, ...rows].join('\n');
}
```

- [ ] **Step 4: Write `src/output/markdown.ts`**

```typescript
import type { BenchAggregate } from '../runner/types';

const HEADERS = ['Provider', 'Model', 'Workload', 'Median TPS', 'Mean (σ)', 'TTFT (ms)', 'Total t (s)', 'Status'];

function row(cells: string[]): string { return '| ' + cells.join(' | ') + ' |'; }

export function renderMarkdown(aggregates: BenchAggregate[]): string {
  const lines: string[] = ['# LLM TPS Benchmark', ''];
  lines.push(row(HEADERS));
  lines.push(row(HEADERS.map(() => '---')));
  for (const a of aggregates) {
    const status = a.error ? 'ERR' : 'OK';
    lines.push(row([
      a.provider, a.model, a.workload,
      a.error ? '-' : a.medianTps.toFixed(1),
      a.error ? '-' : `${a.meanTps.toFixed(1)} (${a.stdevTps.toFixed(1)})`,
      a.error ? '-' : a.medianTtftMs.toFixed(0),
      a.error ? '-' : (a.totalTimeMs / 1000).toFixed(1),
      status,
    ]));
  }
  return lines.join('\n');
}
```

- [ ] **Step 5: Run tests — expect PASS**

```bash
bun test test/output/json.test.ts test/output/csv.test.ts test/output/markdown.test.ts
```

- [ ] **Step 6: Commit**

```bash
git add src/output/ test/output/
git commit -m "feat(output): json, csv, and markdown formatters"
```

---

## Task 22: TDD bench command with all output formats

**Files:**
- Modify: `src/cli/commands/bench.ts`
- Test: `test/cli/bench-command.test.ts`

- [ ] **Step 1: Write `test/cli/bench-command.test.ts` (failing test)**

```typescript
import { describe, it, expect } from 'bun:test';
import { runBench } from '../../src/cli/commands/bench';
import type { Provider } from '../../src/providers/types';
import { parseSseStream } from '../../src/runner/stream';
import { readFile } from 'node:fs/promises';

const dummyAuth = { accessToken: 't', raw: {} };

const makeProvider = (id: 'minimax' | 'codex', model: string): Provider => ({
  id, displayName: id, defaultModel: model, availableModels: [model],
  loadAuth: async () => dummyAuth,
  refreshAuth: async (s) => s,
  send: async function* () {
    const path = id === 'minimax' ? 'fixtures/sse-minimax.txt' : 'fixtures/sse-codex.txt';
    const text = await readFile(path, 'utf8');
    for await (const ev of parseSseStream(text)) yield ev;
  },
});

describe('runBench', () => {
  it('returns aggregates and exit code 0 when all succeed', async () => {
    const { exitCode, aggregates } = await runBench({
      providers: [makeProvider('minimax', 'MiniMax-M3')],
      workloads: ['short'],
      runs: 2, warmup: false, output: 'json',
    });
    expect(exitCode).toBe(0);
    expect(aggregates.length).toBe(1);
    expect(aggregates[0]!.provider).toBe('minimax');
  });

  it('returns exit code 2 when any aggregate has an error', async () => {
    const failProvider: Provider = {
      id: 'minimax', displayName: 'minimax', defaultModel: 'MiniMax-M3',
      availableModels: ['MiniMax-M3'],
      loadAuth: async () => { throw new Error('boom'); },
      refreshAuth: async (s) => s,
      send: async function* () { /* unreachable */ },
    };
    const { exitCode, aggregates } = await runBench({
      providers: [failProvider],
      workloads: ['short'],
      runs: 1, warmup: false, output: 'json',
    });
    expect(exitCode).toBe(2);
    expect(aggregates[0]!.error).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test — expect FAIL**

```bash
bun test test/cli/bench-command.test.ts
```

- [ ] **Step 3: Replace `src/cli/commands/bench.ts`**

```typescript
import { runSuite, type SuiteProvider } from '../../runner/suite';
import { renderTable } from '../../output/table';
import { renderJson } from '../../output/json';
import { renderCsv } from '../../output/csv';
import { renderMarkdown } from '../../output/markdown';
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

  let rendered: string;
  switch (opts.output) {
    case 'json': rendered = renderJson(aggregates); break;
    case 'csv': rendered = renderCsv(aggregates); break;
    case 'markdown': rendered = renderMarkdown(aggregates); break;
    case 'table':
    default: rendered = renderTable(aggregates);
  }

  if (opts.outFile) await Bun.write(opts.outFile, rendered);
  else console.log(rendered);

  return { exitCode: aggregates.some((a) => a.error) ? 2 : 0, aggregates };
}
```

- [ ] **Step 4: Run test — expect PASS**

```bash
bun test test/cli/bench-command.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add src/cli/commands/bench.ts test/cli/bench-command.test.ts
git commit -m "feat(cli): bench command supports all four output formats"
```

---

## Task 23: Wire main.ts with all flags

**Files:**
- Modify: `src/main.ts`

- [ ] **Step 1: Replace `src/main.ts`**

```typescript
#!/usr/bin/env bun
import { parseArgs } from './cli/args';
import { runBench, type OutputFormat } from './cli/commands/bench';
import { listProviders, getProvider } from './providers/registry';
import { listWorkloadIds, type WorkloadId } from './workloads/types';
import { printErrorAndExit } from './errors/handler';
import type { Provider, ProviderId } from './providers/types';

const VERSION = '0.1.0';

function main(argv: string[]): void {
  const { positionals, flags } = parseArgs(argv);
  const cmd = positionals[0];

  if (cmd === '--version' || cmd === '-v') { console.log(`llm-tps ${VERSION}`); return; }
  if (cmd === 'help' || cmd === '--help' || cmd === '-h' || cmd === undefined) { printHelp(positionals[1]); return; }

  if (cmd === 'bench') {
    runBenchCommand(flags).then(({ exitCode }) => process.exit(exitCode), (e) => printErrorAndExit(e));
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}

async function runBenchCommand(flags: Record<string, unknown>): Promise<{ exitCode: number }> {
  const allProviders = listProviders();
  const requested = (flags.provider as string | string[] | undefined) ?? 'all';
  const providers = resolveProviders(requested, allProviders);

  const requestedWorkloads = (flags.workload as string | string[] | undefined) ?? listWorkloadIds();
  const workloads = resolveWorkloads(requestedWorkloads);

  const runs = Number(flags.runs ?? 3);
  const warmup = flags.warmup === false ? false : true;
  const output = (flags.output as OutputFormat | undefined) ?? 'table';
  const outFile = flags.out as string | undefined;
  const modelOverride = flags.model as string | undefined;

  if (modelOverride) {
    for (const p of providers) {
      if (!p.availableModels.includes(modelOverride)) {
        throw new Error(`Model ${modelOverride} not available on ${p.id}; options: ${p.availableModels.join(', ')}`);
      }
    }
  }

  const { exitCode } = await runBench({
    providers: modelOverride ? providers.map((p) => ({ ...p, defaultModel: modelOverride })) : providers,
    workloads, runs, warmup, output, outFile,
  });
  return { exitCode };
}

function resolveProviders(requested: string | string[], all: Provider[]): Provider[] {
  const ids = (Array.isArray(requested) ? requested : [requested]).flatMap((s) => s.split(','));
  if (ids.includes('all')) return all;
  return ids.map((id) => getProvider(id as ProviderId));
}

function resolveWorkloads(requested: string | string[]): WorkloadId[] {
  const ids = (Array.isArray(requested) ? requested : [requested]).flatMap((s) => s.split(','));
  return ids as WorkloadId[];
}

function printHelp(command?: string): void {
  if (command === 'bench') {
    console.log(`llm-tps bench

Usage: llm-tps bench [options]

Options:
  --provider <id|all>    minimax, codex, or "all" (default: all)
  --workload <id>[,<id>] short, long, code (default: all)
  --runs <N>             measured runs per (provider, workload) (default: 3)
  --no-warmup            skip the warmup call
  --model <name>         override default model for all selected providers
  --output <fmt>         table, json, csv, markdown (default: table)
  --out <file>           write output to file instead of stdout`);
    return;
  }
  console.log(`llm-tps ${VERSION}

Usage: llm-tps <command> [options]

Commands:
  bench     Run the benchmark suite
  history   Show past benchmark runs
  help      Show this help

Run "llm-tps help <command>" for command-specific help.`);
}

main(process.argv.slice(2));
```

- [ ] **Step 2: Run full suite**

```bash
bun run typecheck && bun run lint && bun test
```

- [ ] **Step 3: Smoke test the CLI**

```bash
bun run dev -- --version
bun run dev help bench
bun run dev -- bench --provider codex --workload short --runs 1 --output json
```

Expected: version prints; help prints; bench runs (or prints a clear auth error).

- [ ] **Step 4: Commit**

```bash
git add src/main.ts
git commit -m "feat(cli): wire main.ts with all bench flags and help text"
```

---

## End of Phase 4

Run: `bun run typecheck && bun run lint && bun test`

Expected: all green. Proceed to [phase-5-history.md](phase-5-history.md).
