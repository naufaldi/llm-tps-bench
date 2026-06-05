import { describe, it, expect } from 'bun:test';
import { renderMarkdown } from '../../src/output/markdown';
import type { BenchAggregate } from '../../src/runner/types';

const baseAgg: BenchAggregate = {
  provider: 'minimax-plan', model: 'MiniMax-M3', workload: 'long', maxTokens: 500,
  runs: 3, medianTpsFinal: 17.4, medianTpsTotal: 26.4, medianTtftMs: 3530,
  medianFinalTokens: 407, medianThinkTokens: 211, medianTotalTimeMs: 26920,
  tokenSource: 'think-tags',
};

describe('renderMarkdown', () => {
  it('renders pipe table with legend', () => {
    const out = renderMarkdown([baseAgg]);
    expect(out).toContain('| Model |');
    expect(out).toContain('TPS_final');
    expect(out).toContain('MiniMax-M3');
  });
});
