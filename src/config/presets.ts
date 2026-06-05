import type { ProviderPreset } from './types';

export const BUILTIN_PRESETS: readonly ProviderPreset[] = [
  {
    id: 'minimax-plan',
    adapter: 'subscription-oauth',
    displayName: 'MiniMax Token Plan',
    defaultModel: 'MiniMax-M3',
    availableModels: ['MiniMax-M3', 'MiniMax-M2.7-highspeed', 'MiniMax-M2.7'],
    aliases: ['minimax'],
  },
  {
    id: 'codex-pro',
    adapter: 'subscription-oauth',
    displayName: 'ChatGPT Codex Pro',
    defaultModel: 'gpt-5-codex',
    availableModels: ['gpt-5-codex', 'gpt-5'],
    aliases: ['codex'],
  },
  {
    id: 'openai',
    adapter: 'api-openai-compat',
    displayName: 'OpenAI API',
    defaultModel: 'gpt-4o-mini',
    availableModels: ['gpt-4o-mini', 'gpt-4o', 'o3-mini'],
    apiKeyEnv: 'OPENAI_API_KEY',
    baseUrl: 'https://api.openai.com/v1',
  },
  {
    id: 'anthropic',
    adapter: 'api-anthropic',
    displayName: 'Anthropic API',
    defaultModel: 'claude-sonnet-4-20250514',
    availableModels: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-20241022'],
    apiKeyEnv: 'ANTHROPIC_API_KEY',
  },
  {
    id: 'minimax-api',
    adapter: 'api-openai-compat',
    displayName: 'MiniMax API',
    defaultModel: 'MiniMax-M2.7',
    availableModels: ['MiniMax-M2.7', 'MiniMax-M3'],
    apiKeyEnv: 'MINIMAX_API_KEY',
    baseUrl: 'https://api.minimaxi.chat/v1',
  },
  {
    id: 'cursor',
    adapter: 'cursor-sdk',
    displayName: 'Cursor SDK',
    defaultModel: 'composer-2.5',
    availableModels: ['composer-2.5', 'composer-2', 'auto'],
    apiKeyEnv: 'CURSOR_API_KEY',
  },
] as const;

export const DEFAULT_MAX_TOKENS = [200, 500, 1000] as const;
