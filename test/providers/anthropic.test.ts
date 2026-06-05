import { describe, it, expect, mock, beforeEach, afterEach } from 'bun:test';
import { createAnthropicProvider } from '../../src/providers/anthropic';
import { BUILTIN_PRESETS } from '../../src/config/presets';

const ANTHROPIC_FIXTURE = `event: content_block_delta
data: {"type":"content_block_delta","delta":{"type":"thinking_delta","text":"reason "}}

event: content_block_delta
data: {"type":"content_block_delta","delta":{"type":"thinking_delta","text":"step"}}

event: content_block_delta
data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello "}}

event: content_block_delta
data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"world"}}

event: message_delta
data: {"type":"message_delta","usage":{"output_tokens":25}}
`;

describe('createAnthropicProvider.send', () => {
  const preset = BUILTIN_PRESETS.find((p) => p.id === 'anthropic')!;
  let originalFetch: typeof fetch;
  let originalKey: string | undefined;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    originalKey = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test';
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = originalKey;
  });

  it('maps thinking_delta to think channel and text_delta to final', async () => {
    const fakeFetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://api.anthropic.com/v1/messages');
      expect(init?.method).toBe('POST');
      const headers = new Headers(init?.headers);
      expect(headers.get('x-api-key')).toBe('sk-ant-test');
      const body = JSON.parse(init?.body as string);
      expect(body.stream).toBe(true);
      expect(body.max_tokens).toBe(200);
      return new Response(ANTHROPIC_FIXTURE, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const provider = createAnthropicProvider(preset);
    const auth = await provider.loadAuth();
    const events: unknown[] = [];
    for await (const ev of provider.send(
      { model: 'claude-sonnet-4-20250514', user: 'hi', maxOutputTokens: 200 },
      auth,
    )) {
      events.push(ev);
    }
    const deltas = events.filter((e) => (e as { type: string }).type === 'delta');
    expect(deltas).toEqual([
      { type: 'delta', text: 'reason ', channel: 'think' },
      { type: 'delta', text: 'step', channel: 'think' },
      { type: 'delta', text: 'Hello ', channel: 'final' },
      { type: 'delta', text: 'world', channel: 'final' },
    ]);
    const done = events.find((e) => (e as { type: string }).type === 'done') as {
      usage: { outputTokens: number };
    };
    expect(done.usage.outputTokens).toBe(25);
  });
});
