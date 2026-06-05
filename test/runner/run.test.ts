import { describe, it, expect } from 'bun:test';
import { runOne } from '../../src/runner/run';
import type { Provider, SseEvent, AuthContext } from '../../src/providers/types';
import { parseSseStream } from '../../src/runner/stream';
import { readFile } from 'node:fs/promises';
import type { Workload } from '../../src/workloads/types';

const dummyAuth: AuthContext = { kind: 'subscription', session: { accessToken: 't', raw: {} } };

function makeProvider(stream: AsyncIterable<SseEvent>): Provider {
  return {
    id: 'minimax-plan',
    adapter: 'subscription-oauth',
    displayName: 'minimax',
    defaultModel: 'MiniMax-M3',
    availableModels: ['MiniMax-M3'],
    available: async () => true,
    loadAuth: async () => dummyAuth,
    refreshAuth: async (s) => s,
    send: async function* () { for await (const ev of stream) yield ev; },
  };
}

const dummyWorkload: Workload = {
  id: 'long', description: 'test', maxOutputTokens: 1500,
  buildMessages: () => ({ user: 'hi' }),
};

async function streamFromFile(path: string): Promise<AsyncIterable<SseEvent>> {
  return parseSseStream(await readFile(path, 'utf8'));
}

describe('runOne', () => {
  it('does 1 warmup + N measured runs', async () => {
    const provider = makeProvider(await streamFromFile('fixtures/sse-minimax.txt'));
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 3, warmup: true, maxTokens: 500 });
    expect(results.length).toBe(4);
    expect(results[0]!.warmup).toBe(true);
    expect(results.slice(1).every((r) => !r.warmup)).toBe(true);
  });

  it('records ttft, dual TPS, and provider token counts', async () => {
    const provider = makeProvider(await streamFromFile('fixtures/sse-minimax.txt'));
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 1, warmup: false, maxTokens: 200 });
    const r = results[0]!;
    expect(r.ttftMs).toBeGreaterThan(0);
    expect(r.finalTokens).toBe(3);
    expect(r.thinkTokens).toBe(0);
    expect(r.tpsFinal).toBe(r.tpsTotal);
    expect(r.maxTokens).toBe(200);
  });

  it('captures error from stream and continues next run', async () => {
    let emitted = false;
    const provider: Provider = {
      id: 'minimax-plan',
      adapter: 'subscription-oauth',
      displayName: 'minimax',
      defaultModel: 'MiniMax-M3',
      availableModels: ['MiniMax-M3'],
      available: async () => true,
      loadAuth: async () => dummyAuth,
      send: async function* () {
        if (!emitted) {
          emitted = true;
          yield { type: 'error', message: 'boom' };
        } else {
          yield { type: 'delta', text: 'ok' };
          yield { type: 'done', usage: { outputTokens: 1 } };
        }
      },
    };
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 2, warmup: false, maxTokens: 200 });
    expect(results[0]!.error).toBe('boom');
    expect(results[1]!.tpsFinal).toBeGreaterThan(0);
  });
});
