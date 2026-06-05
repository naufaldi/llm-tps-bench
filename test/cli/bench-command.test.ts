import { describe, it, expect } from 'bun:test';
import { runBench } from '../../src/cli/commands/bench';
import type { Provider, AuthContext } from '../../src/providers/types';
import { parseSseStream } from '../../src/runner/stream';
import { readFile } from 'node:fs/promises';

const dummyAuth: AuthContext = { kind: 'subscription', session: { accessToken: 't', raw: {} } };

const makeProvider = (id: string, model: string): Provider => ({
  id,
  adapter: 'subscription-oauth',
  displayName: id,
  defaultModel: model,
  availableModels: [model],
  available: async () => true,
  loadAuth: async () => dummyAuth,
  send: async function* () {
    const text = await readFile('fixtures/sse-minimax.txt', 'utf8');
    for await (const ev of parseSseStream(text)) yield ev;
  },
});

describe('runBench', () => {
  it('returns aggregates per max_tokens row and exit code 0', async () => {
    const { exitCode, aggregates } = await runBench({
      providers: [makeProvider('minimax-plan', 'MiniMax-M3')],
      workload: 'long',
      maxTokensList: [200, 500],
      runs: 2,
      warmup: false,
      output: 'json',
    });
    expect(exitCode).toBe(0);
    expect(aggregates.length).toBe(2);
    expect(aggregates[0]!.provider).toBe('minimax-plan');
    expect(aggregates[0]!.medianTpsFinal).toBeGreaterThan(0);
  });

  it('returns exit code 2 when any aggregate has an error', async () => {
    const failProvider: Provider = {
      id: 'minimax-plan',
      adapter: 'subscription-oauth',
      displayName: 'minimax',
      defaultModel: 'MiniMax-M3',
      availableModels: ['MiniMax-M3'],
      available: async () => true,
      loadAuth: async () => { throw new Error('boom'); },
      send: async function* () { /* unreachable */ },
    };
    const { exitCode, aggregates } = await runBench({
      providers: [failProvider],
      workload: 'long',
      maxTokensList: [200],
      runs: 1,
      warmup: false,
      output: 'json',
    });
    expect(exitCode).toBe(2);
    expect(aggregates[0]!.error).toBeDefined();
  });
});
