import type { Provider } from '../providers/types';
import type { WorkloadId } from '../workloads/types';
import { getWorkload } from '../workloads';
import { runOne } from './run';
import { aggregate } from './aggregate';
import type { BenchAggregate } from './types';

export interface SuiteProvider {
  provider: Provider;
  workload: WorkloadId;
  maxTokensList: number[];
}

export interface SuiteOptions {
  runs: number;
  warmup: boolean;
}

export async function runSuite(providers: SuiteProvider[], options: SuiteOptions): Promise<BenchAggregate[]> {
  const out: BenchAggregate[] = [];
  for (const sp of providers) {
    const workload = getWorkload(sp.workload);
    for (const maxTokens of sp.maxTokensList) {
      let results;
      try {
        results = await runOne(sp.provider, workload, sp.provider.defaultModel, {
          ...options,
          maxTokens,
        });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        out.push({
          provider: sp.provider.id,
          model: sp.provider.defaultModel,
          workload: sp.workload,
          maxTokens,
          runs: 0,
          medianTpsFinal: 0,
          medianTpsTotal: 0,
          medianTtftMs: 0,
          medianFinalTokens: 0,
          medianThinkTokens: 0,
          medianTotalTimeMs: 0,
          tokenSource: 'single',
          error: message,
        });
        continue;
      }
      out.push(aggregate(results));
    }
  }
  return out;
}
