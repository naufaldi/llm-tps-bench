const THINK_TAG_PAIRS: ReadonlyArray<{ open: string; close: string }> = [
  { open: '<' + 'think' + '>', close: '<' + '/' + 'think' + '>' },
  { open: '<think>', close: '</think>' },
];

export interface ThinkParseState {
  inThink: boolean;
  thinkText: string;
  finalText: string;
  buffer: string;
  closeTag?: string;
}

export function createThinkParseState(): ThinkParseState {
  return { inThink: false, thinkText: '', finalText: '', buffer: '' };
}

function findTag(text: string, tag: string, from = 0): number {
  const lower = text.toLowerCase();
  const needle = tag.toLowerCase();
  return lower.indexOf(needle, from);
}

function findEarliestOpenTag(text: string): { index: number; open: string; close: string } | undefined {
  let best: { index: number; open: string; close: string } | undefined;
  for (const pair of THINK_TAG_PAIRS) {
    const idx = findTag(text, pair.open);
    if (idx === -1) continue;
    if (best === undefined || idx < best.index) {
      best = { index: idx, open: pair.open, close: pair.close };
    }
  }
  return best;
}

export function feedThinkParser(state: ThinkParseState, chunk: string): ThinkParseState {
  const text = state.buffer + chunk;
  let rest = text;
  const next: ThinkParseState = { ...state, buffer: '' };

  while (rest.length > 0) {
    if (next.inThink && next.closeTag) {
      const close = findTag(rest, next.closeTag);
      if (close === -1) {
        next.thinkText += rest;
        return next;
      }
      next.thinkText += rest.slice(0, close);
      rest = rest.slice(close + next.closeTag.length);
      next.inThink = false;
      delete next.closeTag;
      continue;
    }

    const openMatch = findEarliestOpenTag(rest);
    if (!openMatch) {
      next.finalText += rest;
      return next;
    }
    next.finalText += rest.slice(0, openMatch.index);
    rest = rest.slice(openMatch.index + openMatch.open.length);
    next.inThink = true;
    next.closeTag = openMatch.close;
  }

  return next;
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.round(text.length / 4));
}
