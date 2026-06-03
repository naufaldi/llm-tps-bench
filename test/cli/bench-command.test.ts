import { describe, it, expect } from 'bun:test';
import { runBench } from '../../src/cli/commands/bench';
import type { Provider } from '../../src/providers/types';
import { parseSseStream } from '../../src/runner/stream';
import { readFile } from 'node:fs/promises';

const dummyAuth = { accessToken: 't', raw: {} };

const makeProvider = (id: 'minimax' | 'codex', model: string): Provider => ({
  id, displayName: id, defaultModel: model, availableModels: [model],
  loadAuth: async () => dummyAuth,
  refreshAuth: async (s) => s,
  send: async function* () {
    const path = id === 'minimax' ? 'fixtures/sse-minimax.txt' : 'fixtures/sse-codex.txt';
    const text = await readFile(path, 'utf8');
    for await (const ev of parseSseStream(text)) yield ev;
  },
});

describe('runBench', () => {
  it('returns aggregates and exit code 0 when all succeed', async () => {
    const { exitCode, aggregates } = await runBench({
      providers: [makeProvider('minimax', 'MiniMax-M3')],
      workloads: ['short'],
      runs: 2, warmup: false, output: 'json',
    });
    expect(exitCode).toBe(0);
    expect(aggregates.length).toBe(1);
    expect(aggregates[0]!.provider).toBe('minimax');
  });

  it('returns exit code 2 when any aggregate has an error', async () => {
    const failProvider: Provider = {
      id: 'minimax', displayName: 'minimax', defaultModel: 'MiniMax-M3',
      availableModels: ['MiniMax-M3'],
      loadAuth: async () => { throw new Error('boom'); },
      refreshAuth: async (s) => s,
      send: async function* () { /* unreachable */ },
    };
    const { exitCode, aggregates } = await runBench({
      providers: [failProvider],
      workloads: ['short'],
      runs: 1, warmup: false, output: 'json',
    });
    expect(exitCode).toBe(2);
    expect(aggregates[0]!.error).toBeDefined();
  });
});
