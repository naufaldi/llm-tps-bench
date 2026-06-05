import type { AdapterKind, ProviderId } from '../config/types';
import type { AuthSession } from '../auth/types';
import type { GenericAdapterConfig } from '../config/types';

export type StreamChannel = 'think' | 'final';

export type SseEvent =
  | { type: 'delta'; text: string; channel?: StreamChannel }
  | { type: 'done'; usage: {
      outputTokens: number;
      inputTokens?: number;
      finalTokens?: number;
      thinkTokens?: number;
    }}
  | { type: 'error'; message: string; code?: string };

export interface ProviderRequest {
  model: string;
  system?: string;
  user: string;
  maxOutputTokens: number;
}

export type AuthContext =
  | { kind: 'api'; apiKey: string; baseUrl?: string }
  | { kind: 'subscription'; session: AuthSession }
  | { kind: 'acp'; command: string[]; env?: Record<string, string>; modelEnvVar?: string }
  | { kind: 'cursor-sdk'; apiKey: string; model: string; runtime: 'local' }
  | { kind: 'generic'; config: GenericAdapterConfig }
  | { kind: 'wrapper'; command: string[] }
  | { kind: 'plugin'; modulePath: string };

export type { AuthSession, AdapterKind, ProviderId };

export interface Provider {
  readonly id: ProviderId;
  readonly adapter: AdapterKind;
  readonly displayName: string;
  readonly defaultModel: string;
  readonly availableModels: readonly string[];
  available(): Promise<boolean>;
  loadAuth(): Promise<AuthContext>;
  refreshAuth?(session: AuthSession): Promise<AuthSession>;
  send(
    request: ProviderRequest,
    auth: AuthContext,
    signal?: AbortSignal,
  ): AsyncIterable<SseEvent>;
}
