import { readEntries, type ReadFilter } from '../../history/store';
import { median } from '../../runner/aggregate';
import type { HistoryEntry } from '../../history/types';

export interface HistoryCommandOptions {
  last: number;
  provider?: string;
  since?: string;
  trend: boolean;
}

export interface TrendBucket {
  day: string;
  provider: string;
  model: string;
  workload: string;
  medianTpsFinal: number;
  medianTpsTotal: number;
  meanTtftMs: number;
  count: number;
}

export function computeTrend(entries: HistoryEntry[]): TrendBucket[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const e of entries) {
    if (e.warmup || e.tpsFinal <= 0) continue;
    const day = e.ts.slice(0, 10);
    const key = `${e.provider}|${e.model}|${e.workload}|${day}`;
    const arr = groups.get(key) ?? [];
    arr.push(e);
    groups.set(key, arr);
  }
  const out: TrendBucket[] = [];
  for (const [key, items] of groups) {
    const [provider, model, workload, day] = key.split('|') as [string, string, string, string];
    out.push({
      day,
      provider,
      model,
      workload,
      medianTpsFinal: median(items.map((i) => i.tpsFinal)),
      medianTpsTotal: median(items.map((i) => i.tpsTotal)),
      meanTtftMs: items.reduce((s, i) => s + i.ttftMs, 0) / items.length,
      count: items.length,
    });
  }
  out.sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.provider.localeCompare(b.provider) ||
      a.workload.localeCompare(b.workload),
  );
  return out;
}

export function parseDuration(s: string): number {
  const m = /^(\d+)([dhms])$/.exec(s);
  if (!m) throw new Error(`Invalid duration: ${s} (use Nd, Nh, Nm, Ns)`);
  const n = Number(m[1]);
  switch (m[2]) {
    case 'd':
      return n * 24 * 60 * 60 * 1000;
    case 'h':
      return n * 60 * 60 * 1000;
    case 'm':
      return n * 60 * 1000;
    case 's':
      return n * 1000;
    default:
      return 0;
  }
}

export async function runHistory(opts: HistoryCommandOptions): Promise<{ exitCode: number }> {
  const filter: ReadFilter = { last: opts.last };
  if (opts.provider) filter.provider = opts.provider;
  if (opts.since) filter.sinceMs = Date.now() - parseDuration(opts.since);
  const entries = await readEntries(filter);

  const rendered = opts.trend
    ? bucketsToText(computeTrend(entries))
    : entriesToText(entries);

  console.log(rendered);
  return { exitCode: 0 };
}

function entriesToText(entries: HistoryEntry[]): string {
  if (entries.length === 0) return 'No history yet.';
  const lines = ['History (most recent last):', ''];
  for (const e of entries) {
    lines.push(
      `${e.ts}  ${e.provider}/${e.model}/${e.workload}  max=${e.maxTokens}  run=${e.run}${e.warmup ? ' (warmup)' : ''}  ttft=${e.ttftMs.toFixed(0)}ms  tpsFinal=${e.tpsFinal.toFixed(1)}  tpsTotal=${e.tpsTotal.toFixed(1)}  think=${e.thinkTokens}`,
    );
  }
  return lines.join('\n');
}

function bucketsToText(buckets: TrendBucket[]): string {
  if (buckets.length === 0) return 'No trend data.';
  const lines = ['Trend (per-day medians):', ''];
  for (const b of buckets) {
    lines.push(
      `${b.day}  ${b.provider}/${b.model}/${b.workload}  medianTpsFinal=${b.medianTpsFinal.toFixed(1)}  medianTpsTotal=${b.medianTpsTotal.toFixed(1)}  meanTtft=${b.meanTtftMs.toFixed(0)}ms  n=${b.count}`,
    );
  }
  return lines.join('\n');
}
