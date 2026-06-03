import type { Provider } from './types';
export const minimaxProvider: Provider = {
  id: 'minimax',
  displayName: 'minimax',
  defaultModel: 'MiniMax-M3',
  availableModels: ['MiniMax-M3', 'MiniMax-M2.7-highspeed', 'MiniMax-M2.7'],
  loadAuth: async () => { throw new Error('not implemented'); },
  refreshAuth: async (s) => s,
  send: async function* () { throw new Error('not implemented'); }, // eslint-disable-line require-yield
};
