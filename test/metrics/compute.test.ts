import { describe, it, expect } from 'bun:test';
import { computeMetrics, generationSeconds, isBatchDelivery } from '../../src/metrics/compute';

describe('computeMetrics', () => {
  it('uses provider usage split when available', () => {
    const m = computeMetrics({
      ttftMs: 1000,
      totalTimeMs: 5000,
      doneUsage: { outputTokens: 100, finalTokens: 40, thinkTokens: 60 },
      thinkText: '',
      finalText: '',
      channelThinkChars: 0,
      channelFinalChars: 0,
    });
    expect(m.tokenSource).toBe('provider');
    expect(m.finalTokens).toBe(40);
    expect(m.thinkTokens).toBe(60);
    expect(m.tpsFinal).toBeCloseTo(40 / 4);
    expect(m.tpsTotal).toBeCloseTo(100 / 4);
  });

  it('TPS uses generation window only (Total - TTFT), not wall clock from request start', () => {
    expect(generationSeconds(5000, 1000)).toBe(4);
    const m = computeMetrics({
      ttftMs: 1000,
      totalTimeMs: 5000,
      thinkText: '',
      finalText: 'x'.repeat(200),
      channelThinkChars: 0,
      channelFinalChars: 0,
    });
    expect(m.tpsFinal).toBeCloseTo(m.finalTokens / 4);
  });

  it('returns zero TPS when no generation window after first token', () => {
    const m = computeMetrics({
      ttftMs: 5000,
      totalTimeMs: 5000,
      doneUsage: { outputTokens: 100 },
      thinkText: '',
      finalText: '',
      channelThinkChars: 0,
      channelFinalChars: 0,
    });
    expect(m.tpsFinal).toBe(0);
  });

  it('detects batch delivery when provider tokens exceed streamed estimate in a short window', () => {
    expect(isBatchDelivery(50, 200, 0.7, 200)).toBe(true);
    expect(isBatchDelivery(180, 200, 0.7, 800)).toBe(false);
    expect(isBatchDelivery(50, 200, 2.0, 100)).toBe(false);
  });

  it('uses wall-clock TPS when provider usage is batched (OpenRouter-style)', () => {
    const m = computeMetrics({
      ttftMs: 6200,
      totalTimeMs: 6900,
      doneUsage: { outputTokens: 200, inputTokens: 219 },
      thinkText: '',
      finalText: 'x'.repeat(100),
      channelThinkChars: 0,
      channelFinalChars: 0,
    });
    expect(m.tokenSource).toBe('provider-e2e');
    expect(m.finalTokens).toBe(200);
    expect(m.tpsFinal).toBeCloseTo(200 / 6.9, 0);
  });

  it('falls back to single when only outputTokens', () => {
    const m = computeMetrics({
      ttftMs: 0,
      totalTimeMs: 2000,
      doneUsage: { outputTokens: 50 },
      thinkText: '',
      finalText: '',
      channelThinkChars: 0,
      channelFinalChars: 0,
    });
    expect(m.tokenSource).toBe('single');
    expect(m.thinkTokens).toBe(0);
    expect(m.tpsFinal).toBe(m.tpsTotal);
  });
});
