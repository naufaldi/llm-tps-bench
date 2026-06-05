import { test, expect, beforeAll } from 'bun:test';
import { spawnSync } from 'bun';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIST = resolve(import.meta.dir, '../dist/llm-tps');

beforeAll(() => {
  const result = spawnSync({
    cmd: ['bun', 'run', 'build'],
    cwd: resolve(import.meta.dir, '..'),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (result.exitCode !== 0) {
    throw new Error(`build failed: ${result.stderr.toString()}`);
  }
});

test('build: dist/llm-tps exists', () => {
  expect(existsSync(DIST)).toBe(true);
});

test('build: dist/llm-tps has bun shebang', () => {
  const head = readFileSync(DIST, 'utf8').slice(0, 30);
  expect(head).toStartWith('#!/usr/bin/env bun');
});

test('build: dist/llm-tps --version', () => {
  const result = spawnSync({
    cmd: [DIST, '--version'],
    env: { ...process.env, NO_COLOR: '1' },
  });
  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toBe('llm-tps 0.1.0\n');
});
