import { cwd } from 'node:process';
import type {
  Client,
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionConfigOption,
  SessionConfigSelectGroup,
  SessionConfigSelectOption,
  SessionConfigSelectOptions,
  SessionNotification,
} from '@agentclientprotocol/sdk';
import { estimateTokens } from '../metrics/think-parser';
import { codexAuthFileExists } from '../config/codex-config';
import { isCodexAcpSpawnAvailable, resolveCodexAcpCommand } from '../config/codex-acp-command';
import type { Provider, ProviderRequest, SseEvent, AuthContext } from './types';
import type { ProviderPreset } from '../config/types';

export type AcpPreset = ProviderPreset & { command: readonly string[] };

export type AcpRunner = (
  request: ProviderRequest,
  auth: Extract<AuthContext, { kind: 'acp' }>,
  signal?: AbortSignal,
) => AsyncIterable<SseEvent>;

type AcpConnection = {
  setSessionConfigOption(params: {
    sessionId: string;
    configId: string;
    value: string;
  }): Promise<unknown>;
};

let acpRunner: AcpRunner = defaultAcpRunner;

export function setAcpRunner(runner: AcpRunner): void {
  acpRunner = runner;
}

export function resetAcpRunner(): void {
  acpRunner = defaultAcpRunner;
}

export async function isAcpSdkLoaded(): Promise<boolean> {
  try {
    await import('@agentclientprotocol/sdk');
    return true;
  } catch {
    return false;
  }
}

function extractText(content: { type: string; text?: string }): string | undefined {
  if (content.type === 'text' && content.text) return content.text;
  return undefined;
}

export function mapAcpSessionUpdate(params: SessionNotification): SseEvent[] {
  const { update } = params;
  if (update.sessionUpdate === 'agent_thought_chunk') {
    const text = extractText(update.content);
    return text ? [{ type: 'delta', text, channel: 'think' }] : [];
  }
  if (update.sessionUpdate === 'agent_message_chunk') {
    const text = extractText(update.content);
    return text ? [{ type: 'delta', text, channel: 'final' }] : [];
  }
  return [];
}

export function mapAcpSessionUpdatesToDone(deltas: SseEvent[]): Extract<SseEvent, { type: 'done' }> {
  let thinkText = '';
  let finalText = '';
  for (const ev of deltas) {
    if (ev.type !== 'delta') continue;
    if (ev.channel === 'think') thinkText += ev.text;
    else if (ev.channel === 'final') finalText += ev.text;
    else finalText += ev.text;
  }
  const thinkTokens = estimateTokens(thinkText);
  const finalTokens = estimateTokens(finalText);
  const outputTokens = thinkTokens + finalTokens;
  return {
    type: 'done',
    usage: {
      outputTokens: outputTokens > 0 ? outputTokens : 1,
      thinkTokens,
      finalTokens,
    },
  };
}

function flattenSelectOptions(options: SessionConfigSelectOptions): SessionConfigSelectOption[] {
  if (!options.length) return [];
  const first = options[0];
  if (first && 'value' in first) return options as SessionConfigSelectOption[];
  return (options as SessionConfigSelectGroup[]).flatMap((g) => g.options);
}

function isModelConfigOption(option: SessionConfigOption): boolean {
  if (option.category === 'model') return true;
  if (option.id === 'model') return true;
  return option.name.toLowerCase().includes('model');
}

function matchModelOption(
  options: SessionConfigSelectOption[],
  model: string,
): SessionConfigSelectOption | undefined {
  return options.find(
    (o) =>
      o.value === model ||
      o.name === model ||
      o.value.endsWith(`/${model}`) ||
      model.endsWith(o.value),
  );
}

export async function applyAcpModel(
  conn: AcpConnection,
  sessionId: string,
  configOptions: SessionConfigOption[] | null | undefined,
  model: string,
): Promise<void> {
  if (!configOptions?.length || !model) return;
  const modelOption = configOptions.find(isModelConfigOption);
  if (!modelOption || modelOption.type !== 'select') return;
  const match = matchModelOption(flattenSelectOptions(modelOption.options), model);
  if (!match) return;
  await conn.setSessionConfigOption({
    sessionId,
    configId: modelOption.id,
    value: match.value,
  });
}

function createAsyncQueue<T>(): {
  push(value: T): void;
  close(): void;
  iterate(): AsyncGenerator<T, void>;
} {
  const buffer: T[] = [];
  let closed = false;
  let waitResolve: ((value: IteratorResult<T>) => void) | undefined;

  return {
    push(value: T) {
      if (waitResolve) {
        const resolve = waitResolve;
        waitResolve = undefined;
        resolve({ value, done: false });
      } else {
        buffer.push(value);
      }
    },
    close() {
      closed = true;
      if (waitResolve) {
        const resolve = waitResolve;
        waitResolve = undefined;
        resolve({ done: true, value: undefined as T });
      }
    },
    async *iterate() {
      while (true) {
        if (buffer.length > 0) {
          yield buffer.shift()!;
          continue;
        }
        if (closed) return;
        const next = await new Promise<IteratorResult<T>>((resolve) => {
          waitResolve = resolve;
        });
        if (next.done) return;
        yield next.value!;
      }
    },
  };
}

