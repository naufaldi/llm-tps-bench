import { describe, it, expect } from 'bun:test';
import { renderCsv } from '../../src/output/csv';
import type { BenchAggregate } from '../../src/runner/types';

const baseAgg: BenchAggregate = {
  provider: 'minimax-plan', model: 'MiniMax-M3', workload: 'long', maxTokens: 500,
  runs: 3, medianTpsFinal: 17.4, medianTpsTotal: 26.4, medianTtftMs: 3530,
  medianFinalTokens: 407, medianThinkTokens: 211, medianTotalTimeMs: 26920,
  tokenSource: 'think-tags',
};

describe('renderCsv', () => {
  it('renders header and row', () => {
    const out = renderCsv([baseAgg]);
    const lines = out.trim().split('\n');
    expect(lines[0]).toContain('medianTpsFinal');
    expect(lines[1]).toContain('minimax-plan');
    expect(lines[1]).toContain('500');
  });
});
