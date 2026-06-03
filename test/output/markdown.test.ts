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
