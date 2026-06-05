import { describe, it, expect, mock, beforeEach, afterEach } from 'bun:test';
import { runBench } from '../../src/cli/commands/bench';
import { minimaxProvider } from '../../src/providers/minimax';
import { readFile } from 'node:fs/promises';

const THINK_FIXTURE = await readFile('fixtures/sse-minimax-think.txt', 'utf8');

describe('runBench minimax think fixture', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = mock(async () =>
      new Response(THINK_FIXTURE, { headers: { 'content-type': 'text/event-stream' } }),
    ) as unknown as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('produces dual TPS aggregates from think-tag SSE fixture', async () => {
    const provider = {
      ...minimaxProvider,
      available: async () => true,
      loadAuth: async () => ({
        kind: 'subscription' as const,
        session: {
          accessToken: 't',
          region: 'global',
          regionBase: 'https://api.minimax.io',
          raw: {},
        },
      }),
    };

    const { exitCode, aggregates } = await runBench({
      providers: [provider],
      workload: 'long',
      maxTokensList: [200],
      runs: 1,
      warmup: false,
      output: 'json',
    });

    expect(exitCode).toBe(0);
    expect(aggregates[0]!.medianThinkTokens).toBeGreaterThan(0);
    expect(aggregates[0]!.medianTpsFinal).toBeLessThan(aggregates[0]!.medianTpsTotal);
    expect(['think-tags', 'provider']).toContain(aggregates[0]!.tokenSource);
  });
});
