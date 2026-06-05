import { homedir } from 'node:os';
import { join } from 'node:path';
import { BUILTIN_PRESETS } from './presets';
import { parseUserConfig, userConfigToPresets } from './parse-config';
import type { AdapterKind, ProviderPreset } from './types';
import type { Provider } from '../providers/types';
import { minimaxProvider } from '../providers/minimax';
import { codexProvider } from '../providers/codex';
import { createOpenAiCompatProvider } from '../providers/openai-compat';
import { createAnthropicProvider } from '../providers/anthropic';
import { createCursorSdkProvider } from '../providers/cursor-sdk';
import { createAcpProvider } from '../providers/acp';

const SUBSCRIPTION_PROVIDERS: Record<string, Provider> = {
  'minimax-plan': minimaxProvider,
  minimax: minimaxProvider,
  'codex-pro': codexProvider,
  codex: codexProvider,
};

function buildFromPreset(preset: ProviderPreset): Provider {
  if (preset.adapter === 'subscription-oauth') {
    const p = SUBSCRIPTION_PROVIDERS[preset.id];
    if (p) return p;
  }
  if (preset.adapter === 'api-openai-compat') {
    return createOpenAiCompatProvider(preset);
  }
  if (preset.adapter === 'api-anthropic') {
    return createAnthropicProvider(preset);
  }
  if (preset.adapter === 'cursor-sdk') {
    return createCursorSdkProvider(preset);
  }
  if (preset.adapter === 'acp') {
    if (!preset.command?.length) throw new Error(`acp preset ${preset.id} requires command`);
    return createAcpProvider({ ...preset, command: preset.command });
  }
  throw new Error(`unsupported built-in adapter: ${preset.adapter}`);
}

async function loadUserPresets(): Promise<ProviderPreset[]> {
  const configPath = join(homedir(), '.llm-tps-bench', 'config.yaml');
  const configFile = Bun.file(configPath);
  if (!(await configFile.exists())) return [];
  const raw = await configFile.text();
  return userConfigToPresets(parseUserConfig(raw));
}

function mergePresets(builtin: readonly ProviderPreset[], user: ProviderPreset[]): ProviderPreset[] {
  const byId = new Map<string, ProviderPreset>();
  for (const preset of builtin) byId.set(preset.id, preset);
  for (const preset of user) byId.set(preset.id, preset);
  return [...byId.values()];
}

async function allPresets(): Promise<ProviderPreset[]> {
  return mergePresets(BUILTIN_PRESETS, await loadUserPresets());
}

export async function loadAllProviders(): Promise<Provider[]> {
  const providers: Provider[] = [];
  const seen = new Set<string>();

  for (const preset of await allPresets()) {
    if (seen.has(preset.id)) continue;
    seen.add(preset.id);
    const provider = buildFromPreset(preset);
    if (await provider.available()) {
      providers.push(provider);
    }
    for (const alias of preset.aliases ?? []) {
      seen.add(alias);
    }
  }

  return providers;
}

export async function loadProviderById(id: string): Promise<Provider | undefined> {
  const all = await loadAllProviders();
  if (all.some((p) => p.id === id)) return all.find((p) => p.id === id);

  const presets = await allPresets();
  const preset = presets.find((p) => p.id === id || p.aliases?.includes(id));
  if (!preset) return undefined;
  const provider = buildFromPreset(preset);
  if (!(await provider.available())) return undefined;
  return provider;
}

export async function listAllProviderDefinitions(): Promise<
  { provider: Provider; available: boolean }[]
> {
  const out: { provider: Provider; available: boolean }[] = [];
  const seen = new Set<string>();
  for (const preset of await allPresets()) {
    if (seen.has(preset.id)) continue;
    seen.add(preset.id);
    const provider = buildFromPreset(preset);
    out.push({ provider, available: await provider.available() });
  }
  return out;
}

export function filterByAdapter(providers: Provider[], adapter?: AdapterKind): Provider[] {
  if (!adapter) return providers;
  return providers.filter((p) => p.adapter === adapter);
}
