import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import {
  mapCursorRunStream,
  setCursorSdkLoader,
  resetCursorSdkLoader,
  createCursorSdkProvider,
  type CursorSdkModule,
} from '../../src/providers/cursor-sdk';
import { BUILTIN_PRESETS } from '../../src/config/presets';

async function* mockStream(): AsyncGenerator<{
  type: string;
  text?: string;
  message?: { content: Array<{ type: string; text?: string }> };
  status?: string;
}> {
  yield { type: 'thinking', text: 'reason ' };
  yield { type: 'thinking', text: 'step' };
  yield {
    type: 'assistant',
    message: { content: [{ type: 'text', text: 'Hello ' }, { type: 'text', text: 'world' }] },
  };
}

describe('mapCursorRunStream', () => {
  it('maps thinking blocks to think channel and text to final', async () => {
    const events: unknown[] = [];
    for await (const ev of mapCursorRunStream({ stream: mockStream })) {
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
      usage: { outputTokens: number; thinkTokens?: number; finalTokens?: number };
    };
    expect(done.usage.thinkTokens).toBeGreaterThan(0);
    expect(done.usage.finalTokens).toBeGreaterThan(0);
    expect(done.usage.outputTokens).toBe(done.usage.thinkTokens! + done.usage.finalTokens!);
  });
});

describe('createCursorSdkProvider.send', () => {
  const preset = BUILTIN_PRESETS.find((p) => p.id === 'cursor')!;
  let originalKey: string | undefined;

  beforeEach(() => {
    originalKey = process.env.CURSOR_API_KEY;
    process.env.CURSOR_API_KEY = 'test-key';
  });
  afterEach(() => {
    resetCursorSdkLoader();
    if (originalKey === undefined) delete process.env.CURSOR_API_KEY;
    else process.env.CURSOR_API_KEY = originalKey;
  });

  it('streams via mocked Agent.create + run.stream()', async () => {
    const mockSdk: CursorSdkModule = {
      Agent: {
        create: async () => ({
          send: async () => ({
            stream: mockStream,
            wait: async () => ({ status: 'finished' }),
          }),
          close: () => {},
        }),
      },
    };
    setCursorSdkLoader(async () => mockSdk);

    const provider = createCursorSdkProvider(preset);
    const auth = await provider.loadAuth();
    const events: unknown[] = [];
    for await (const ev of provider.send(
      { model: 'composer-2.5', user: 'hi', maxOutputTokens: 200 },
      auth,
    )) {
      events.push(ev);
    }
    expect(events.some((e) => (e as { channel?: string }).channel === 'think')).toBe(true);
    expect(events.some((e) => (e as { channel?: string }).channel === 'final')).toBe(true);
    expect((events.at(-1) as { type: string }).type).toBe('done');
  });

  it('yields error when @cursor/sdk is missing', async () => {
    setCursorSdkLoader(async () => {
      throw new Error('Cannot find module');
    });
    const provider = createCursorSdkProvider(preset);
    const auth = await provider.loadAuth();
    const events: unknown[] = [];
    for await (const ev of provider.send(
      { model: 'composer-2.5', user: 'hi', maxOutputTokens: 200 },
      auth,
    )) {
      events.push(ev);
    }
    expect(events).toEqual([
      {
        type: 'error',
        message: 'Cursor SDK adapter requires @cursor/sdk (install dependency to enable)',
      },
    ]);
  });
});
