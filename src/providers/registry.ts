import type { Provider, ProviderId } from './types';
import { minimaxProvider } from './minimax';
import { codexProvider } from './codex';

const REGISTRY: Record<ProviderId, Provider> = {
  minimax: minimaxProvider,
  codex: codexProvider,
};

export function getProvider(id: ProviderId): Provider {
  return REGISTRY[id];
}

export function listProviders(): Provider[] {
  return Object.values(REGISTRY);
}
