import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendEntry } from '../../src/history/store';
import type { HistoryEntry } from '../../src/history/types';
import { computeTrend, runHistory, parseDuration } from '../../src/cli/commands/history';

let dir: string;
let originalEnv: string | undefined;
let logs: string[];

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'llm-tps-hist-cmd-'));
  originalEnv = process.env.LLM_TPS_HISTORY;
  process.env.LLM_TPS_HISTORY = join(dir, 'history.jsonl');
  logs = [];
  console.log = (...args: unknown[]) => {
    logs.push(args.map(String).join(' '));
  };
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
  if (originalEnv === undefined) delete process.env.LLM_TPS_HISTORY;
  else process.env.LLM_TPS_HISTORY = originalEnv;
});

const e = (o: Partial<HistoryEntry>): HistoryEntry => ({
  ts: '2026-06-03T12:00:00.000Z',
  provider: 'minimax-plan',
  adapter: 'subscription-oauth',
  model: 'MiniMax-M3',
  workload: 'long',
  maxTokens: 200,
  run: 1,
  warmup: false,
  ttftMs: 300,
  tpsFinal: 100,
  tpsTotal: 120,
  finalTokens: 100,
  thinkTokens: 20,
  totalTimeMs: 10000,
  tokenSource: 'think-tags',
  ...o,
});

describe('computeTrend', () => {
  it('groups by (provider, model, workload, day) and reports median tpsFinal', () => {
    const buckets = computeTrend([
      e({ ts: '2026-06-01T10:00:00Z', tpsFinal: 100, tpsTotal: 120 }),
      e({ ts: '2026-06-01T14:00:00Z', tpsFinal: 110, tpsTotal: 130 }),
      e({ ts: '2026-06-01T18:00:00Z', tpsFinal: 120, tpsTotal: 140 }),
      e({ ts: '2026-06-02T10:00:00Z', tpsFinal: 130, tpsTotal: 150 }),
    ]);
    expect(buckets.length).toBe(2);
    expect(buckets[0]!.day).toBe('2026-06-01');
    expect(buckets[0]!.medianTpsFinal).toBe(110);
    expect(buckets[1]!.day).toBe('2026-06-02');
    expect(buckets[1]!.medianTpsFinal).toBe(130);
  });

  it('excludes warmup and zero-tps entries', () => {
    const buckets = computeTrend([
      e({ tpsFinal: 100, warmup: true }),
      e({ tpsFinal: 0 }),
      e({ tpsFinal: 110, warmup: false }),
    ]);
    expect(buckets[0]!.medianTpsFinal).toBe(110);
  });
});

describe('parseDuration', () => {
  it('parses day/hour suffixes', () => {
    expect(parseDuration('1d')).toBe(24 * 60 * 60 * 1000);
    expect(parseDuration('2h')).toBe(2 * 60 * 60 * 1000);
  });
});

describe('runHistory', () => {
  it('prints recent entries with --last', async () => {
    await appendEntry(e({ run: 1 }));
    await appendEntry(e({ run: 2, tpsFinal: 105 }));
    const { exitCode } = await runHistory({ last: 5, trend: false });
    expect(exitCode).toBe(0);
    const out = logs.join('\n');
    expect(out).toContain('History');
    expect(out).toContain('run=2');
    expect(out).toContain('tpsFinal=105.0');
  });

  it('prints trend buckets with --trend', async () => {
    await appendEntry(e({ ts: '2026-06-01T10:00:00Z', tpsFinal: 100 }));
    await appendEntry(e({ ts: '2026-06-01T14:00:00Z', tpsFinal: 120 }));
    const { exitCode } = await runHistory({ last: 20, trend: true });
    expect(exitCode).toBe(0);
    expect(logs.join('\n')).toContain('Trend');
    expect(logs.join('\n')).toContain('medianTpsFinal=110.0');
  });
});
