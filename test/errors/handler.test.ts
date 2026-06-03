import { describe, it, expect } from 'bun:test';
import { formatError } from '../../src/errors/handler';
import { AuthMissingError, AuthExpiredError, AuthScopeError } from '../../src/errors/auth';
import { TpsError } from '../../src/errors/base';

describe('formatError', () => {
  it('returns exit 3 for AuthMissingError with hint', () => {
    const e = new AuthMissingError('~/.mmx/config.json', 'Run `mmx auth login`');
    const out = formatError(e);
    expect(out.exitCode).toBe(3);
    expect(out.message).toContain('Auth file not found');
    expect(out.message).toContain('mmx auth login');
  });
  it('returns exit 3 for AuthExpiredError', () => {
    const out = formatError(new AuthExpiredError('codex', 'Run `codex login`'));
    expect(out.exitCode).toBe(3);
    expect(out.message).toContain('expired');
  });
  it('returns exit 3 for AuthScopeError', () => {
    const out = formatError(new AuthScopeError('codex', 'subscription OAuth only'));
    expect(out.exitCode).toBe(3);
  });
  it('returns exit 4 for generic TpsError', () => {
    const out = formatError(new TpsError('BOOM', 'something bad'));
    expect(out.exitCode).toBe(4);
    expect(out.message).toContain('something bad');
  });
  it('returns exit 4 for unknown Error', () => {
    const out = formatError(new Error('network gone'));
    expect(out.exitCode).toBe(4);
    expect(out.message).toBe('network gone');
  });
});
