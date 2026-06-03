import { TpsError } from '../errors/base';

export class ProviderHttpError extends TpsError {
  constructor(provider: string, status: number, body: string) {
    super('PROVIDER_HTTP', `${provider} HTTP ${status}: ${body.slice(0, 200)}`);
  }
}

export class RateLimitError extends TpsError {
  constructor(provider: string, body: string) {
    super('PROVIDER_RATE_LIMIT', `${provider} rate limited: ${body.slice(0, 200)}`, 'Wait and retry, or use a smaller workload.');
  }
}

export class NetworkError extends TpsError {
  constructor(provider: string, cause: string) {
    super('PROVIDER_NETWORK', `${provider} network error: ${cause}`);
  }
}
