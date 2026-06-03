import type { WorkloadId } from '../workloads/types';

export interface BenchResult {
  provider: 'minimax' | 'codex';
  model: string;
  workload: WorkloadId;
  run: number;
  warmup: boolean;
  ttftMs: number;
  tps: number;
  totalTokens: number;
  totalTimeMs: number;
  error?: string;
}

export interface BenchAggregate {
  provider: 'minimax' | 'codex';
  model: string;
  workload: WorkloadId;
  runs: number;
  medianTps: number;
  meanTps: number;
  stdevTps: number;
  medianTtftMs: number;
  meanTtftMs: number;
  totalTokens: number;
  totalTimeMs: number;
  error?: string;
}
