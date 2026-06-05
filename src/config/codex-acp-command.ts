const CODEX_ACP_PACKAGE = '@zed-industries/codex-acp';

async function which(cmd: string): Promise<boolean> {
  const proc = Bun.spawn(['which', cmd], { stdout: 'pipe', stderr: 'ignore' });
  return (await proc.exited) === 0;
}

async function npxRunsPackage(npxPath: string): Promise<boolean> {
  const proc = Bun.spawn([npxPath, '--yes', CODEX_ACP_PACKAGE, '--help'], {
    stdout: 'ignore',
    stderr: 'ignore',
  });
  const code = await proc.exited;
  return code === 0;
}

async function findWorkingNpx(): Promise<string | undefined> {
  const proc = Bun.spawn(['which', '-a', 'npx'], { stdout: 'pipe', stderr: 'ignore' });
  const text = await new Response(proc.stdout).text();
  await proc.exited;
  for (const line of text.split('\n')) {
    const path = line.trim();
    if (!path) continue;
    if (await npxRunsPackage(path)) return path;
  }
  return undefined;
}

export async function resolveCodexAcpCommand(): Promise<string[] | null> {
  if (await which('codex-acp')) return ['codex-acp'];
  if (await which('bunx')) return ['bunx', '--yes', CODEX_ACP_PACKAGE];
  const npx = await findWorkingNpx();
  if (npx) return [npx, '--yes', CODEX_ACP_PACKAGE];
  return null;
}

export async function isCodexAcpSpawnAvailable(): Promise<boolean> {
  return (await resolveCodexAcpCommand()) !== null;
}
