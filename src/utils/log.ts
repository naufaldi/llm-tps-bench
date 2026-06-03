type Level = 'debug' | 'info' | 'warn' | 'error';
let level: Level = (process.env.LLM_TPS_LOG as Level) ?? 'info';
const order: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export function setLogLevel(l: Level): void { level = l; }
function shouldLog(l: Level): boolean { return order[l] >= order[level]; }

export const log = {
  debug(msg: string, ...rest: unknown[]): void { if (shouldLog('debug')) console.log(`[debug] ${msg}`, ...rest); },
  info(msg: string, ...rest: unknown[]): void { if (shouldLog('info')) console.log(msg, ...rest); },
  warn(msg: string, ...rest: unknown[]): void { if (shouldLog('warn')) console.warn(`[warn] ${msg}`, ...rest); },
  error(msg: string, ...rest: unknown[]): void { if (shouldLog('error')) console.error(`[error] ${msg}`, ...rest); },
};
