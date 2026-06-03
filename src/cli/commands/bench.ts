import { runSuite, type SuiteProvider } from '../../runner/suite';
import { renderTable } from '../../output/table';
import type { Provider } from '../../providers/types';
import type { WorkloadId } from '../../workloads/types';
import type { BenchAggregate } from '../../runner/types';

export type OutputFormat = 'table' | 'json' | 'csv' | 'markdown';

export interface BenchCommandOptions {
  providers: Provider[];
  workloads: WorkloadId[];
  runs: number;
  warmup: boolean;
  output: OutputFormat;
  outFile?: string;
}

export async function runBench(opts: BenchCommandOptions): Promise<{ exitCode: number; aggregates: BenchAggregate[] }> {
  const suites: SuiteProvider[] = opts.providers.map((p) => ({ provider: p, workloads: opts.workloads }));
  const aggregates = await runSuite(suites, { runs: opts.runs, warmup: opts.warmup });

  const rendered = renderTable(aggregates);
  if (opts.outFile) await Bun.write(opts.outFile, rendered);
  else console.log(rendered);

  const exitCode = aggregates.some((a) => a.error) ? 2 : 0;
  return { exitCode, aggregates };
}
