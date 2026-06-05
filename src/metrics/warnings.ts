import type { AdapterKind } from '../config/types';
import type { BenchAggregate } from '../runner/types';

export type BenchWarningSeverity = 'warn' | 'error';

export interface BenchWarning {
  severity: BenchWarningSeverity;
  provider: string;
  maxTokens: number;
  message: string;
}

const CURSOR_MAX_IGNORED =
  'Cursor SDK does not enforce --max-tokens; the max column is informational only.';

export function cursorMaxTokensUnsupported(): BenchWarning {
  return {
    severity: 'error',
    provider: 'cursor',
    maxTokens: 0,
    message: CURSOR_MAX_IGNORED,
  };
}

export function collectAggregateWarnings(
  agg: BenchAggregate,
  adapter: AdapterKind,
): BenchWarning[] {
  if (agg.error) return [];

  const warnings: BenchWarning[] = [];
  const outputTokens = agg.medianFinalTokens + agg.medianThinkTokens;

  if (adapter === 'cursor-sdk') {
    if (outputTokens > agg.maxTokens * 1.15) {
      warnings.push({
        severity: 'error',
        provider: agg.provider,
        maxTokens: agg.maxTokens,
        message:
          `--max-tokens ${agg.maxTokens} was not enforced (output ~${outputTokens} tokens). ` +
          'Do not compare TPS across max values for Cursor.',
      });
    }
  }

  if (
    agg.medianFinalTokens < Math.max(10, agg.maxTokens * 0.05) &&
    agg.medianThinkTokens > agg.maxTokens * 0.3
  ) {
    warnings.push({
      severity: 'warn',
      provider: agg.provider,
      maxTokens: agg.maxTokens,
      message:
        `Token cap exhausted during reasoning (${agg.medianThinkTokens} think, ` +
        `${agg.medianFinalTokens} final). TPS_final is misleading for this row.`,
    });
  }

  if (agg.medianTpsFinal < 1 && agg.medianTpsTotal > 10) {
    warnings.push({
      severity: 'warn',
      provider: agg.provider,
      maxTokens: agg.maxTokens,
      message:
        'TPS_final is near zero while TPS_total is high — read ThinkTok and TPS_total, not TPS_final alone.',
    });
  }

  return warnings;
}

export function collectBenchWarnings(
  aggregates: BenchAggregate[],
  adapters: Map<string, AdapterKind>,
): BenchWarning[] {
  const out: BenchWarning[] = [];
  const hasCursor = [...adapters.values()].includes('cursor-sdk');
  if (hasCursor) {
    out.push(cursorMaxTokensUnsupported());
  }

  for (const agg of aggregates) {
    const adapter = adapters.get(agg.provider);
    if (!adapter) continue;
    out.push(...collectAggregateWarnings(agg, adapter));
  }
  return out;
}

export function formatWarnings(warnings: BenchWarning[]): string[] {
  if (warnings.length === 0) return [];
  const lines = ['', 'Warnings:'];
  for (const w of warnings) {
    const tag = w.severity === 'error' ? 'ERROR' : 'WARN';
    const scope =
      w.maxTokens > 0 ? `${w.provider}/max=${w.maxTokens}` : w.provider;
    lines.push(`  [${tag}] ${scope}: ${w.message}`);
  }
  return lines;
}

export function hasBlockingWarnings(warnings: BenchWarning[]): boolean {
  return warnings.some((w) => w.severity === 'error');
}
