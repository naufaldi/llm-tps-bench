import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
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
  ts: '2026-06-03T12:00:00.000Z',
  provider: 'minimax-plan',
  adapter: 'subscription-oauth',
  model: 'MiniMax-M3',
  workload: 'long',
  maxTokens: 200,
  run: 1,
  warmup: false,
  ttftMs: 300,
  tpsFinal: 90,
  tpsTotal: 110,
  finalTokens: 100,
  thinkTokens: 20,
  totalTimeMs: 10000,
  tokenSource: 'think-tags',
  ...o,
});

describe('appendEntry', () => {
  it('creates the directory and file', async () => {
    await appendEntry(baseEntry({}));
    const text = await readFile(historyPath(), 'utf8');
    expect(text.endsWith('\n')).toBe(true);
    expect((JSON.parse(text.trim()) as HistoryEntry).provider).toBe('minimax-plan');
  });

  it('appends multiple entries as one JSON per line', async () => {
    await appendEntry(baseEntry({ run: 1 }));
    await appendEntry(baseEntry({ run: 2, tpsFinal: 95 }));
    const lines = (await readFile(historyPath(), 'utf8')).split('\n').filter((l) => l.length > 0);
    expect(lines.length).toBe(2);
    expect((JSON.parse(lines[0]!) as HistoryEntry).run).toBe(1);
    expect((JSON.parse(lines[1]!) as HistoryEntry).tpsFinal).toBe(95);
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
    await appendEntry(baseEntry({ provider: 'minimax-plan' }));
    await appendEntry(baseEntry({ provider: 'codex-pro' }));
    const entries = await readEntries({ provider: 'codex-pro' });
    expect(entries.length).toBe(1);
    expect(entries[0]!.provider).toBe('codex-pro');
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
