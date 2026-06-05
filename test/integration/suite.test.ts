import { describe, it, expect } from 'bun:test';
import { runSuite, type SuiteProvider } from '../../src/runner/suite';
import { parseSseStream } from '../../src/runner/stream';
import { readFile } from 'node:fs/promises';
import type { Provider, AuthContext } from '../../src/providers/types';

const dummyAuth: AuthContext = { kind: 'subscription', session: { accessToken: 't', raw: {} } };

async function makeStreamProvider(): Promise<Provider> {
  return {
    id: 'minimax-plan',
    adapter: 'subscription-oauth',
    displayName: 'minimax',
    defaultModel: 'MiniMax-M3',
    availableModels: ['MiniMax-M3'],
    available: async () => true,
    loadAuth: async () => dummyAuth,
    send: async function* () {
      const text = await readFile('fixtures/sse-minimax.txt', 'utf8');
      for await (const ev of parseSseStream(text)) yield ev;
    },
  };
}

describe('runSuite', () => {
  it('produces one aggregate per (provider, max_tokens)', async () => {
    const provider = await makeStreamProvider();
    const suites: SuiteProvider[] = [{ provider, workload: 'long', maxTokensList: [200, 500] }];
    const agg = await runSuite(suites, { runs: 2, warmup: true });
    expect(agg.length).toBe(2);
    expect(agg.map((a) => a.maxTokens).sort()).toEqual([200, 500]);
    for (const a of agg) {
      expect(a.runs).toBe(2);
      expect(a.medianTpsFinal).toBeGreaterThan(0);
    }
  });

  it('isolates errors per max_tokens row', async () => {
    const okProvider = await makeStreamProvider();
    const failingProvider: Provider = {
      id: 'codex-pro',
      adapter: 'subscription-oauth',
      displayName: 'codex',
      defaultModel: 'gpt-5-codex',
      availableModels: ['gpt-5-codex'],
      available: async () => true,
      loadAuth: async () => { throw new Error('auth failed'); },
      send: async function* () { /* unreachable */ },
    };
    const suites: SuiteProvider[] = [
      { provider: okProvider, workload: 'long', maxTokensList: [200] },
      { provider: failingProvider, workload: 'long', maxTokensList: [200, 500] },
    ];
    const agg = await runSuite(suites, { runs: 1, warmup: false });
    expect(agg.length).toBe(3);
    expect(agg.filter((a) => a.error).length).toBe(2);
    expect(agg.find((a) => a.runs > 0)).toBeDefined();
  });
});
