import type { SseEvent } from '../providers/types';
import type { TokenSource } from '../config/types';
import { estimateTokens } from './think-parser';

export interface MetricsInput {
  ttftMs: number;
  totalTimeMs: number;
  doneUsage?: Extract<SseEvent, { type: 'done' }>['usage'];
  thinkText: string;
  finalText: string;
  channelThinkChars: number;
  channelFinalChars: number;
}

export interface ComputedMetrics {
  tpsFinal: number;
  tpsTotal: number;
  finalTokens: number;
  thinkTokens: number;
  tokenSource: TokenSource;
}

/** Generation-phase seconds: first output token → stream end (TTFT excluded from TPS). */
export function generationSeconds(totalTimeMs: number, ttftMs: number): number {
  return (totalTimeMs - ttftMs) / 1000;
}

function streamedTokenCounts(input: MetricsInput): {
  finalTokens: number;
  thinkTokens: number;
} {
  if (input.channelThinkChars > 0 || input.channelFinalChars > 0) {
    return {
      thinkTokens: estimateTokens('x'.repeat(input.channelThinkChars)),
      finalTokens: estimateTokens('x'.repeat(input.channelFinalChars)),
    };
  }
  return {
    thinkTokens: estimateTokens(input.thinkText),
    finalTokens: estimateTokens(input.finalText),
  };
}

/**
 * Provider reported many more tokens than arrived incrementally on the wire,
 * and the client-side generation window is very short (batched SSE tail).
 */
export function isBatchDelivery(
  streamedTotal: number,
  providerOutputTokens: number,
  streamingSec: number,
  streamedChars: number,
): boolean {
  const fillRatio = streamedChars / Math.max(providerOutputTokens * 4, 1);
  return (
    streamedTotal > 0 &&
    streamingSec > 0 &&
    streamingSec < 1.0 &&
    providerOutputTokens > streamedTotal * 1.25 &&
    fillRatio < 0.35
  );
}

function streamedCharCount(input: MetricsInput): number {
  return (
    input.thinkText.length +
    input.finalText.length +
    input.channelThinkChars +
    input.channelFinalChars
  );
}

function tpsFromTokens(tokens: number, seconds: number): number {
  if (seconds <= 0) return 0;
  return tokens / seconds;
}

function providerE2eMetrics(
  finalTokens: number,
  thinkTokens: number,
  wallSec: number,
): ComputedMetrics {
  const outputTotal = finalTokens + thinkTokens;
  return {
    finalTokens,
    thinkTokens,
    tpsFinal: tpsFromTokens(finalTokens, wallSec),
    tpsTotal: tpsFromTokens(outputTotal, wallSec),
    tokenSource: 'provider-e2e',
  };
}

export function computeMetrics(input: MetricsInput): ComputedMetrics {
  const streamingSec = generationSeconds(input.totalTimeMs, input.ttftMs);
  const wallSec = input.totalTimeMs / 1000;
  const zero: ComputedMetrics = {
    tpsFinal: 0,
    tpsTotal: 0,
    finalTokens: 0,
    thinkTokens: 0,
    tokenSource: 'single',
  };
  if (input.totalTimeMs <= 0) return zero;

  const streamed = streamedTokenCounts(input);
  const streamedTotal = streamed.finalTokens + streamed.thinkTokens;
  const streamedChars = streamedCharCount(input);
  const usage = input.doneUsage;
  const outputTokens = usage?.outputTokens ?? 0;

  if (
    outputTokens > 0 &&
    isBatchDelivery(streamedTotal, outputTokens, streamingSec, streamedChars)
  ) {
    return providerE2eMetrics(outputTokens, 0, wallSec);
  }

  if (usage?.finalTokens !== undefined && usage.thinkTokens !== undefined) {
    const finalTokens = usage.finalTokens;
    const thinkTokens = usage.thinkTokens;
    const outputTotal = finalTokens + thinkTokens;
    if (isBatchDelivery(streamedTotal, outputTotal, streamingSec, streamedChars)) {
      return providerE2eMetrics(finalTokens, thinkTokens, wallSec);
    }
    if (streamingSec <= 0) return { ...zero, finalTokens, thinkTokens, tokenSource: 'provider' };
    return {
      finalTokens,
      thinkTokens,
      tpsFinal: tpsFromTokens(finalTokens, streamingSec),
      tpsTotal: tpsFromTokens(outputTotal, streamingSec),
      tokenSource: 'provider',
    };
  }

  if (streamedTotal > 0 && (input.channelThinkChars > 0 || input.channelFinalChars > 0)) {
    if (streamingSec <= 0) return { ...zero, ...streamed, tokenSource: 'channel' };
    return {
      ...streamed,
      tpsFinal: tpsFromTokens(streamed.finalTokens, streamingSec),
      tpsTotal: tpsFromTokens(streamedTotal, streamingSec),
      tokenSource: 'channel',
    };
  }

  if (input.thinkText.length > 0 || input.finalText.length > 0) {
    if (streamingSec <= 0) return { ...zero, ...streamed, tokenSource: 'think-tags' };
    return {
      ...streamed,
      tpsFinal: tpsFromTokens(streamed.finalTokens, streamingSec),
      tpsTotal: tpsFromTokens(streamedTotal, streamingSec),
      tokenSource: 'think-tags',
    };
  }

  const finalTokens = outputTokens > 0 ? outputTokens : streamed.finalTokens;
  if (streamingSec <= 0) return { ...zero, finalTokens, thinkTokens: 0, tokenSource: 'single' };
  return {
    finalTokens,
    thinkTokens: 0,
    tpsFinal: tpsFromTokens(finalTokens, streamingSec),
    tpsTotal: tpsFromTokens(finalTokens, streamingSec),
    tokenSource: 'single',
  };
}
