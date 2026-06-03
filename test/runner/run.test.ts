import { describe, it, expect } from 'bun:test';
import { runOne } from '../../src/runner/run';
import type { Provider, SseEvent, AuthSession } from '../../src/providers/types';
import { parseSseStream } from '../../src/runner/stream';
import { readFile } from 'node:fs/promises';
import type { Workload } from '../../src/workloads/types';

const dummyAuth: AuthSession = { accessToken: 't', raw: {} };

function makeProvider(stream: AsyncIterable<SseEvent>): Provider {
  return {
    id: 'minimax', displayName: 'minimax', defaultModel: 'MiniMax-M3',
    availableModels: ['MiniMax-M3'],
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
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 3, warmup: true });
    expect(results.length).toBe(4);
    expect(results[0]!.warmup).toBe(true);
    expect(results[0]!.run).toBe(0);
    expect(results.slice(1).every((r) => !r.warmup)).toBe(true);
    expect(results.slice(1).map((r) => r.run)).toEqual([1, 2, 3]);
  });

  it('skips warmup when warmup=false', async () => {
    const provider = makeProvider(await streamFromFile('fixtures/sse-minimax.txt'));
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 2, warmup: false });
    expect(results.length).toBe(2);
    expect(results.every((r) => !r.warmup)).toBe(true);
  });

  it('records ttft on first delta, tps from usage, totalTime from wall clock', async () => {
    const provider = makeProvider(await streamFromFile('fixtures/sse-minimax.txt'));
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 1, warmup: false });
    const r = results[0]!;
    expect(r.ttftMs).toBeGreaterThan(0);
    expect(r.totalTokens).toBe(3);
    expect(r.totalTimeMs).toBeGreaterThanOrEqual(r.ttftMs);
    expect(r.tps).toBeGreaterThan(0);
  });

  it('captures error from stream and continues next run', async () => {
    let emitted = false;
    const provider: Provider = {
      id: 'minimax', displayName: 'minimax', defaultModel: 'MiniMax-M3',
      availableModels: ['MiniMax-M3'],
      loadAuth: async () => dummyAuth,
      refreshAuth: async (s) => s,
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
    const results = await runOne(provider, dummyWorkload, 'MiniMax-M3', { runs: 2, warmup: false });
    expect(results[0]!.error).toBe('boom');
    expect(results[1]!.error).toBeUndefined();
    expect(results[1]!.tps).toBeGreaterThan(0);
  });
});
