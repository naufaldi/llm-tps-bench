export interface AuthSession {
  accessToken: string;
  expiresAt?: number;
  refreshToken?: string;
  region?: string;
  raw: unknown;
}

export interface MmxAuth {
  type: 'oauth' | 'apikey';
  accessToken?: string;
  apiKey?: string;
  refreshToken?: string;
  expiresAt?: number;
}

export interface MmxConfig {
  region?: string;
  auth: MmxAuth;
}
