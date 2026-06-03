import type { SseEvent } from '../providers/types';

export async function* parseSseStream(body: string): AsyncIterable<SseEvent> {
  const blocks = body.split(/\n\n+/);
  for (const block of blocks) {
    if (!block.trim()) continue;

    let eventName: string | undefined;
    const dataLines: string[] = [];
    for (const line of block.split(/\n/)) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    const data = dataLines.join('\n');
    if (!data) continue;
    if (data === '[DONE]') continue;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(data);
    } catch {
      continue;
    }

    if (parsed.error && typeof parsed.error === 'object') {
      const e = parsed.error as { message?: string; code?: string };
      yield {
        type: 'error',
        message: e.message ?? 'unknown error',
        ...(e.code !== undefined ? { code: e.code } : {}),
      };
      continue;
    }

    if (Array.isArray(parsed.choices)) {
      const choice = parsed.choices[0] as { delta?: { content?: string } } | undefined;
      const text = choice?.delta?.content;
      if (text) {
        yield { type: 'delta', text };
        continue;
      }
      const usage = parsed.usage as { completion_tokens?: number; prompt_tokens?: number } | undefined;
      if (usage && typeof usage.completion_tokens === 'number') {
        yield {
          type: 'done',
          usage: {
            outputTokens: usage.completion_tokens,
            ...(usage.prompt_tokens !== undefined ? { inputTokens: usage.prompt_tokens } : {}),
          },
        };
        continue;
      }
      continue;
    }

    if (eventName === 'response.output_text.delta' && typeof parsed.delta === 'string') {
      yield { type: 'delta', text: parsed.delta };
      continue;
    }

    if (eventName === 'response.completed' && parsed.response && typeof parsed.response === 'object') {
      const resp = parsed.response as { usage?: { output_tokens?: number; input_tokens?: number } };
      if (resp.usage && typeof resp.usage.output_tokens === 'number') {
        yield {
          type: 'done',
          usage: {
            outputTokens: resp.usage.output_tokens,
            ...(resp.usage.input_tokens !== undefined ? { inputTokens: resp.usage.input_tokens } : {}),
          },
        };
      }
    }
  }
}
