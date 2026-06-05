import type { BenchResult, BenchAggregate } from './types';
import type { TokenSource } from '../config/types';

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

export function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const variance = xs.reduce((acc, x) => acc + (x - m) ** 2, 0) / (xs.length - 1);
  return Math.sqrt(variance);
}

function dominantTokenSource(sources: TokenSource[]): TokenSource {
  const counts = new Map<TokenSource, number>();
  for (const s of sources) counts.set(s, (counts.get(s) ?? 0) + 1);
  let best: TokenSource = 'single';
  let max = 0;
  for (const [s, n] of counts) {
    if (n > max) { max = n; best = s; }
  }
  return best;
}

export function aggregate(results: BenchResult[]): BenchAggregate {
  const valid = results.filter((r) => !r.warmup && !r.error);
  const any = results[0];
  if (!any) throw new Error('aggregate: empty results array');
  if (valid.length === 0) {
    return {
      provider: any.provider,
      model: any.model,
      workload: any.workload,
      maxTokens: any.maxTokens,
      runs: 0,
      medianTpsFinal: 0,
      medianTpsTotal: 0,
      medianTtftMs: 0,
      medianFinalTokens: 0,
      medianThinkTokens: 0,
      medianTotalTimeMs: 0,
      tokenSource: any.tokenSource,
      error: 'all runs failed',
    };
  }
  return {
    provider: any.provider,
    model: any.model,
    workload: any.workload,
    maxTokens: any.maxTokens,
    runs: valid.length,
    medianTpsFinal: median(valid.map((r) => r.tpsFinal)),
    medianTpsTotal: median(valid.map((r) => r.tpsTotal)),
    medianTtftMs: median(valid.map((r) => r.ttftMs)),
    medianFinalTokens: Math.round(median(valid.map((r) => r.finalTokens))),
    medianThinkTokens: Math.round(median(valid.map((r) => r.thinkTokens))),
    medianTotalTimeMs: Math.round(median(valid.map((r) => r.totalTimeMs))),
    tokenSource: dominantTokenSource(valid.map((r) => r.tokenSource)),
  };
}
