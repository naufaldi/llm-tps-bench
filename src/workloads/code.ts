import type { Workload } from './types';
export const code: Workload = {
  id: 'code',
  description: 'Code generation (~300 in / ~800 out)',
  maxOutputTokens: 800,
  buildMessages: () => ({
    system: 'You are an expert Go programmer. Output only Go code, no commentary.',
    user: 'Write a thread-safe LRU cache in Go with the following requirements:\n- Generic over key type (comparable) and value type (any)\n- Configurable capacity\n- O(1) Get and Put\n- Use sync.Mutex for concurrency\n- Include a small test in a _test.go file using the standard library only\n- No external dependencies',
  }),
};
