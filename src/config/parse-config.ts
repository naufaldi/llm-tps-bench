import { parse as parseYaml } from 'yaml';
import type { AdapterKind, ProviderPreset } from './types';

export interface UserConfig {
  providers?: Record<string, UserProviderConfig>;
}

export interface UserProviderConfig {
  adapter: AdapterKind;
  displayName: string;
  defaultModel: string;
  availableModels: string[];
  command?: string[];
  modelEnvVar?: string;
  requiresCodexAuth?: boolean;
  aliases?: string[];
  apiKeyEnv?: string;
  baseUrl?: string;
}

export function parseUserConfig(raw: string): UserConfig {
  const parsed = parseYaml(raw) as UserConfig | null | undefined;
  if (!parsed || typeof parsed !== 'object') return {};
  return parsed;
}

export function userConfigToPresets(config: UserConfig): ProviderPreset[] {
  if (!config.providers) return [];
  const out: ProviderPreset[] = [];
  for (const [id, entry] of Object.entries(config.providers)) {
    if (!entry?.adapter || !entry.displayName || !entry.defaultModel) continue;
    const preset: ProviderPreset = {
      id,
      adapter: entry.adapter,
      displayName: entry.displayName,
      defaultModel: entry.defaultModel,
      availableModels: entry.availableModels ?? [entry.defaultModel],
      ...(entry.command ? { command: entry.command } : {}),
      ...(entry.modelEnvVar ? { modelEnvVar: entry.modelEnvVar } : {}),
      ...(entry.requiresCodexAuth ? { requiresCodexAuth: entry.requiresCodexAuth } : {}),
      ...(entry.aliases ? { aliases: entry.aliases } : {}),
      ...(entry.apiKeyEnv ? { apiKeyEnv: entry.apiKeyEnv } : {}),
      ...(entry.baseUrl ? { baseUrl: entry.baseUrl } : {}),
    };
    out.push(preset);
  }
  return out;
}
