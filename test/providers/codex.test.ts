import { describe, it, expect, mock, beforeEach, afterEach } from 'bun:test';
import { codexProvider } from '../../src/providers/codex';
import { readFile } from 'node:fs/promises';
import { loadCodexAuth } from '../../src/auth/codex';

const FIXTURE_BODY = await readFile('fixtures/sse-codex.txt', 'utf8');

describe('codexProvider.send', () => {
  let originalFetch: typeof fetch;
  beforeEach(() => { originalFetch = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = originalFetch; });

  it('POSTs to chatgpt.com/backend-api/codex/responses with required headers and parses SSE', async () => {
    const fakeFetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe('https://chatgpt.com/backend-api/codex/responses');
      expect(init?.method).toBe('POST');
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe('Bearer REDACTED_ACCESS');
      expect(headers.get('chatgpt-account-id')).toBe('acc_REDACTED');
      expect(headers.get('content-type')).toBe('application/json');
      const body = JSON.parse(init?.body as string);
      expect(body.model).toBe('gpt-5.5');
      expect(body.stream).toBe(true);
      expect(body.store).toBe(false);
      expect(typeof body.instructions).toBe('string');
      expect(body.input).toEqual([{ role: 'user', content: 'hi' }]);
      return new Response(FIXTURE_BODY, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const auth = { kind: 'subscription' as const, session: await loadCodexAuth('fixtures/auth-codex.json') };
    const events: unknown[] = [];
    for await (const ev of codexProvider.send({ model: 'gpt-5.5', user: 'hi', maxOutputTokens: 200 }, auth)) {
      events.push(ev);
    }
    expect(events.length).toBe(4);
    expect((events[0] as { type: string }).type).toBe('delta');
    expect((events[3] as { type: string }).type).toBe('done');
  });

  it('uses system message as instructions when provided', async () => {
    let capturedBody = '';
    const fakeFetch = mock(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = init?.body as string;
      return new Response(FIXTURE_BODY, { headers: { 'content-type': 'text/event-stream' } });
    });
    globalThis.fetch = fakeFetch as unknown as typeof fetch;

    const auth = { kind: 'subscription' as const, session: await loadCodexAuth('fixtures/auth-codex.json') };
    for await (const _ of codexProvider.send(
      { model: 'gpt-5.5', system: 'You are X.', user: 'hi', maxOutputTokens: 200 },
      auth,
    )) {
      void _;
    }
    const parsed = JSON.parse(capturedBody);
    expect(parsed.instructions).toBe('You are X.');
    expect(parsed.input).toEqual([{ role: 'user', content: 'hi' }]);
  });
});
