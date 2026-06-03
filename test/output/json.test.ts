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
