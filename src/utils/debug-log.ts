import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const DEBUG_DIR = '.llm-tps-bench-debug';
const LOG_FILE = join(DEBUG_DIR, 'run.log');

export function isDebugEnabled(): boolean {
  return process.env.LLM_TPS_DEBUG === '1' || process.env.LLM_TPS_DEBUG === 'true';
}

export async function debugLog(
  scope: string,
  message: string,
  data?: unknown,
  opts?: { always?: boolean },
): Promise<void> {
  if (!opts?.always && !isDebugEnabled()) return;
  await mkdir(DEBUG_DIR, { recursive: true });
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    scope,
    message,
    ...(data !== undefined ? { data } : {}),
  });
  await appendFile(LOG_FILE, `${line}\n`, 'utf8');
}
