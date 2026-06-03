export type ProviderId = 'minimax' | 'codex';

export type SseEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; usage: { outputTokens: number; inputTokens?: number } }
  | { type: 'error'; message: string; code?: string };

export interface AuthSession {
  accessToken: string;
  raw: Record<string, unknown>;
  region?: string;
}

export interface ProviderRequest {
  model: string;
  system?: string;
  user: string;
  maxOutputTokens: number;
}

export interface Provider {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly defaultModel: string;
  readonly availableModels: string[];
  loadAuth(): Promise<AuthSession>;
  refreshAuth(session: AuthSession): Promise<AuthSession>;
  send(request: ProviderRequest, auth: AuthSession): AsyncIterable<SseEvent>;
}
