import type { BenchAggregate } from '../runner/types';

const HEADERS = ['Provider', 'Model', 'Workload', 'Median TPS', 'Mean (σ)', 'TTFT (ms)', 'Total t (s)', 'Status'];

function row(cells: string[]): string { return '| ' + cells.join(' | ') + ' |'; }

export function renderMarkdown(aggregates: BenchAggregate[]): string {
  const lines: string[] = [];
  lines.push(row(HEADERS));
  lines.push(row(HEADERS.map(() => '---')));
  for (const a of aggregates) {
    const status = a.error ? 'ERR' : 'OK';
    lines.push(row([
      a.provider, a.model, a.workload,
      a.error ? '-' : a.medianTps.toFixed(1),
      a.error ? '-' : `${a.meanTps.toFixed(1)} (${a.stdevTps.toFixed(1)})`,
      a.error ? '-' : a.medianTtftMs.toFixed(0),
      a.error ? '-' : (a.totalTimeMs / 1000).toFixed(1),
      status,
    ]));
  }
  return lines.join('\n');
}
