import { describe, it, expect, mock, beforeEach, afterEach } from 'bun:test';
import { minimaxProvider } from '../../src/providers/minimax';
import { readFile } from 'node:fs/promises';
import { loadMmxAuth } from '../../src/auth/mmx';
import { parseSseStream } from '../../src/runner/stream';
import { computeMetrics } from '../../src/metrics/compute';
import { createThinkParseState, feedThinkParser } from '../../src/metrics/think-parser';

const FIXTURE_BODY = await readFile('fixtures/sse-minimax.txt', 'utf8');
const THINK_FIXTURE_BODY = await readFile('fixtures/sse-minimax-think.txt', 'utf8');

describe('minimaxProvider.send', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => { originalFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = originalFetch; });

  it('POSTs to {regionBase}/v1/text/chatcompletion_v2 with bearer and streams events', async () => {
    const fakeFetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.minimax.io/v1/text/chatcompletion_v2');
      expect(init?.method).toBe('POST');
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer REDACTED_ACCESS');
      expect(headers.get('content-type')).toBe('application/json');
      const body = JSON.parse(init?.body as string);
      expect(body.model).toBe('MiniMax-M3');
      expect(body.stream).toBe(true);
      expect(body.messages[0].role).toBe('user');
      expect(body.messages[0].content).toBe('hi');
      expect(body.max_tokens).toBe(200);
      return new Response(FIXTURE_BODY, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const auth = { kind: 'subscription' as const, session: await loadMmxAuth('fixtures/auth-mmx.json') };
    const events: unknown[] = [];
    for await (const ev of minimaxProvider.send({ model: 'MiniMax-M3', user: 'hi', maxOutputTokens: 200 }, auth)) {
      events.push(ev);
    }
    expect(events.length).toBe(4);
    expect((events[0] as { type: string }).type).toBe('delta');
    expect((events[3] as { type: string }).type).toBe('done');
  });

  it('uses api.minimaxi.com base when region=cn', async () => {
    let capturedUrl = '';
    const fakeFetch = mock(async (url: string | URL | Request) => {
      capturedUrl = String(url);
      return new Response(FIXTURE_BODY, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const auth = { kind: 'subscription' as const, session: await loadMmxAuth('fixtures/auth-mmx-cn.json') };
    for await (const _ of minimaxProvider.send({ model: 'MiniMax-M3', user: 'hi', maxOutputTokens: 200 }, auth)) {
      void _;
    }
    expect(capturedUrl.startsWith('https://api.minimaxi.com/')).toBe(true);
  });

  it('think fixture yields dual TPS via parseSseStream + metrics', async () => {
    let ttftMs = 0;
    let doneUsage: { outputTokens: number; finalTokens?: number; thinkTokens?: number } | undefined;
    let thinkState = createThinkParseState();
    const t0 = performance.now();

    for await (const ev of parseSseStream(THINK_FIXTURE_BODY)) {
      if (ev.type === 'delta') {
        if (ttftMs === 0) ttftMs = performance.now() - t0;
        thinkState = feedThinkParser(thinkState, ev.text);
      } else if (ev.type === 'done') {
        doneUsage = ev.usage;
      }
    }

    const totalTimeMs = Math.max(ttftMs + 500, 600);
    const metrics = computeMetrics({
      ttftMs: Math.max(ttftMs, 50),
      totalTimeMs,
      thinkText: thinkState.thinkText,
      finalText: thinkState.finalText,
      channelThinkChars: 0,
      channelFinalChars: 0,
      ...(doneUsage !== undefined ? { doneUsage } : {}),
    });

    expect(metrics.thinkTokens).toBeGreaterThan(0);
    expect(metrics.tpsFinal).toBeLessThan(metrics.tpsTotal);
    expect(['think-tags', 'provider']).toContain(metrics.tokenSource);
  });
});
