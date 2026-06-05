import type { SseEvent } from '../providers/types';

function* parseSseBlock(block: string): Generator<SseEvent> {
  if (!block.trim()) return;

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
  if (!data || data === '[DONE]') return;

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(data);
  } catch {
    return;
  }

  if (parsed.error && typeof parsed.error === 'object') {
    const e = parsed.error as { message?: string; code?: string };
    yield {
      type: 'error',
      message: e.message ?? 'unknown error',
      ...(e.code !== undefined ? { code: e.code } : {}),
    };
    return;
  }

  if (Array.isArray(parsed.choices)) {
    const choice = parsed.choices[0] as { delta?: { content?: string } } | undefined;
    const text = choice?.delta?.content;
    if (text) {
      yield { type: 'delta', text };
      return;
    }
    const usage = parsed.usage as {
      completion_tokens?: number;
      prompt_tokens?: number;
      completion_tokens_details?: { reasoning_tokens?: number };
    } | undefined;
    if (usage && typeof usage.completion_tokens === 'number') {
      const reasoning = usage.completion_tokens_details?.reasoning_tokens ?? 0;
      if (reasoning > 0) {
        const completion = usage.completion_tokens;
        yield {
          type: 'done',
          usage: {
            outputTokens: completion,
            finalTokens: Math.max(0, completion - reasoning),
            thinkTokens: reasoning,
            ...(usage.prompt_tokens !== undefined ? { inputTokens: usage.prompt_tokens } : {}),
          },
        };
      } else {
        yield {
          type: 'done',
          usage: {
            outputTokens: usage.completion_tokens,
            ...(usage.prompt_tokens !== undefined ? { inputTokens: usage.prompt_tokens } : {}),
          },
        };
      }
      return;
    }
    return;
  }

  if (eventName === 'response.output_text.delta' && typeof parsed.delta === 'string') {
    yield { type: 'delta', text: parsed.delta };
    return;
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

export async function* parseSseStream(body: string): AsyncIterable<SseEvent> {
  const normalized = body.replace(/\r\n/g, '\n');
  const blocks = normalized.split(/\n\n+/);
  for (const block of blocks) {
    yield* parseSseBlock(block);
  }
}

export async function* parseSseResponseStream(
  body: ReadableStream<Uint8Array>,
): AsyncIterable<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

      let sep = buffer.indexOf('\n\n');
      while (sep !== -1) {
        const block = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        yield* parseSseBlock(block);
        sep = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      yield* parseSseStream(buffer);
    }
  } finally {
    reader.releaseLock();
  }
}
