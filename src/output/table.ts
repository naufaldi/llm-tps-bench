import type { BenchAggregate } from '../runner/types';
import { collectBenchWarnings, formatWarnings } from '../metrics/warnings';
import type { AdapterKind } from '../config/types';

const LEGEND = [
  '',
  'TPS_final = final answer tokens only (excludes internal reasoning)',
  'TPS_total = all generated tokens (including internal reasoning)',
];

function padRight(s: string, n: number): string {
  return s.length >= n ? s : s + ' '.repeat(n - s.length);
}

function padLeft(s: string, n: number): string {
  return s.length >= n ? s : ' '.repeat(n - s.length) + s;
}

function formatSec(ms: number): string {
  if (ms <= 0 && ms !== 0) return '-';
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatTps(n: number): string {
  return n.toFixed(1);
}

export function renderTable(
  aggregates: BenchAggregate[],
  adapters?: Map<string, AdapterKind>,
): string {
  const sorted = [...aggregates].sort((a, b) => {
    if (a.provider !== b.provider) return a.provider.localeCompare(b.provider);
    if (a.model !== b.model) return a.model.localeCompare(b.model);
    return a.maxTokens - b.maxTokens;
  });

  const multiProvider = new Set(sorted.map((a) => a.provider)).size > 1;
  const lines: string[] = [];

  type Col = { key: string; width: number; align: 'left' | 'right' };
  const cols: Col[] = multiProvider
    ? [
        { key: 'Provider', width: 14, align: 'left' },
        { key: 'Model', width: 14, align: 'left' },
        { key: 'max', width: 5, align: 'right' },
        { key: 'TPS_final', width: 9, align: 'right' },
        { key: 'TPS_total', width: 9, align: 'right' },
        { key: 'TTFT', width: 7, align: 'right' },
        { key: 'FinalTok', width: 8, align: 'right' },
        { key: 'ThinkTok', width: 8, align: 'right' },
        { key: 'Total', width: 8, align: 'right' },
      ]
    : [
        { key: 'Model', width: 14, align: 'left' },
        { key: 'max', width: 5, align: 'right' },
        { key: 'TPS_final', width: 9, align: 'right' },
        { key: 'TPS_total', width: 9, align: 'right' },
        { key: 'TTFT', width: 7, align: 'right' },
        { key: 'FinalTok', width: 8, align: 'right' },
        { key: 'ThinkTok', width: 8, align: 'right' },
        { key: 'Total', width: 8, align: 'right' },
      ];

  const sep = '═'.repeat(cols.reduce((a, c) => a + c.width + 2, 1));

  const formatCell = (text: string, col: Col): string =>
    col.align === 'right' ? padLeft(text, col.width) : padRight(text, col.width);

  lines.push(sep);
  lines.push(cols.map((c) => formatCell(c.key, c)).join('  '));
  lines.push(sep);

  for (const a of sorted) {
    if (a.error) {
      const errCells = multiProvider
        ? [a.provider, a.model, String(a.maxTokens), 'ERR', '-', '-', '-', '-']
        : [a.model, String(a.maxTokens), 'ERR', '-', '-', '-', '-'];
      lines.push(errCells.map((text, i) => formatCell(text, cols[i]!)).join('  '));
      continue;
    }

    const values = multiProvider
      ? [
          a.provider,
          a.model,
          String(a.maxTokens),
          formatTps(a.medianTpsFinal),
          formatTps(a.medianTpsTotal),
          formatSec(a.medianTtftMs),
          String(a.medianFinalTokens),
          String(a.medianThinkTokens),
          formatSec(a.medianTotalTimeMs),
        ]
      : [
          a.model,
          String(a.maxTokens),
          formatTps(a.medianTpsFinal),
          formatTps(a.medianTpsTotal),
          formatSec(a.medianTtftMs),
          String(a.medianFinalTokens),
          String(a.medianThinkTokens),
          formatSec(a.medianTotalTimeMs),
        ];
    lines.push(values.map((text, i) => formatCell(text, cols[i]!)).join('  '));
  }

  lines.push(sep);
  lines.push(...LEGEND);

  if (adapters) {
    lines.push(...formatWarnings(collectBenchWarnings(sorted, adapters)));
  }

  const errors = sorted.filter((a) => a.error);
  if (errors.length > 0) {
    lines.push('', 'Errors:');
    for (const a of errors) {
      lines.push(`  - ${a.provider}/${a.model}/max=${a.maxTokens}: ${a.error}`);
    }
  }

  return lines.join('\n');
}
