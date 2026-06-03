import { describe, it, expect } from 'bun:test';
import { parseArgs } from '../../src/cli/args';

describe('parseArgs', () => {
  it('parses --flag value pairs', () => {
    const r = parseArgs(['--provider', 'codex', '--runs', '5']);
    expect(r.flags.provider).toBe('codex');
    expect(r.flags.runs).toBe(5);
  });
  it('parses --flag=value', () => {
    const r = parseArgs(['--provider=minimax']);
    expect(r.flags.provider).toBe('minimax');
  });
  it('parses --flag a,b,c as comma-separated', () => {
    const r = parseArgs(['--workload', 'short,code']);
    expect(r.flags.workload).toEqual(['short', 'code']);
  });
  it('parses --no-flag as false', () => {
    const r = parseArgs(['--no-warmup']);
    expect(r.flags.warmup).toBe(false);
  });
  it('parses repeated --flag as array', () => {
    const r = parseArgs(['--workload', 'short', '--workload', 'long']);
    expect(r.flags.workload).toEqual(['short', 'long']);
  });
  it('returns positional args separately', () => {
    const r = parseArgs(['bench', '--provider', 'codex']);
    expect(r.positionals).toEqual(['bench']);
  });
});
