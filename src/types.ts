export interface StoredConfig {
  version: 1;
  baseUrl: string;
  account: string;
}

export interface RuntimeOverrides {
  baseUrl?: string;
  account?: string;
  token?: string;
}

export interface RuntimeCredentials {
  baseUrl?: string;
  account?: string;
  token?: string;
  password?: string;
}

export interface RequestSpec {
  method?: string;
  path: string;
  query?: Record<string, string>;
  body?: unknown;
  token?: string;
  timeoutMs?: number;
}

export type OutputFormat = 'json' | 'table' | 'text';
export type ResolvedOutputFormat = 'json' | 'json-pretty' | 'table' | 'text';

export interface ParsedFlagValues {
  baseUrl?: string;
  account?: string;
  token?: string;
  page?: number;
  limit?: number;
  project?: number;
  product?: number;
  execution?: number;
  method?: string;
  body?: string;
  format?: OutputFormat;
  params: Record<string, string>;
  json: boolean;
  raw: boolean;
  pretty: boolean;
  help: boolean;
  passwordStdin: boolean;
}

export interface ParsedCommand {
  kind:
    | 'help'
    | 'login'
    | 'logout'
    | 'config-show'
    | 'whoami'
    | 'list'
    | 'get'
    | 'request';
  resource?: string;
  id?: number;
  path?: string;
  flags: ParsedFlagValues;
}
