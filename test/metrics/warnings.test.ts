import { describe, it, expect } from 'bun:test';
import {
  collectAggregateWarnings,
  collectBenchWarnings,
  hasBlockingWarnings,
} from '../../src/metrics/warnings';
import type { BenchAggregate } from '../../src/runner/types';

const baseAgg = (o: Partial<BenchAggregate> = {}): BenchAggregate => ({
  provider: 'cursor',
  model: 'composer-2.5',
  workload: 'short',
  maxTokens: 200,
  runs: 1,
  medianTpsFinal: 100,
  medianTpsTotal: 100,
  medianTtftMs: 3000,
  medianFinalTokens: 90,
  medianThinkTokens: 0,
  medianTotalTimeMs: 8000,
  tokenSource: 'channel',
  ...o,
});

describe('collectAggregateWarnings', () => {
  it('errors when cursor output exceeds max_tokens', () => {
    const w = collectAggregateWarnings(
      baseAgg({ medianFinalTokens: 2000, maxTokens: 200 }),
      'cursor-sdk',
    );
    expect(w.some((x) => x.severity === 'error')).toBe(true);
  });

  it('warns when think consumed the token budget', () => {
    const w = collectAggregateWarnings(
      baseAgg({
        provider: 'minimax-api',
        medianFinalTokens: 1,
        medianThinkTokens: 600,
        maxTokens: 500,
      }),
      'api-openai-compat',
    );
    expect(w.some((x) => x.message.includes('reasoning'))).toBe(true);
  });
});

describe('collectBenchWarnings', () => {
  it('includes global cursor max_tokens notice', () => {
    const adapters = new Map([['cursor', 'cursor-sdk' as const]]);
    const w = collectBenchWarnings([baseAgg()], adapters);
    expect(hasBlockingWarnings(w)).toBe(true);
    expect(w[0]!.message).toContain('does not enforce');
  });
});
