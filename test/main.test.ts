import { test, expect } from 'bun:test';
import { spawnSync } from 'bun';

function runCli(args: string[]): { stdout: string; stderr: string; exitCode: number } {
  const result = spawnSync({
    cmd: ['bun', 'run', 'src/main.ts', ...args],
    env: { ...process.env, NO_COLOR: '1' },
  });
  return {
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
    exitCode: result.exitCode,
  };
}

test('CLI: --version prints version', () => {
  const { stdout, exitCode } = runCli(['--version']);
  expect(exitCode).toBe(0);
  expect(stdout).toBe('llm-tps 0.1.0\n');
});

test('CLI: help prints usage', () => {
  const { stdout, exitCode } = runCli(['help']);
  expect(exitCode).toBe(0);
  expect(stdout).toContain('Usage: llm-tps <command> [options]');
  expect(stdout).toContain('Commands:');
});

test('CLI: unknown command exits 1 and prints help', () => {
  const { stderr, exitCode } = runCli(['foo']);
  expect(exitCode).toBe(1);
  expect(stderr).toContain('Unknown command: foo');
});
