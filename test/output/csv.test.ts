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
    const out = renderCsv([baseAgg({ model: 'M,M3', provider: 'a"b' as 'minimax' })]);
    const data = out.split('\n')[1]!;
    expect(data).toContain('"M,M3"');
    expect(data).toContain('"a""b"');
  });
});
