import { existsSync, readFileSync } from 'node:fs';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CODEX_DEFAULT_MODEL } from './codex-models';

const CODEX_AUTH_PATH = join(homedir(), '.codex', 'auth.json');
const CODEX_CONFIG_PATH = join(homedir(), '.codex', 'config.toml');
const CODEX_DEFAULT_INSTRUCTIONS = 'You are a helpful assistant.';

export async function codexAuthFileExists(): Promise<boolean> {
  try {
    await access(CODEX_AUTH_PATH);
    return true;
  } catch {
    return false;
  }
}

function readCodexConfigToml(): string | undefined {
  if (!existsSync(CODEX_CONFIG_PATH)) return undefined;
  return readFileSync(CODEX_CONFIG_PATH, 'utf8');
}

function readTomlString(raw: string, key: string): string | undefined {
  const quoted = raw.match(new RegExp(`^${key}\\s*=\\s*"([^"]+)"`, 'm'));
  if (quoted?.[1]) return quoted[1];
  const bare = raw.match(new RegExp(`^${key}\\s*=\\s*'([^']+)'`, 'm'));
  if (bare?.[1]) return bare[1];
  return undefined;
}

export function readCodexConfigModel(): string {
  const raw = readCodexConfigToml();
  if (!raw) return CODEX_DEFAULT_MODEL;
  return readTomlString(raw, 'model') ?? CODEX_DEFAULT_MODEL;
}

export function readCodexConfigInstructions(): string {
  const raw = readCodexConfigToml();
  if (!raw) return CODEX_DEFAULT_INSTRUCTIONS;
  return (
    readTomlString(raw, 'developer_instructions') ??
    readTomlString(raw, 'instructions') ??
    CODEX_DEFAULT_INSTRUCTIONS
  );
}

export function readCodexConfigReasoningEffort(): string | undefined {
  const raw = readCodexConfigToml();
  if (!raw) return undefined;
  return readTomlString(raw, 'model_reasoning_effort');
}
