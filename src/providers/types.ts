import type { AuthSession } from '../auth/types';

export type ProviderId = 'minimax' | 'codex';

export type SseEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; usage: { outputTokens: number; inputTokens?: number } }
  | { type: 'error'; message: string; code?: string };

export interface ProviderRequest {
  model: string;
  system?: string;
  user: string;
  maxOutputTokens: number;
}

export type { AuthSession };

export interface Provider {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly defaultModel: string;
  readonly availableModels: readonly string[];
  loadAuth(): Promise<AuthSession>;
  refreshAuth(session: AuthSession): Promise<AuthSession>;
  send(
    request: ProviderRequest,
    auth: AuthSession,
    signal?: AbortSignal,
  ): AsyncIterable<SseEvent>;
}
