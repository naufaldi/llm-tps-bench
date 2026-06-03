import { TpsError } from './base';

export class AuthMissingError extends TpsError {
  constructor(path: string, hint: string) {
    super('AUTH_MISSING', `Auth file not found: ${path}`, hint);
  }
}

export class AuthExpiredError extends TpsError {
  constructor(provider: string, hint: string) {
    super('AUTH_EXPIRED', `${provider} auth expired and refresh failed`, hint);
  }
}

export class AuthScopeError extends TpsError {
  constructor(provider: string, hint: string) {
    super('AUTH_SCOPE', `${provider} only has raw API key auth; subscription auth required`, hint);
  }
}
