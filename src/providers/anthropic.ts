import { ProviderHttpError, RateLimitError, NetworkError } from './errors';
import type { Provider, ProviderRequest, SseEvent, AuthContext } from './types';
import type { ProviderPreset } from '../config/types';

function requireApiAuth(auth: AuthContext): string {
  if (auth.kind !== 'api') throw new Error('expected api auth context');
  return auth.apiKey;
}

export function createAnthropicProvider(preset: ProviderPreset): Provider {
  async function* send(
    request: ProviderRequest,
    auth: AuthContext,
    signal?: AbortSignal,
  ): AsyncIterable<SseEvent> {
    const apiKey = requireApiAuth(auth);

    let res: Response;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        ...(signal ? { signal } : {}),
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: request.model,
          max_tokens: request.maxOutputTokens,
          stream: true,
          messages: [{ role: 'user', content: request.user }],
          ...(request.system ? { system: request.system } : {}),
        }),
      });
    } catch (e) {
      throw new NetworkError(preset.id, e instanceof Error ? e.message : String(e));
    }

    if (res.status === 429) throw new RateLimitError(preset.id, await res.text());
    if (!res.ok) throw new ProviderHttpError(preset.id, res.status, await res.text());
    if (!res.body) throw new NetworkError(preset.id, 'empty response body');

    const text = await res.text();
    const blocks = text.split(/\n\n+/);
    for (const block of blocks) {
      if (!block.trim()) continue;
      let eventName: string | undefined;
      let data = '';
      for (const line of block.split(/\n/)) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) data = line.slice(5).trim();
      }
      if (!data || data === '[DONE]') continue;
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(data);
      } catch {
        continue;
      }

      if (eventName === 'content_block_delta') {
        const delta = parsed.delta as { type?: string; text?: string } | undefined;
        if (delta?.type === 'thinking_delta' && delta.text) {
          yield { type: 'delta', text: delta.text, channel: 'think' };
        } else if (delta?.text) {
          yield { type: 'delta', text: delta.text, channel: 'final' };
        }
        continue;
      }

      if (eventName === 'message_delta') {
        const usage = parsed.usage as { output_tokens?: number } | undefined;
        if (usage?.output_tokens !== undefined) {
          yield { type: 'done', usage: { outputTokens: usage.output_tokens } };
        }
      }
    }
  }

  return {
    id: preset.id,
    adapter: 'api-anthropic',
    displayName: preset.displayName,
    defaultModel: preset.defaultModel,
    availableModels: preset.availableModels,
    available: async () => Boolean(preset.apiKeyEnv && process.env[preset.apiKeyEnv]),
    loadAuth: async () => {
      const key = preset.apiKeyEnv ? process.env[preset.apiKeyEnv] : undefined;
      if (!key) throw new Error(`${preset.apiKeyEnv ?? 'ANTHROPIC_API_KEY'} not set`);
      return { kind: 'api', apiKey: key };
    },
    send,
  };
}
