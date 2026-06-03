import type { Workload } from './types';
export const long: Workload = {
  id: 'long',
  description: 'Detailed explainer (~200 in / ~1500 out)',
  maxOutputTokens: 1500,
  buildMessages: () => ({
    system: 'You are a patient technical writer.',
    user: 'Explain how a CPU works in detail. Cover the fetch-decode-execute cycle, pipelining, branch prediction, and cache hierarchy (L1/L2/L3). Use paragraphs, not bullet points.',
  }),
};
