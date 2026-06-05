import { describe, it, expect } from 'bun:test';
import { aggregate, median, mean, stdev } from '../../src/runner/aggregate';
import type { BenchResult } from '../../src/runner/types';

const base = (overrides: Partial<BenchResult> = {}): BenchResult => ({
  provider: 'minimax-plan',
  model: 'MiniMax-M3',
  workload: 'long',
  maxTokens: 500,
  run: 1,
  warmup: false,
  ttftMs: 3000,
  tpsFinal: 10,
  tpsTotal: 30,
  finalTokens: 100,
  thinkTokens: 50,
  totalTimeMs: 10000,
  tokenSource: 'single',
  ...overrides,
});

describe('aggregate', () => {
  it('computes medians excluding warmup and errors', () => {
    const agg = aggregate([
      base({ run: 0, warmup: true, tpsFinal: 999 }),
      base({ tpsFinal: 10, tpsTotal: 20 }),
      base({ tpsFinal: 20, tpsTotal: 40 }),
    ]);
    expect(agg.runs).toBe(2);
    expect(agg.medianTpsFinal).toBe(15);
    expect(agg.medianTpsTotal).toBe(30);
  });

  it('median/mean/stdev helpers', () => {
    expect(median([1, 3, 2])).toBe(2);
    expect(mean([2, 4])).toBe(3);
    expect(stdev([2, 4])).toBeCloseTo(1.414, 2);
  });
});
