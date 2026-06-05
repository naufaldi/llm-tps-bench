import { describe, it, expect } from 'bun:test';
import { createThinkParseState, feedThinkParser, estimateTokens } from '../../src/metrics/think-parser';

const OPEN = '<' + 'think' + '>';
const CLOSE = '<' + '/' + 'think' + '>';

describe('think-parser', () => {
  it('splits think and final text across chunks', () => {
    let state = createThinkParseState();
    state = feedThinkParser(state, `Hello ${OPEN}reason`);
    state = feedThinkParser(state, `ing${CLOSE} world`);
    expect(state.thinkText).toBe('reasoning');
    expect(state.finalText).toBe('Hello  world');
  });

  it('parses redacted_thinking tags (MiniMax M3)', () => {
    let state = createThinkParseState();
    state = feedThinkParser(state, 'A <think>think');
    state = feedThinkParser(state, 'ing</think> B');
    expect(state.thinkText).toBe('thinking');
    expect(state.finalText).toBe('A  B');
  });

  it('estimateTokens uses chars/4', () => {
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('')).toBe(0);
  });
});
