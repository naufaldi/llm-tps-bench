import type { Workload } from './types';
export const short: Workload = {
  id: 'short',
  description: 'Quick factual answer (~50 in / ~200 out)',
  maxOutputTokens: 200,
  buildMessages: () => ({ user: 'Explain a mutex in exactly three sentences. Be concise.' }),
};
