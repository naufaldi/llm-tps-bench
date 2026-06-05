import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { readFile } from 'node:fs/promises';
import {
  mapAcpSessionUpdate,
  mapAcpSessionUpdatesToDone,
  applyAcpModel,
  createAcpProvider,
  setAcpRunner,
  resetAcpRunner,
} from '../../src/providers/acp';
import { OPENCODE_DEFAULT_MODEL } from '../../src/config/codex-models';

const FIXTURE_UPDATES = JSON.parse(
  await readFile('fixtures/acp-session-updates.json', 'utf8'),
) as Parameters<typeof mapAcpSessionUpdate>[0][];

describe('mapAcpSessionUpdate', () => {
  it('maps agent_thought_chunk to think channel deltas', () => {
    const events = mapAcpSessionUpdate(FIXTURE_UPDATES[0]!);
    expect(events).toEqual([{ type: 'delta', text: 'think ', channel: 'think' }]);
  });

  it('maps agent_message_chunk to final channel deltas', () => {
    const events = mapAcpSessionUpdate(FIXTURE_UPDATES[1]!);
    expect(events).toEqual([{ type: 'delta', text: 'Hello ', channel: 'final' }]);
  });

  it('ignores non-text content blocks', () => {
    const events = mapAcpSessionUpdate({
      sessionId: 's',
      update: {
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'image', data: 'abc', mimeType: 'image/png' },
      },
    } as Parameters<typeof mapAcpSessionUpdate>[0]);
    expect(events).toEqual([]);
  });
});

describe('mapAcpSessionUpdatesToDone', () => {
  it('estimates token counts from accumulated channel text', () => {
    const deltas = FIXTURE_UPDATES.flatMap((n) => mapAcpSessionUpdate(n));
    const done = mapAcpSessionUpdatesToDone(deltas);
    expect(done.type).toBe('done');
    if (done.type === 'done') {
      expect(done.usage.thinkTokens).toBeGreaterThan(0);
      expect(done.usage.finalTokens).toBeGreaterThan(0);
      expect(done.usage.outputTokens).toBe(done.usage.thinkTokens! + done.usage.finalTokens!);
    }
  });
});

describe('applyAcpModel', () => {
  it('calls setSessionConfigOption when model option matches', async () => {
    const calls: unknown[] = [];
    const conn = {
      async setSessionConfigOption(params: unknown) {
        calls.push(params);
      },
    };
    await applyAcpModel(conn, 'sess-1', [
      {
        id: 'model',
        name: 'Model',
        type: 'select',
        category: 'model',
        currentValue: 'old',
        options: [
          { name: 'Free', value: OPENCODE_DEFAULT_MODEL },
          { name: 'Other', value: 'other/model' },
        ],
      },
    ], OPENCODE_DEFAULT_MODEL);
    expect(calls).toEqual([
      { sessionId: 'sess-1', configId: 'model', value: OPENCODE_DEFAULT_MODEL },
    ]);
  });
});

describe('createAcpProvider.send', () => {
  const preset = {
    id: 'opencode',
    adapter: 'acp' as const,
    displayName: 'OpenCode',
    defaultModel: OPENCODE_DEFAULT_MODEL,
    availableModels: [OPENCODE_DEFAULT_MODEL],
    command: ['opencode', 'acp'],
    modelEnvVar: 'OPENCODE_MODEL',
  };

  let capturedModel = '';

  beforeEach(() => {
    capturedModel = '';
    setAcpRunner(async function* mockRunner(request) {
      capturedModel = request.model;
      for (const n of FIXTURE_UPDATES) {
        for (const ev of mapAcpSessionUpdate(n)) yield ev;
      }
      yield mapAcpSessionUpdatesToDone(
        FIXTURE_UPDATES.flatMap((n) => mapAcpSessionUpdate(n)),
      );
    });
  });

  afterEach(() => {
    resetAcpRunner();
  });

  it('streams mapped SseEvents via injected runner', async () => {
    const provider = createAcpProvider(preset);
    const auth = await provider.loadAuth();
    const events: unknown[] = [];
    for await (const ev of provider.send(
      { model: OPENCODE_DEFAULT_MODEL, user: 'hi', maxOutputTokens: 200 },
      auth,
    )) {
      events.push(ev);
    }
    expect(capturedModel).toBe(OPENCODE_DEFAULT_MODEL);
    expect(events.filter((e) => (e as { type: string }).type === 'delta')).toHaveLength(3);
    expect((events.at(-1) as { type: string }).type).toBe('done');
  });

  it('loadAuth includes modelEnvVar for opencode', async () => {
    const provider = createAcpProvider(preset);
    const auth = await provider.loadAuth();
    expect(auth.kind).toBe('acp');
    if (auth.kind === 'acp') {
      expect(auth.modelEnvVar).toBe('OPENCODE_MODEL');
    }
  });
});
