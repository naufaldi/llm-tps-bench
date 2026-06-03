import { TpsError } from './base';
import { AuthMissingError, AuthExpiredError, AuthScopeError } from './auth';

export interface FormattedError {
  exitCode: number;
  message: string;
}

export function formatError(err: unknown): FormattedError {
  if (err instanceof TpsError) {
    let exitCode = 4;
    if (err instanceof AuthMissingError || err instanceof AuthExpiredError || err instanceof AuthScopeError) {
      exitCode = 3;
    }
    const hint = err.hint ? `\n  → ${err.hint}` : '';
    return { exitCode, message: `${err.message}${hint}` };
  }
  if (err instanceof Error) return { exitCode: 4, message: err.message };
  return { exitCode: 4, message: String(err) };
}

export function printErrorAndExit(err: unknown): never {
  const { exitCode, message } = formatError(err);
  console.error(message);
  process.exit(exitCode);
}
