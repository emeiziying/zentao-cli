export const APP_NAME = 'zentao-cli';
export const CONFIG_VERSION = 1 as const;
export const API_PREFIX = '/api.php/v1';
export const DEFAULT_TIMEOUT_MS = 30_000;
export const PASSWORD_SERVICE = 'zentao-cli.password';
export const TOKEN_SERVICE = 'zentao-cli.token';

export const ENV_KEYS = {
  baseUrl: 'ZENTAO_BASE_URL',
  account: 'ZENTAO_ACCOUNT',
  password: 'ZENTAO_PASSWORD',
  token: 'ZENTAO_TOKEN',
} as const;

export const LIST_RESOURCES = [
  'products',
  'projects',
  'executions',
  'stories',
  'bugs',
  'tasks',
  'users',
] as const;

export const GET_RESOURCES = LIST_RESOURCES;

export type ListResource = (typeof LIST_RESOURCES)[number];
export type GetResource = (typeof GET_RESOURCES)[number];
