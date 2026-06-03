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
