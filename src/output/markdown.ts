import type { BenchAggregate } from '../runner/types';

const HEADERS = [
  'Model', 'max', 'TPS_final', 'TPS_total', 'TTFT', 'FinalTok', 'ThinkTok', 'Total',
];

function formatSec(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`;
}

export function renderMarkdown(aggregates: BenchAggregate[]): string {
  const lines: string[] = [
    '| ' + HEADERS.join(' | ') + ' |',
    '| ' + HEADERS.map(() => '---').join(' | ') + ' |',
  ];
  for (const a of aggregates) {
    if (a.error) {
      lines.push(`| ${a.model} | ${a.maxTokens} | ERR | - | - | - | - | ${a.error} |`);
      continue;
    }
    lines.push(
      '| ' + [
        a.model,
        a.maxTokens,
        a.medianTpsFinal.toFixed(1),
        a.medianTpsTotal.toFixed(1),
        formatSec(a.medianTtftMs),
        a.medianFinalTokens,
        a.medianThinkTokens,
        formatSec(a.medianTotalTimeMs),
      ].join(' | ') + ' |',
    );
  }
  lines.push(
    '',
    'TPS_final = final answer tokens only (excludes internal reasoning)',
    'TPS_total = all generated tokens (including internal reasoning)',
  );
  return lines.join('\n');
}
