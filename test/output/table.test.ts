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

  it('truncates long model names so all rows align', () => {
    const out = renderTable([
      baseAgg({ model: 'claude-3-opus-20240229-very-long-model-name' }),
      baseAgg({ model: 'gpt-5-codex' }),
    ]);
    const dataLines = out.split('\n').filter((l) => l.startsWith('|'));
    const sepLines = out.split('\n').filter((l) => l.startsWith('+'));
    for (const sep of sepLines) {
      expect(sep.length).toBe(sepLines[0]!.length);
    }
    for (const line of dataLines) {
      expect(line.length).toBe(sepLines[0]!.length);
    }
    expect(out).toContain('claude-3-opus…');
  });
});
