import { describe, it, expect } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { parseSseStream, parseSseResponseStream } from '../../src/runner/stream';

describe('parseSseStream', () => {
  it('parses minimax format (data: {...} lines ending with [DONE])', async () => {
    const text = await readFile('fixtures/sse-minimax.txt', 'utf8');
    const events: unknown[] = [];
    for await (const ev of parseSseStream(text)) events.push(ev);
    expect(events.length).toBe(4);
    expect(events[0]).toEqual({ type: 'delta', text: 'Hello' });
    expect(events[1]).toEqual({ type: 'delta', text: ' world' });
    expect(events[2]).toEqual({ type: 'delta', text: '!' });
    expect(events[3]).toEqual({ type: 'done', usage: { outputTokens: 3, inputTokens: 12 } });
  });

  it('parses codex format (event: <name> + data: {...})', async () => {
    const text = await readFile('fixtures/sse-codex.txt', 'utf8');
    const events: unknown[] = [];
    for await (const ev of parseSseStream(text)) events.push(ev);
    expect(events.length).toBe(4);
    expect(events[0]).toEqual({ type: 'delta', text: 'Hi' });
    expect(events[1]).toEqual({ type: 'delta', text: ' there' });
    expect(events[2]).toEqual({ type: 'delta', text: '!' });
    expect(events[3]).toEqual({ type: 'done', usage: { outputTokens: 3, inputTokens: 10 } });
  });

  it('skips events with no delta or done payload', async () => {
    const text = `event: ping\ndata: {"x":1}\n\ndata: {"choices":[{"index":0,"delta":{"content":"x"}}]}\n\n`;
    const events: unknown[] = [];
    for await (const ev of parseSseStream(text)) events.push(ev);
    expect(events.length).toBe(1);
    expect(events[0]).toEqual({ type: 'delta', text: 'x' });
  });

  it('parseSseResponseStream reads incremental body', async () => {
    const text = await readFile('fixtures/sse-minimax.txt', 'utf8');
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(text.slice(0, 40)));
        controller.enqueue(new TextEncoder().encode(text.slice(40)));
        controller.close();
      },
    });
    const events: unknown[] = [];
    for await (const ev of parseSseResponseStream(body)) events.push(ev);
    expect(events.filter((e) => (e as { type: string }).type === 'delta').length).toBe(3);
    expect(events.some((e) => (e as { type: string }).type === 'done')).toBe(true);
  });

  it('yields error event when data: line contains error field', async () => {
    const text = `data: {"error":{"message":"rate limited","code":"rate_limit"}}\n\n`;
    const events: unknown[] = [];
    for await (const ev of parseSseStream(text)) events.push(ev);
    expect(events[0]).toEqual({ type: 'error', message: 'rate limited', code: 'rate_limit' });
  });
});
