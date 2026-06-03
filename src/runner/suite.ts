import type { Provider } from '../providers/types';
import type { WorkloadId } from '../workloads/types';
import { getWorkload } from '../workloads';
import { runOne } from './run';
import { aggregate } from './aggregate';
import type { BenchAggregate, BenchResult } from './types';

export interface SuiteProvider {
  provider: Provider;
  workloads: WorkloadId[];
}

export interface SuiteOptions {
  runs: number;
  warmup: boolean;
}

export async function runSuite(providers: SuiteProvider[], options: SuiteOptions): Promise<BenchAggregate[]> {
  const out: BenchAggregate[] = [];
  for (const sp of providers) {
    for (const workloadId of sp.workloads) {
      const workload = getWorkload(workloadId);
      let results: BenchResult[];
      try {
        results = await runOne(sp.provider, workload, sp.provider.defaultModel, options);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        out.push({
          provider: sp.provider.id, model: sp.provider.defaultModel, workload: workloadId,
          runs: 0, medianTps: 0, meanTps: 0, stdevTps: 0,
          medianTtftMs: 0, meanTtftMs: 0, totalTokens: 0, totalTimeMs: 0,
          error: message,
        });
        continue;
      }
      out.push(aggregate(results));
    }
  }
  return out;
}
