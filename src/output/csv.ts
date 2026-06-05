import type { BenchAggregate } from '../runner/types';

const HEADERS = [
  'provider', 'model', 'maxTokens', 'workload',
  'medianTpsFinal', 'medianTpsTotal', 'medianTtftMs',
  'medianFinalTokens', 'medianThinkTokens', 'medianTotalTimeMs',
  'runs', 'tokenSource',
];

function esc(s: string): string {
  return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
}

export function renderCsv(aggregates: BenchAggregate[]): string {
  const lines = [HEADERS.join(',')];
  for (const a of aggregates) {
    lines.push([
      a.provider, a.model, a.maxTokens, a.workload,
      a.medianTpsFinal, a.medianTpsTotal, a.medianTtftMs,
      a.medianFinalTokens, a.medianThinkTokens, a.medianTotalTimeMs,
      a.runs, a.tokenSource,
    ].map((v) => esc(String(v))).join(','));
  }
  return lines.join('\n') + '\n';
}
