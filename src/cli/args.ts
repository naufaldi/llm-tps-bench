export interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | number | boolean | string[]>;
}

export function parseArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: ParsedArgs['flags'] = {};

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;

    if (arg.startsWith('--no-')) {
      flags[arg.slice(5)] = false;
      continue;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = coerce(arg.slice(eq + 1), flags[arg.slice(2, eq)]);
        continue;
      }
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = coerce(next, flags[key]);
        i++;
      }
      continue;
    }
    positionals.push(arg);
  }
  return { positionals, flags };
}

function coerce(val: string, prev: unknown): string | number | boolean | string[] {
  if (prev !== undefined) {
    if (Array.isArray(prev)) {
      if (val.includes(',')) return [...prev, ...val.split(',')];
      return [...prev, val];
    }
    if (typeof prev === 'string' && prev.includes(',')) {
      return [...prev.split(','), val];
    }
    return [String(prev), val];
  }
  if (val.includes(',')) return val.split(',');
  if (/^-?\d+(\.\d+)?$/.test(val)) return Number(val);
  if (val === 'true') return true;
  if (val === 'false') return false;
  return val;
}
