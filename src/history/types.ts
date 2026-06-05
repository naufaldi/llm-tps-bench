import type { AdapterKind, ProviderId, TokenSource } from '../config/types';
import type { WorkloadId } from '../workloads/types';

export interface HistoryEntry {
  ts: string;
  provider: ProviderId;
  adapter: AdapterKind;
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
  region?: string;
}
