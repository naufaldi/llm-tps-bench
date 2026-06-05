export type AdapterKind =
  | 'api-openai-compat'
  | 'api-anthropic'
  | 'subscription-oauth'
  | 'acp'
  | 'cursor-sdk'
  | 'stdio-ndjson'
  | 'json-rpc-stdio'
  | 'http-sse'
  | 'wrapper-script'
  | 'plugin';

export type ProviderId = string;

export type TokenSource =
  | 'provider'
  | 'provider-e2e'
  | 'channel'
  | 'think-tags'
  | 'estimated'
  | 'single';

export interface GenericAdapterConfig {
  adapter: 'stdio-ndjson' | 'json-rpc-stdio' | 'http-sse';
  command?: string[];
  url?: string;
  mapping?: Record<string, string>;
}

export interface ProviderPreset {
  id: ProviderId;
  adapter: AdapterKind;
  displayName: string;
  defaultModel: string;
  availableModels: readonly string[];
  command?: readonly string[];
  modelEnvVar?: string;
  requiresCodexAuth?: boolean;
  apiKeyEnv?: string;
  baseUrl?: string;
  aliases?: readonly string[];
}
