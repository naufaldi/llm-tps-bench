import type { BenchAggregate } from '../runner/types';

const COLUMNS = [
  'provider', 'model', 'workload', 'runs',
  'medianTps', 'meanTps', 'stdevTps',
  'medianTtftMs', 'meanTtftMs',
  'totalTokens', 'totalTimeMs',
] as const;

function escape(v: string | number): string {
  const s = String(v);
  if (/[,"\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function renderCsv(aggregates: BenchAggregate[]): string {
  const header = COLUMNS.join(',');
  const rows = aggregates.map((a) =>
    COLUMNS.map((col) => escape(a[col as keyof BenchAggregate] as string | number)).join(','),
  );
  return [header, ...rows].join('\n');
}
