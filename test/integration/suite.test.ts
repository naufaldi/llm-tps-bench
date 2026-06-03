import { describe, it, expect } from 'bun:test';
import { runSuite, type SuiteProvider } from '../../src/runner/suite';
import { parseSseStream } from '../../src/runner/stream';
import { readFile } from 'node:fs/promises';
import type { Provider, AuthSession } from '../../src/providers/types';

const dummyAuth: AuthSession = { accessToken: 't', raw: {} };

async function makeStreamProvider(): Promise<Provider> {
  return {
    id: 'minimax', displayName: 'minimax', defaultModel: 'MiniMax-M3',
    availableModels: ['MiniMax-M3'],
    loadAuth: async () => dummyAuth,
    refreshAuth: async (s) => s,
    send: async function* () {
      const text = await readFile('fixtures/sse-minimax.txt', 'utf8');
      for await (const ev of parseSseStream(text)) yield ev;
    },
  };
}

describe('runSuite', () => {
  it('produces one aggregate per (provider, workload) tuple', async () => {
    const provider = await makeStreamProvider();
    const suites: SuiteProvider[] = [{ provider, workloads: ['short', 'long'] }];
    const agg = await runSuite(suites, { runs: 2, warmup: true });
    expect(agg.length).toBe(2);
    expect(agg.map((a) => a.workload).sort()).toEqual(['long', 'short']);
    for (const a of agg) {
      expect(a.runs).toBe(2);
      expect(a.medianTps).toBeGreaterThan(0);
    }
  });

  it('isolates errors: a failing (provider, workload) does not break siblings', async () => {
    const okProvider = await makeStreamProvider();
    const failingProvider: Provider = {
      id: 'minimax', displayName: 'minimax', defaultModel: 'MiniMax-M3',
      availableModels: ['MiniMax-M3'],
      loadAuth: async () => { throw new Error('auth failed'); },
      refreshAuth: async (s) => s,
      send: async function* () { /* unreachable */ },
    };
    const suites: SuiteProvider[] = [
      { provider: okProvider, workloads: ['short'] },
      { provider: failingProvider, workloads: ['short', 'long'] },
    ];
    const agg = await runSuite(suites, { runs: 1, warmup: false });
    expect(agg.length).toBe(3);
    const ok = agg.find((a) => a.provider === 'minimax' && a.workload === 'short' && a.runs > 0);
    const failedShort = agg.find((a) => a.error && a.workload === 'short' && a.runs === 0);
    const failedLong = agg.find((a) => a.error && a.workload === 'long' && a.runs === 0);
    expect(ok).toBeDefined();
    expect(failedShort).toBeDefined();
    expect(failedLong).toBeDefined();
  });
});
