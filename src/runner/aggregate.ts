import type { BenchResult, BenchAggregate } from './types';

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

export function aggregate(results: BenchResult[]): BenchAggregate {
  const valid = results.filter((r) => !r.warmup && !r.error);
  const any = results[0];
  if (!any) throw new Error('aggregate: empty results array');
  if (valid.length === 0) {
    return {
      provider: any.provider, model: any.model, workload: any.workload,
      runs: 0, medianTps: 0, meanTps: 0, stdevTps: 0,
      medianTtftMs: 0, meanTtftMs: 0, totalTokens: 0, totalTimeMs: 0,
      error: 'all runs failed',
    };
  }
  return {
    provider: any.provider, model: any.model, workload: any.workload,
    runs: valid.length,
    medianTps: median(valid.map((r) => r.tps)),
    meanTps: mean(valid.map((r) => r.tps)),
    stdevTps: stdev(valid.map((r) => r.tps)),
    medianTtftMs: median(valid.map((r) => r.ttftMs)),
    meanTtftMs: mean(valid.map((r) => r.ttftMs)),
    totalTokens: Math.round(mean(valid.map((r) => r.totalTokens))),
    totalTimeMs: Math.round(mean(valid.map((r) => r.totalTimeMs))),
  };
}
