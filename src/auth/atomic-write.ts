import { writeFile, rename, chmod } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function atomicWriteJson(path: string, data: unknown): Promise<void> {
  const dir = dirname(path);
  const tmp = join(dir, `.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`);
  await writeFile(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  await rename(tmp, path);
  await chmod(path, 0o600);
}
