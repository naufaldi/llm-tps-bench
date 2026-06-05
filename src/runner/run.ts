import type { Provider, AuthContext, ProviderRequest, SseEvent } from '../providers/types';
import type { Workload } from '../workloads/types';
import type { BenchResult } from './types';
import { perf } from '../utils/time';
import { appendEntry } from '../history/store';
import type { HistoryEntry } from '../history/types';
import { createThinkParseState, feedThinkParser } from '../metrics/think-parser';
import { computeMetrics } from '../metrics/compute';

export interface RunOptions {
  runs: number;
  warmup: boolean;
  maxTokens: number;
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
    const result = await runSingle(provider, workload, model, auth, run, isWarmup, options.maxTokens);
    results.push(result);
    if (result.error && isWarmup) break;
  }

  return results;
}

async function runSingle(
  provider: Provider,
  workload: Workload,
  model: string,
  auth: AuthContext,
  run: number,
  warmup: boolean,
  maxTokens: number,
): Promise<BenchResult> {
  const messages = workload.buildMessages();
  const request: ProviderRequest = {
    model,
    user: messages.user,
    maxOutputTokens: maxTokens,
    ...(messages.system !== undefined ? { system: messages.system } : {}),
  };
  const t0 = perf();
  let ttftMs = 0;
  let doneUsage: Extract<SseEvent, { type: 'done' }>['usage'] | undefined;
  let error: string | undefined;
  let thinkState = createThinkParseState();
  let channelThinkChars = 0;
  let channelFinalChars = 0;

  try {
    for await (const ev of provider.send(request, auth)) {
      if (ev.type === 'delta') {
        if (ttftMs === 0) ttftMs = perf() - t0;
        if (ev.channel === 'think') channelThinkChars += ev.text.length;
        else if (ev.channel === 'final') channelFinalChars += ev.text.length;
        else thinkState = feedThinkParser(thinkState, ev.text);
      } else if (ev.type === 'done') {
        doneUsage = ev.usage;
      } else if (ev.type === 'error') {
        error = ev.message;
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const totalTimeMs = perf() - t0;
  const metrics = computeMetrics({
    ttftMs,
    totalTimeMs,
    thinkText: thinkState.thinkText,
    finalText: thinkState.finalText,
    channelThinkChars,
    channelFinalChars,
    ...(doneUsage !== undefined ? { doneUsage } : {}),
  });

  if (!warmup && !error) {
    try {
      const region = auth.kind === 'subscription' ? auth.session.region : undefined;
      const entry: HistoryEntry = {
        ts: new Date().toISOString(),
        provider: provider.id,
        adapter: provider.adapter,
        model,
        workload: workload.id,
        maxTokens,
        run,
        warmup,
        ttftMs,
        tpsFinal: metrics.tpsFinal,
        tpsTotal: metrics.tpsTotal,
        finalTokens: metrics.finalTokens,
        thinkTokens: metrics.thinkTokens,
        totalTimeMs,
        tokenSource: metrics.tokenSource,
        ...(region ? { region } : {}),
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
    maxTokens,
    run,
    warmup,
    ttftMs,
    tpsFinal: metrics.tpsFinal,
    tpsTotal: metrics.tpsTotal,
    finalTokens: metrics.finalTokens,
    thinkTokens: metrics.thinkTokens,
    totalTimeMs,
    tokenSource: metrics.tokenSource,
    ...(error ? { error } : {}),
  };
}

export type { ProviderRequest, SseEvent };
