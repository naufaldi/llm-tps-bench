import type { ProviderId, TokenSource } from '../config/types';
import type { WorkloadId } from '../workloads/types';

export interface BenchResult {
  provider: ProviderId;
  model: string;
  workload: WorkloadId;
  maxTokens: number;
  run: number;
  warmup: boolean;
  ttftMs: number;
  tpsFinal: number;
  tpsTotal: number;
  finalTokens: number;
  thinkTokens: number;
  totalTimeMs: number;
  tokenSource: TokenSource;
  error?: string;
}

export interface BenchAggregate {
  provider: ProviderId;
  model: string;
  workload: WorkloadId;
  maxTokens: number;
  runs: number;
  medianTpsFinal: number;
  medianTpsTotal: number;
  medianTtftMs: number;
  medianFinalTokens: number;
  medianThinkTokens: number;
  medianTotalTimeMs: number;
  tokenSource: TokenSource;
  error?: string;
}
