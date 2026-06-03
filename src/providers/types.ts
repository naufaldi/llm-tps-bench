export type SseEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; usage: { outputTokens: number; inputTokens?: number } }
  | { type: 'error'; message: string; code?: string };
