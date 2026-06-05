import { describe, it, expect } from 'bun:test';
import { renderTable } from '../../src/output/table';
import type { BenchAggregate } from '../../src/runner/types';

const baseAgg = (overrides: Partial<BenchAggregate> = {}): BenchAggregate => ({
  provider: 'minimax-plan',
  model: 'MiniMax-M3',
  workload: 'long',
  maxTokens: 500,
  runs: 3,
  medianTpsFinal: 17.4,
  medianTpsTotal: 26.4,
  medianTtftMs: 3530,
  medianFinalTokens: 407,
  medianThinkTokens: 211,
  medianTotalTimeMs: 26920,
  tokenSource: 'think-tags',
  ...overrides,
});

describe('renderTable', () => {
  it('renders north-star columns and legend', () => {
    const out = renderTable([baseAgg(), baseAgg({ maxTokens: 200, medianTpsFinal: 10.9 })]);
    expect(out).toContain('TPS_final');
    expect(out).toContain('TPS_total');
    expect(out).toContain('MiniMax-M3');
    expect(out).toContain('TPS_final = final answer tokens only');
    expect(out).toContain('TPS_total = all generated tokens');
    expect(out).not.toContain('Provider');
  });

  it('includes Provider column for multiple providers', () => {
    const out = renderTable([
      baseAgg(),
      baseAgg({ provider: 'openai', model: 'gpt-4o-mini', maxTokens: 200 }),
    ]);
    expect(out).toContain('Provider');
    expect(out).toContain('openai');
  });
});
