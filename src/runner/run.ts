import type { Provider, AuthSession, ProviderRequest, SseEvent } from '../providers/types';
import type { Workload } from '../workloads/types';
import type { BenchResult } from './types';
import { perf } from '../utils/time';
import { appendEntry } from '../history/store';
import type { HistoryEntry } from '../history/types';

export interface RunOptions {
  runs: number;
  warmup: boolean;
}

export async function runOne(
  provider: Provider,
  workload: Workload,
  model: string,
  options: RunOptions,
): Promise<BenchResult[]> {
  const auth = await provider.loadAuth();
  const results: BenchResult[] = [];
  const totalCalls = (options.warmup ? 1 : 0) + options.runs;

  for (let i = 0; i < totalCalls; i++) {
    const isWarmup = options.warmup && i === 0;
    const run = options.warmup ? (isWarmup ? 0 : i) : i + 1;
    const result = await runSingle(provider, workload, model, auth, run, isWarmup);
    results.push(result);
    if (result.error && isWarmup) break;
  }

  return results;
}

async function runSingle(
  provider: Provider,
  workload: Workload,
  model: string,
  auth: AuthSession,
  run: number,
  warmup: boolean,
): Promise<BenchResult> {
  const messages = workload.buildMessages();
  const request: ProviderRequest = {
    model,
    user: messages.user,
    maxOutputTokens: workload.maxOutputTokens,
    ...(messages.system !== undefined ? { system: messages.system } : {}),
  };
  const t0 = perf();
  let ttftMs = 0;
  let totalTokens = 0;
  let error: string | undefined;

  try {
    for await (const ev of provider.send(request, auth)) {
      if (ev.type === 'delta') {
        if (ttftMs === 0) ttftMs = perf() - t0;
      } else if (ev.type === 'done') {
        totalTokens = ev.usage.outputTokens;
      } else if (ev.type === 'error') {
        error = ev.message;
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const totalTimeMs = perf() - t0;
  const streamingMs = totalTimeMs - ttftMs;
  const tps = streamingMs > 0 && totalTokens > 0 ? (totalTokens / streamingMs) * 1000 : 0;

  // Append to history (skip warmup and error rows). Failures here should not
  // affect the bench result — log and move on.
  if (!warmup && !error) {
    try {
      const entry: HistoryEntry = {
        ts: new Date().toISOString(),
        provider: provider.id,
        model,
        workload: workload.id,
        run,
        warmup,
        ttftMs,
        tps,
        totalTokens,
        totalTimeMs,
        ...(auth.region ? { region: auth.region } : {}),
      };
      await appendEntry(entry);
    } catch {
      // ignore history errors
    }
  }

  return {
    provider: provider.id,
    model,
    workload: workload.id,
    run,
    warmup,
    ttftMs,
    tps,
    totalTokens,
    totalTimeMs,
    ...(error ? { error } : {}),
  };
}

// Allow import as type-only — keep the side-effect imports referenced
export type { ProviderRequest, SseEvent };
