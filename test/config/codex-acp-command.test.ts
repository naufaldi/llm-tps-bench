import { describe, it, expect } from 'bun:test';
import { isCodexAcpSpawnAvailable, resolveCodexAcpCommand } from '../../src/config/codex-acp-command';

describe('resolveCodexAcpCommand', () => {
  it('returns a non-empty spawn command when available', async () => {
    const available = await isCodexAcpSpawnAvailable();
    const command = await resolveCodexAcpCommand();
    if (available) {
      expect(command).not.toBeNull();
      expect(command!.length).toBeGreaterThan(0);
    } else {
      expect(command).toBeNull();
    }
  });
});
