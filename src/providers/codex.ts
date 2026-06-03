import type { Provider } from './types';
export const codexProvider: Provider = {
  id: 'codex',
  displayName: 'codex',
  defaultModel: 'gpt-5-codex',
  availableModels: ['gpt-5-codex', 'gpt-5'],
  loadAuth: async () => { throw new Error('not implemented'); },
  refreshAuth: async (s) => s,
  send: async function* () { throw new Error('not implemented'); }, // eslint-disable-line require-yield
};
