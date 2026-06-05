import { runSuite, type SuiteProvider } from '../../runner/suite';
import { renderTable } from '../../output/table';
import { renderJson } from '../../output/json';
import { renderCsv } from '../../output/csv';
import { renderMarkdown } from '../../output/markdown';
import type { Provider } from '../../providers/types';
import type { WorkloadId } from '../../workloads/types';
import type { BenchAggregate } from '../../runner/types';
import {
  collectBenchWarnings,
  formatWarnings,
  hasBlockingWarnings,
} from '../../metrics/warnings';

export type OutputFormat = 'table' | 'json' | 'csv' | 'markdown';

export interface BenchCommandOptions {
  providers: Provider[];
  workload: WorkloadId;
  maxTokensList: number[];
  runs: number;
  warmup: boolean;
  output: OutputFormat;
  outFile?: string;
  verbose?: boolean;
}

export async function runBench(opts: BenchCommandOptions): Promise<{ exitCode: number; aggregates: BenchAggregate[] }> {
  const suites: SuiteProvider[] = opts.providers.map((p) => ({
    provider: p,
    workload: opts.workload,
    maxTokensList: opts.maxTokensList,
  }));
  const aggregates = await runSuite(suites, { runs: opts.runs, warmup: opts.warmup });

  const adapterByProvider = new Map(opts.providers.map((p) => [p.id, p.adapter]));
  const warnings = collectBenchWarnings(aggregates, adapterByProvider);
  for (const line of formatWarnings(warnings)) {
    console.error(line);
  }

  if (opts.verbose) {
    for (const a of aggregates) {
      console.error(
        `[verbose] ${a.provider} ${a.model} max=${a.maxTokens} runs=${a.runs} ` +
          `TPS_final=${a.medianTpsFinal.toFixed(1)} TPS_total=${a.medianTpsTotal.toFixed(1)}`,
      );
    }
  }

  let rendered: string;
  switch (opts.output) {
    case 'json': rendered = renderJson(aggregates); break;
    case 'csv': rendered = renderCsv(aggregates); break;
    case 'markdown': rendered = renderMarkdown(aggregates); break;
    case 'table':
    default: rendered = renderTable(aggregates, adapterByProvider);
  }

  if (opts.outFile) await Bun.write(opts.outFile, rendered);
  else console.log(rendered);

  let exitCode = 0;
  if (aggregates.some((a) => a.error)) exitCode = 2;
  else if (hasBlockingWarnings(warnings)) exitCode = 2;

  return { exitCode, aggregates };
}
