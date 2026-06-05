import { describe, it, expect, mock, beforeEach, afterEach } from 'bun:test';
import { createOpenAiCompatProvider } from '../../src/providers/openai-compat';
import { BUILTIN_PRESETS } from '../../src/config/presets';
import { readFile } from 'node:fs/promises';
import { parseSseStream } from '../../src/runner/stream';
import { computeMetrics } from '../../src/metrics/compute';
const MINIMAX_FIXTURE = await readFile('fixtures/sse-minimax.txt', 'utf8');

const REASONING_FIXTURE = `data: {"choices":[{"delta":{"content":"answer"}}]}

data: {"choices":[{"delta":{}}],"usage":{"completion_tokens":30,"prompt_tokens":10,"completion_tokens_details":{"reasoning_tokens":12}}}

data: [DONE]
`;

describe('createOpenAiCompatProvider.send', () => {
  const preset = BUILTIN_PRESETS.find((p) => p.id === 'openai')!;
  let originalFetch: typeof fetch;
  let originalKey: string | undefined;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    originalKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = 'sk-test';
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
  });

  it('POSTs to chat/completions and streams fixture events', async () => {
    const fakeFetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.openai.com/v1/chat/completions');
      expect(init?.method).toBe('POST');
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer sk-test');
      const body = JSON.parse(init?.body as string);
      expect(body.stream).toBe(true);
      expect(body.max_tokens).toBe(200);
      return new Response(MINIMAX_FIXTURE, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const provider = createOpenAiCompatProvider(preset);
    const auth = await provider.loadAuth();
    const events: unknown[] = [];
    for await (const ev of provider.send(
      { model: 'gpt-4o-mini', user: 'hi', maxOutputTokens: 200 },
      auth,
    )) {
      events.push(ev);
    }
    expect(events.filter((e) => (e as { type: string }).type === 'delta').length).toBe(3);
    const done = events.find((e) => (e as { type: string }).type === 'done') as {
      usage: { outputTokens: number };
    };
    expect(done.usage.outputTokens).toBe(3);
  });

  it('done.usage with reasoning_tokens drives provider tokenSource metrics', async () => {
    const fakeFetch = mock(async () =>
      new Response(REASONING_FIXTURE, { headers: { 'content-type': 'text/event-stream' } }),
    );
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const provider = createOpenAiCompatProvider(preset);
    const auth = await provider.loadAuth();
    let doneUsage: { outputTokens: number; finalTokens?: number; thinkTokens?: number } | undefined;
    for await (const ev of provider.send(
      { model: 'o3-mini', user: 'hi', maxOutputTokens: 200 },
      auth,
    )) {
      if (ev.type === 'done') doneUsage = ev.usage;
    }
    expect(doneUsage?.thinkTokens).toBe(12);
    expect(doneUsage?.finalTokens).toBe(18);

    const metrics = computeMetrics({
      ttftMs: 100,
      totalTimeMs: 1100,
      thinkText: '',
      finalText: 'answer',
      channelThinkChars: 0,
      channelFinalChars: 0,
      ...(doneUsage !== undefined ? { doneUsage } : {}),
    });
    expect(metrics.thinkTokens).toBe(12);
    expect(metrics.finalTokens).toBe(18);
    expect(metrics.tokenSource).toBe('provider');
    expect(metrics.tpsFinal).toBeLessThan(metrics.tpsTotal);
  });
});

describe('parseSseStream reasoning_tokens', () => {
  it('splits completion_tokens_details.reasoning_tokens on final chunk', async () => {
    const events: unknown[] = [];
    for await (const ev of parseSseStream(REASONING_FIXTURE)) events.push(ev);
    const done = events.find((e) => (e as { type: string }).type === 'done') as {
      usage: { thinkTokens: number; finalTokens: number };
    };
    expect(done.usage.thinkTokens).toBe(12);
    expect(done.usage.finalTokens).toBe(18);
  });
});
