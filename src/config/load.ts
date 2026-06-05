import { homedir } from 'node:os';
import { join } from 'node:path';
import { BUILTIN_PRESETS } from './presets';
import type { AdapterKind, ProviderPreset } from './types';
import type { Provider } from '../providers/types';
import { minimaxProvider } from '../providers/minimax';
import { codexProvider } from '../providers/codex';
import { createOpenAiCompatProvider } from '../providers/openai-compat';
import { createAnthropicProvider } from '../providers/anthropic';
import { createCursorSdkProvider } from '../providers/cursor-sdk';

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
  throw new Error(`unsupported built-in adapter: ${preset.adapter}`);
}

export async function loadAllProviders(): Promise<Provider[]> {
  const providers: Provider[] = [];
  const seen = new Set<string>();

  for (const preset of BUILTIN_PRESETS) {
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

  const configPath = join(homedir(), '.llm-tps-bench', 'config.yaml');
  const configFile = Bun.file(configPath);
  if (await configFile.exists()) {
    // YAML user providers — future: parse and merge
  }

  return providers;
}

export async function loadProviderById(id: string): Promise<Provider | undefined> {
  const all = await loadAllProviders();
  if (all.some((p) => p.id === id)) return all.find((p) => p.id === id);

  const preset = BUILTIN_PRESETS.find((p) => p.id === id || p.aliases?.includes(id));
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
  for (const preset of BUILTIN_PRESETS) {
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
