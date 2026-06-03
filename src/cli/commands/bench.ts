import { runSuite, type SuiteProvider } from '../../runner/suite';
import { renderTable } from '../../output/table';
import { renderJson } from '../../output/json';
import { renderCsv } from '../../output/csv';
import { renderMarkdown } from '../../output/markdown';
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

  let rendered: string;
  switch (opts.output) {
    case 'json': rendered = renderJson(aggregates); break;
    case 'csv': rendered = renderCsv(aggregates); break;
    case 'markdown': rendered = renderMarkdown(aggregates); break;
    case 'table':
    default: rendered = renderTable(aggregates);
  }

  if (opts.outFile) await Bun.write(opts.outFile, rendered);
  else console.log(rendered);

  return { exitCode: aggregates.some((a) => a.error) ? 2 : 0, aggregates };
}
