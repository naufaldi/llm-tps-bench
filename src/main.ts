#!/usr/bin/env bun
const VERSION = '0.1.0';

function main(argv: string[]): void {
  const cmd = argv[0];

  if (cmd === '--version' || cmd === '-v') {
    console.log(`llm-tps ${VERSION}`);
    return;
  }

  if (cmd === 'help' || cmd === '--help' || cmd === '-h' || cmd === undefined) {
    printHelp();
    return;
  }

  console.error(`Unknown command: ${cmd}`);
  printHelp();
  process.exit(1);
}

function printHelp(): void {
  console.log(`llm-tps ${VERSION}

Usage: llm-tps <command> [options]

Commands:
  bench     Run the benchmark suite
  history   Show past benchmark runs
  help      Show this help

Run "llm-tps help <command>" for command-specific help.`);
}

main(process.argv.slice(2));