async function which(cmd: string): Promise<boolean> {
  const proc = Bun.spawn(['which', cmd], { stdout: 'pipe', stderr: 'ignore' });
  return (await proc.exited) === 0;
}

function requireAcpAuth(auth: AuthContext): Extract<AuthContext, { kind: 'acp' }> {
  if (auth.kind !== 'acp') throw new Error('expected acp auth context');
  return auth;
}

function stdinToWritable(stdin: Bun.FileSink): WritableStream<Uint8Array> {
  return new WritableStream({
    write(chunk: Uint8Array) {
      stdin.write(chunk);
    },
    close() {
      stdin.end();
    },
  });
}

function buildSpawnEnv(
  auth: Extract<AuthContext, { kind: 'acp' }>,
  model: string,
): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env, ...auth.env };
  if (auth.modelEnvVar && model) {
    env[auth.modelEnvVar] = model;
  }
  return env;
}

async function* defaultAcpRunner(
  request: ProviderRequest,
  auth: Extract<AuthContext, { kind: 'acp' }>,
  signal?: AbortSignal,
): AsyncIterable<SseEvent> {
  let sdk: typeof import('@agentclientprotocol/sdk');
  try {
    sdk = await import('@agentclientprotocol/sdk');
  } catch {
    yield {
      type: 'error',
      message: 'ACP adapter requires @agentclientprotocol/sdk (install dependency to enable)',
    };
    return;
  }

  const { ClientSideConnection, ndJsonStream } = sdk;
  const proc = Bun.spawn(auth.command, {
    stdin: 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
    env: buildSpawnEnv(auth, request.model),
  });

  const queue = createAsyncQueue<SseEvent>();
  const collected: SseEvent[] = [];

  const cleanup = () => {
    try {
      proc.kill();
    } catch {
      // ignore
    }
  };

  signal?.addEventListener('abort', cleanup, { once: true });

  class BenchClient implements Client {
    async sessionUpdate(params: SessionNotification): Promise<void> {
      for (const ev of mapAcpSessionUpdate(params)) {
        collected.push(ev);
        queue.push(ev);
      }
    }

    async requestPermission(
      params: RequestPermissionRequest,
    ): Promise<RequestPermissionResponse> {
      const optionId = params.options[0]?.optionId ?? 'allow_once';
      return { outcome: { outcome: 'selected', optionId } };
    }
  }

  const run = async () => {
    try {
      const stream = ndJsonStream(stdinToWritable(proc.stdin), proc.stdout);
      const conn = new ClientSideConnection(() => new BenchClient(), stream);

      await conn.initialize({
        protocolVersion: 1,
        clientInfo: { name: 'llm-tps', version: '0.1.0' },
      });

      const session = await conn.newSession({
        cwd: cwd(),
        mcpServers: [],
      });

      await applyAcpModel(conn, session.sessionId, session.configOptions, request.model);

      const parts: string[] = [];
      if (request.system) parts.push(request.system);
      parts.push(request.user);
      const text = parts.join('\n\n');

      await conn.prompt({
        sessionId: session.sessionId,
        prompt: [{ type: 'text', text }],
      });

      queue.push(mapAcpSessionUpdatesToDone(collected));
    } catch (e) {
      const runError = e instanceof Error ? e.message : String(e);
      queue.push({ type: 'error', message: runError });
    } finally {
      queue.close();
      cleanup();
    }
  };

  void run();
  yield* queue.iterate();
}

async function acpPresetAvailable(preset: AcpPreset): Promise<boolean> {
  if (preset.requiresCodexAuth) {
    if (!(await codexAuthFileExists())) return false;
    return isCodexAcpSpawnAvailable();
  }
  const cmd = preset.command[0];
  if (!cmd) return false;
  return which(cmd);
}

export function createAcpProvider(preset: AcpPreset): Provider {
  return {
    id: preset.id,
    adapter: 'acp',
    displayName: preset.displayName,
    defaultModel: preset.defaultModel,
    availableModels: preset.availableModels,
    available: () => acpPresetAvailable(preset),
    loadAuth: async () => {
      const command =
        preset.id === 'codex-acp'
          ? (await resolveCodexAcpCommand()) ?? [...preset.command]
          : [...preset.command];
      return {
        kind: 'acp',
        command,
        ...(preset.modelEnvVar ? { modelEnvVar: preset.modelEnvVar } : {}),
      };
    },
    send: async function* (
      request: ProviderRequest,
      auth: AuthContext,
      signal?: AbortSignal,
    ): AsyncIterable<SseEvent> {
      yield* acpRunner(request, requireAcpAuth(auth), signal);
    },
  };
}
