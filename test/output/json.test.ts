import { describe, it, expect } from 'bun:test';
import { renderJson } from '../../src/output/json';
import type { BenchAggregate } from '../../src/runner/types';

const baseAgg: BenchAggregate = {
  provider: 'minimax-plan', model: 'MiniMax-M3', workload: 'long', maxTokens: 500,
  runs: 3, medianTpsFinal: 17.4, medianTpsTotal: 26.4, medianTtftMs: 3530,
  medianFinalTokens: 407, medianThinkTokens: 211, medianTotalTimeMs: 26920,
  tokenSource: 'think-tags',
};

describe('renderJson', () => {
  it('serializes aggregates', () => {
    const out = renderJson([baseAgg]);
    const parsed = JSON.parse(out) as BenchAggregate[];
    expect(parsed[0]!.medianTpsFinal).toBe(17.4);
    expect(parsed[0]!.maxTokens).toBe(500);
  });
});
