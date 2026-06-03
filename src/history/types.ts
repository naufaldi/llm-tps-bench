import type { ProviderId } from '../providers/types';
import type { WorkloadId } from '../workloads/types';

export interface HistoryEntry {
  ts: string;
  provider: ProviderId;
  model: string;
  workload: WorkloadId;
  run: number;
  warmup: boolean;
  ttftMs: number;
  tps: number;
  totalTokens: number;
  totalTimeMs: number;
  region?: string;
}
