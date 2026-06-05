#!/usr/bin/env bun
import { parseArgs } from './cli/args';
import { debugLog } from './utils/debug-log';

function isBenignCursorHttp2Error(reason: unknown): boolean {
  const msg = reason instanceof Error ? reason.message : String(reason);
  return (
    msg.includes('NGHTTP2_FRAME_SIZE_ERROR') ||
    msg.includes('ERR_HTTP2_STREAM_ERROR') ||
    msg.includes('Stream closed with error code')
  );
}

function suppressBenignCursorHttp2(reason: unknown): boolean {
  if (!isBenignCursorHttp2Error(reason)) return false;
  void debugLog('main', 'suppressed cursor SDK HTTP/2 stream error', {
    error: reason instanceof Error ? reason.message : String(reason),
  }, { always: true });
  return true;
}

process.on('unhandledRejection', (reason) => {
  suppressBenignCursorHttp2(reason);
});

process.on('uncaughtException', (err) => {
  if (suppressBenignCursorHttp2(err)) return;
  throw err;
});
import { runBench, type OutputFormat } from './cli/commands/bench';
import { runProviders } from './cli/commands/providers';
import { runHistory } from './cli/commands/history';
import { resolveProviders } from './providers/registry';
import { type WorkloadId } from './workloads';
import { printErrorAndExit } from './errors/handler';
import type { AdapterKind } from './config/types';
import { DEFAULT_MAX_TOKENS } from './config/presets';
import type { Provider } from './providers/types';

const VERSION = '0.1.0';

function main(argv: string[]): void {
  const { positionals, flags } = parseArgs(argv);
  const cmd = positionals[0];

  if (cmd === '--version' || cmd === '-v' || flags.version === true || flags.v === true) {
    console.log(`llm-tps ${VERSION}`);
    return;
  }
  if (cmd === 'help' || cmd === '--help' || cmd === '-h' || cmd === undefined || flags.help === true || flags.h === true) {
    printHelp(positionals[1]);
    return;
  }

  if (cmd === 'bench') {
    runBenchCommand(flags).then(({ exitCode }) => process.exit(exitCode), (e) => printErrorAndExit(e));
    return;
  }

  if (cmd === 'providers') {
    const doctor = positionals[1] === 'doctor' || flags.doctor === true;
    runProviders(doctor).then(() => process.exit(0), (e) => printErrorAndExit(e));
    return;
  }

  if (cmd === 'history') {
    runHistoryCommand(flags).then(({ exitCode }) => process.exit(exitCode), (e) => printErrorAndExit(e));
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}

function parseMaxTokens(flags: Record<string, unknown>): number[] {
  const raw = flags['max-tokens'] ?? flags.maxTokens;
  if (raw === undefined) return [...DEFAULT_MAX_TOKENS];
  const parts = Array.isArray(raw) ? raw.map(String) : String(raw).split(',');
  return parts.map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n) && n > 0);
}

async function runBenchCommand(flags: Record<string, unknown>): Promise<{ exitCode: number }> {
  const adapter = flags.adapter as AdapterKind | undefined;
  const requested = (flags.provider as string | string[] | undefined) ?? 'all';
  const providers = await resolveProviders(requested, adapter);

  if (providers.length === 0) {
    console.error('No providers available. Run `llm-tps providers` to see status.');
    process.exit(3);
  }

  const workload = (flags.workload as WorkloadId | undefined) ?? 'long';
  const maxTokensList = parseMaxTokens(flags);
  const runs = Number(flags.runs ?? 3);
  const warmup = flags.warmup === false ? false : true;
  const output = (flags.output as OutputFormat | undefined) ?? 'table';
  const outFile = flags.out as string | undefined;
  const verbose = flags.verbose === true;
  const modelOverride = flags.model as string | undefined;

  const resolved = applyModelOverride(providers, modelOverride);

  const { exitCode } = await runBench({
    providers: resolved,
    workload,
    maxTokensList,
    runs,
    warmup,
    output,
    verbose,
    ...(outFile !== undefined ? { outFile } : {}),
  });
  return { exitCode };
}

async function runHistoryCommand(flags: Record<string, unknown>): Promise<{ exitCode: number }> {
  const last = Number(flags.last ?? 20);
  const provider = flags.provider as string | undefined;
  const since = flags.since as string | undefined;
  const trend = Boolean(flags.trend);
  return runHistory({
    last,
    trend,
    ...(provider !== undefined ? { provider } : {}),
    ...(since !== undefined ? { since } : {}),
  });
}

function applyModelOverride(providers: Provider[], model?: string): Provider[] {
  if (!model) return providers;
  for (const p of providers) {
    if (!p.availableModels.includes(model)) {
      throw new Error(`Model ${model} not available on ${p.id}; options: ${p.availableModels.join(', ')}`);
    }
  }
  return providers.map((p) => ({ ...p, defaultModel: model }));
}

function printHelp(command?: string): void {
  if (command === 'bench') {
    console.log(`llm-tps bench

Usage: llm-tps bench [options]

Runs max_tokens sweep (default 200,500,1000) and prints the north-star TPS table.

Options:
  --provider <id|all>    Provider preset id (default: all available)
  --model <name>         Override default model
  --max-tokens <list>    Comma-separated sweep (default: 200,500,1000)
  --workload <id>        short, long, code (default: long)
  --runs <N>             measured runs per row (default: 3; +1 warmup)
  --no-warmup            skip warmup call
  --adapter <kind>       filter by adapter kind
  --output <fmt>         table, json, csv, markdown (default: table)
  --out <file>           write output to file
  --verbose              per-row stderr detail`);
    return;
  }
  if (command === 'providers') {
    console.log(`llm-tps providers [doctor]

Lists configured providers and availability.`);
    return;
  }
  if (command === 'history') {
    console.log(`llm-tps history [options]

Show past benchmark runs from ~/.llm-tps-bench/history.jsonl.

Options:
  --last <N>         Show last N entries (default: 20)
  --provider <id>    Filter by provider preset id
  --since <dur>      Filter entries since duration (e.g. 1d, 12h, 30m)
  --trend            Per-day median TPS trend view`);
    return;
  }
  console.log(`llm-tps ${VERSION}

Usage: llm-tps <command> [options]

Commands:
  bench       Run benchmark (north-star TPS table)
  providers   List configured providers
  history     Show past benchmark runs
  help        Show this help

Run "llm-tps help <command>" for command-specific help.`);
}

main(process.argv.slice(2));
