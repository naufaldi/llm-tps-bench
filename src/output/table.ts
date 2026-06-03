import type { BenchAggregate } from '../runner/types';
import type { WorkloadId } from '../workloads/types';

const WORKLOAD_ORDER: WorkloadId[] = ['short', 'long', 'code'];
const PROVIDER_ORDER = ['minimax', 'codex'] as const;

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + ' '.repeat(n - s.length);
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + '…';
}

export function renderTable(aggregates: BenchAggregate[]): string {
  const sorted = [...aggregates].sort((a, b) => {
    const pa = PROVIDER_ORDER.indexOf(a.provider);
    const pb = PROVIDER_ORDER.indexOf(b.provider);
    if (pa !== pb) return pa - pb;
    return WORKLOAD_ORDER.indexOf(a.workload) - WORKLOAD_ORDER.indexOf(b.workload);
  });

  const lines: string[] = ['LLM TPS Benchmark', ''];
  const headerCols = ['Provider', 'Model', 'Workload', 'Median TPS', 'Mean (σ)', 'TTFT (ms)', 'Total t (s)', 'Status'];
  const widths = [9, 14, 9, 11, 14, 10, 12, 8];
  const sep = '+' + widths.map((w) => '-'.repeat(w + 2)).join('+') + '+';

  lines.push(sep);
  lines.push('| ' + headerCols.map((c, i) => pad(c, widths[i]!)).join(' | ') + ' |');
  lines.push(sep);

  for (const a of sorted) {
    const status = a.error ? 'ERR' : 'OK';
    const cells = [
      pad(truncate(a.provider, widths[0]!), widths[0]!),
      pad(truncate(a.model, widths[1]!), widths[1]!),
      pad(truncate(a.workload, widths[2]!), widths[2]!),
      pad(a.error ? '-' : a.medianTps.toFixed(1), widths[3]!),
      pad(a.error ? '-' : `${a.meanTps.toFixed(1)} (${a.stdevTps.toFixed(1)})`, widths[4]!),
      pad(a.error ? '-' : a.medianTtftMs.toFixed(0), widths[5]!),
      pad(a.error ? '-' : (a.totalTimeMs / 1000).toFixed(1), widths[6]!),
      pad(status, widths[7]!),
    ];
    lines.push('| ' + cells.join(' | ') + ' |');
  }
  lines.push(sep);

  if (sorted.some((a) => a.error)) {
    lines.push('');
    lines.push('Errors:');
    for (const a of sorted.filter((a) => a.error)) {
      lines.push(`  - ${a.provider}/${a.model}/${a.workload}: ${a.error}`);
    }
  }
  return lines.join('\n');
}
