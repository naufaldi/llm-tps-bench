import { parseSseResponseStream } from '../runner/stream';
import { ProviderHttpError, RateLimitError, NetworkError } from './errors';
import type { Provider, ProviderRequest, SseEvent, AuthContext } from './types';
import type { ProviderPreset } from '../config/types';

function requireApiAuth(auth: AuthContext): { apiKey: string; baseUrl: string } {
  if (auth.kind !== 'api') throw new Error('expected api auth context');
  return {
    apiKey: auth.apiKey,
    baseUrl: auth.baseUrl ?? 'https://api.openai.com/v1',
  };
}

export function createOpenAiCompatProvider(preset: ProviderPreset): Provider {
  const baseUrl = preset.baseUrl ?? 'https://api.openai.com/v1';

  async function* send(
    request: ProviderRequest,
    auth: AuthContext,
    signal?: AbortSignal,
  ): AsyncIterable<SseEvent> {
    const { apiKey, baseUrl: url } = requireApiAuth(auth);
    const messages: { role: string; content: string }[] = [];
    if (request.system) messages.push({ role: 'system', content: request.system });
    messages.push({ role: 'user', content: request.user });

    let res: Response;
    try {
      res = await fetch(`${url}/chat/completions`, {
        method: 'POST',
        ...(signal ? { signal } : {}),
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: request.model,
          messages,
          max_tokens: request.maxOutputTokens,
          stream: true,
        }),
      });
    } catch (e) {
      throw new NetworkError(preset.id, e instanceof Error ? e.message : String(e));
    }

    if (res.status === 429) throw new RateLimitError(preset.id, await res.text());
    if (!res.ok) throw new ProviderHttpError(preset.id, res.status, await res.text());
    if (!res.body) throw new NetworkError(preset.id, 'empty response body');

    yield* parseSseResponseStream(res.body);
  }

  return {
    id: preset.id,
    adapter: 'api-openai-compat',
    displayName: preset.displayName,
    defaultModel: preset.defaultModel,
    availableModels: preset.availableModels,
    available: async () => {
      const env = preset.apiKeyEnv;
      return Boolean(env && process.env[env]);
    },
    loadAuth: async () => {
      const key = preset.apiKeyEnv ? process.env[preset.apiKeyEnv] : undefined;
      if (!key) throw new Error(`${preset.apiKeyEnv ?? 'API_KEY'} not set`);
      return { kind: 'api', apiKey: key, baseUrl };
    },
    send,
  };
}
