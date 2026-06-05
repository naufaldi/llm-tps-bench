import { cwd } from 'node:process';
import { estimateTokens } from '../metrics/think-parser';
import { debugLog } from '../utils/debug-log';
import type { Provider, ProviderRequest, SseEvent, AuthContext } from './types';
import type { ProviderPreset } from '../config/types';

function isBenignStreamCloseError(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return (
    msg.includes('NGHTTP2_FRAME_SIZE_ERROR') ||
    msg.includes('ERR_HTTP2_STREAM_ERROR') ||
    msg.includes('Stream closed')
  );
}

type SdkMessage = {
  type: string;
  text?: string;
  message?: { content: Array<{ type: string; text?: string }> };
  status?: string;
};

export type CursorSdkModule = {
  Agent: {
    create(options: {
      apiKey: string;
      model: { id: string };
      local?: Record<string, unknown>;
    }): Promise<{
      send(
        message: string,
        options?: { model?: { id: string } },
      ): Promise<{
        stream(): AsyncGenerator<SdkMessage, void>;
        wait(): Promise<{ status: string; result?: string }>;
      }>;
      close(): void;
    }>;
  };
};

let sdkLoader: () => Promise<CursorSdkModule> = () =>
  import('@cursor/sdk') as Promise<CursorSdkModule>;

export function setCursorSdkLoader(loader: () => Promise<CursorSdkModule>): void {
  sdkLoader = loader;
}

export function resetCursorSdkLoader(): void {
  sdkLoader = () => import('@cursor/sdk') as Promise<CursorSdkModule>;
}

export async function isCursorSdkLoaded(): Promise<boolean> {
  try {
    await sdkLoader();
    return true;
  } catch {
    return false;
  }
}

export async function* mapCursorRunStream(
  run: { stream(): AsyncGenerator<SdkMessage, void> },
): AsyncIterable<SseEvent> {
  let thinkText = '';
  let finalText = '';

  try {
    for await (const msg of run.stream()) {
      if (msg.type === 'thinking' && msg.text) {
        thinkText += msg.text;
        yield { type: 'delta', text: msg.text, channel: 'think' };
        continue;
      }
      if (msg.type === 'assistant' && msg.message?.content) {
        for (const block of msg.message.content) {
          if (block.type === 'text' && block.text) {
            finalText += block.text;
            yield { type: 'delta', text: block.text, channel: 'final' };
          }
        }
        continue;
      }
      if (msg.type === 'status' && msg.status === 'ERROR') {
        yield { type: 'error', message: 'Cursor agent error' };
      }
    }
  } catch (e) {
    await debugLog('cursor-sdk', 'mapCursorRunStream stream error', {
      error: e instanceof Error ? e.message : String(e),
      thinkChars: thinkText.length,
      finalChars: finalText.length,
    });
    if (!thinkText && !finalText && !isBenignStreamCloseError(e)) {
      yield {
        type: 'error',
        message: e instanceof Error ? e.message : String(e),
      };
      return;
    }
  }

  const thinkTokens = estimateTokens(thinkText);
  const finalTokens = estimateTokens(finalText);
  const outputTokens = thinkTokens + finalTokens;
  yield {
    type: 'done',
    usage: {
      outputTokens: outputTokens > 0 ? outputTokens : 1,
      finalTokens,
      thinkTokens,
    },
  };
}

function requireCursorAuth(auth: AuthContext): { apiKey: string; model: string } {
  if (auth.kind !== 'cursor-sdk') throw new Error('expected cursor-sdk auth context');
  return { apiKey: auth.apiKey, model: auth.model };
}

export function createCursorSdkProvider(preset: ProviderPreset): Provider {
  return {
    id: preset.id,
    adapter: 'cursor-sdk',
    displayName: preset.displayName,
    defaultModel: preset.defaultModel,
    availableModels: preset.availableModels,
    available: async () => Boolean(preset.apiKeyEnv && process.env[preset.apiKeyEnv]),
    loadAuth: async () => {
      const key = preset.apiKeyEnv ? process.env[preset.apiKeyEnv] : undefined;
      if (!key) throw new Error(`${preset.apiKeyEnv ?? 'CURSOR_API_KEY'} not set`);
      return {
        kind: 'cursor-sdk',
        apiKey: key,
        model: preset.defaultModel,
        runtime: 'local' as const,
      };
    },
    send: async function* (
      request: ProviderRequest,
      auth: AuthContext,
      _signal?: AbortSignal,
    ): AsyncIterable<SseEvent> {
      const { apiKey, model } = requireCursorAuth(auth);
      let sdk: CursorSdkModule;
      try {
        sdk = await sdkLoader();
      } catch {
        yield {
          type: 'error',
          message: 'Cursor SDK adapter requires @cursor/sdk (install dependency to enable)',
        };
        return;
      }

      const agent = await sdk.Agent.create({
        apiKey,
        model: { id: request.model || model },
        local: { cwd: cwd() },
      });

      try {
        const prompt = request.system
          ? `${request.system}\n\n${request.user}`
          : request.user;
        const run = await agent.send(prompt, { model: { id: request.model || model } });
        yield* mapCursorRunStream(run);
        void run.wait().catch((e) => {
          void debugLog('cursor-sdk', 'run.wait background error', {
            error: e instanceof Error ? e.message : String(e),
          });
        });
      } catch (e) {
        yield {
          type: 'error',
          message: e instanceof Error ? e.message : String(e),
        };
      } finally {
        try {
          agent.close();
        } catch (e) {
          void debugLog('cursor-sdk', 'agent.close error', {
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }
    },
  };
}
