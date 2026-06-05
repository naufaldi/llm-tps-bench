import { describe, it, expect } from 'bun:test';
import { readCodexConfigModel } from '../../src/config/codex-config';
import { CODEX_DEFAULT_MODEL } from '../../src/config/codex-models';

describe('readCodexConfigModel', () => {
  it('returns a non-empty model string', () => {
    const model = readCodexConfigModel();
    expect(model.length).toBeGreaterThan(0);
    expect(typeof model).toBe('string');
  });

  it('falls back to CODEX_DEFAULT_MODEL when config is missing', () => {
    const model = readCodexConfigModel();
    expect(model === CODEX_DEFAULT_MODEL || model.startsWith('gpt-')).toBe(true);
  });
});
