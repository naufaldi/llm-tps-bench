import { mkdir, readFile, appendFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { HistoryEntry } from './types';

const DEFAULT_DIR = join(homedir(), '.llm-tps-bench');
const DEFAULT_FILE = join(DEFAULT_DIR, 'history.jsonl');

export function historyPath(): string {
  return process.env.LLM_TPS_HISTORY ?? DEFAULT_FILE;
}

export async function appendEntry(entry: HistoryEntry): Promise<void> {
  const path = historyPath();
  const dir = join(path, '..');
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
  }
  await appendFile(path, JSON.stringify(entry) + '\n', { mode: 0o600 });
}

export interface ReadFilter {
  last?: number;
  provider?: string;
  sinceMs?: number;
}

export async function readEntries(filter: ReadFilter = {}): Promise<HistoryEntry[]> {
  const path = historyPath();
  if (!existsSync(path)) return [];
  const statResult = await stat(path);
  if (statResult.size === 0) return [];
  const text = await readFile(path, 'utf8');
  let entries = text
    .split('\n')
    .filter((l) => l.length > 0)
    .map((l) => JSON.parse(l) as HistoryEntry);

  if (filter.provider) entries = entries.filter((e) => e.provider === filter.provider);
  if (filter.sinceMs !== undefined) {
    const sinceMs = filter.sinceMs;
    entries = entries.filter((e) => new Date(e.ts).getTime() >= sinceMs);
  }
  if (filter.last !== undefined) entries = entries.slice(-filter.last);
  return entries;
}
