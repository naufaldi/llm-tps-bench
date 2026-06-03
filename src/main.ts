#!/usr/bin/env bun
import { parseArgs } from './cli/args';
import { runBench, type OutputFormat } from './cli/commands/bench';
import { listProviders, getProvider } from './providers/registry';
import { listWorkloadIds, type WorkloadId } from './workloads';
import { printErrorAndExit } from './errors/handler';
import type { Provider, ProviderId } from './providers/types';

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

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}

async function runBenchCommand(flags: Record<string, unknown>): Promise<{ exitCode: number }> {
  const allProviders = listProviders();
  const requested = (flags.provider as string | string[] | undefined) ?? 'all';
  const providers = resolveProviders(requested, allProviders);

  const requestedWorkloads = (flags.workload as string | string[] | undefined) ?? listWorkloadIds();
  const workloads = resolveWorkloads(requestedWorkloads);

  const runs = Number(flags.runs ?? 3);
  const warmup = flags.warmup === false ? false : true;
  const output = (flags.output as OutputFormat | undefined) ?? 'table';
  const outFile = flags.out as string | undefined;
  const modelOverride = flags.model as string | undefined;

  if (modelOverride) {
    for (const p of providers) {
      if (!p.availableModels.includes(modelOverride)) {
        throw new Error(`Model ${modelOverride} not available on ${p.id}; options: ${p.availableModels.join(', ')}`);
      }
    }
  }

  const { exitCode } = await runBench({
    providers: modelOverride ? providers.map((p) => ({ ...p, defaultModel: modelOverride })) : providers,
    workloads, runs, warmup, output,
    ...(outFile !== undefined ? { outFile } : {}),
  });
  return { exitCode };
}

function resolveProviders(requested: string | string[], all: Provider[]): Provider[] {
  const ids = (Array.isArray(requested) ? requested : [requested]).flatMap((s) => s.split(','));
  if (ids.includes('all')) return all;
  return ids.map((id) => getProvider(id as ProviderId));
}

function resolveWorkloads(requested: string | string[]): WorkloadId[] {
  const ids = (Array.isArray(requested) ? requested : [requested]).flatMap((s) => s.split(','));
  return ids as WorkloadId[];
}

function printHelp(command?: string): void {
  if (command === 'bench') {
    console.log(`llm-tps bench

Usage: llm-tps bench [options]

Options:
  --provider <id|all>    minimax, codex, or "all" (default: all)
  --workload <id>[,<id>] short, long, code (default: all)
  --runs <N>             measured runs per (provider, workload) (default: 3)
  --no-warmup            skip the warmup call
  --model <name>         override default model for all selected providers
  --output <fmt>         table, json, csv, markdown (default: table)
  --out <file>           write output to file instead of stdout`);
    return;
  }
  console.log(`llm-tps ${VERSION}

Usage: llm-tps <command> [options]

Commands:
  bench     Run the benchmark suite
  history   Show past benchmark runs
  help      Show this help

Run "llm-tps help <command>" for command-specific help.`);
}

main(process.argv.slice(2));
