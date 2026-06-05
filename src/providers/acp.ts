import type { Provider, ProviderRequest, SseEvent, AuthContext } from './types';
import type { ProviderPreset } from '../config/types';

export function createAcpProvider(preset: ProviderPreset & { command: string[] }): Provider {
  return {
    id: preset.id,
    adapter: 'acp',
    displayName: preset.displayName,
    defaultModel: preset.defaultModel,
    availableModels: preset.availableModels,
    available: async () => {
      const cmd = preset.command[0];
      if (!cmd) return false;
      const proc = Bun.spawn(['which', cmd], { stdout: 'pipe', stderr: 'ignore' });
      const code = await proc.exited;
      return code === 0;
    },
    loadAuth: async () => ({
      kind: 'acp',
      command: preset.command,
    }),
    send: async function* (_request: ProviderRequest, _auth: AuthContext): AsyncIterable<SseEvent> {
      yield {
        type: 'error',
        message: `ACP adapter for ${preset.id} requires @agentclientprotocol/sdk (not yet wired)`,
      };
    },
  };
}
