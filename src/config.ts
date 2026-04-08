import os from 'node:os';
import path from 'node:path';
import {mkdir, readFile, rm, writeFile} from 'node:fs/promises';

import {APP_NAME, CONFIG_VERSION} from './constants.ts';
import {CliError} from './errors.ts';
import type {StoredConfig} from './types.ts';

export interface ConfigStoreOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  homeDir?: string;
}

export interface ConfigPaths {
  dir: string;
  file: string;
}

export function normalizeBaseUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new CliError('INVALID_ARGUMENT', 'Base URL cannot be empty.');
  }

  let normalized: URL;
  try {
    normalized = new URL(trimmed);
  } catch (error) {
    throw new CliError('INVALID_ARGUMENT', `Invalid base URL: ${input}`, {cause: error});
  }

  normalized.hash = '';
  normalized.search = '';
  normalized.pathname = normalized.pathname
    .replace(/\/api\.php\/v1\/?$/u, '')
    .replace(/\/api\.php\/?$/u, '')
    .replace(/\/+$/u, '');

  return normalized.toString().replace(/\/$/u, '');
}

export function getConfigPaths(options: ConfigStoreOptions = {}): ConfigPaths {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const homeDir = options.homeDir ?? os.homedir();

  const root = env.XDG_CONFIG_HOME
    ? env.XDG_CONFIG_HOME
    : platform === 'darwin'
      ? path.join(homeDir, 'Library', 'Application Support')
      : path.join(homeDir, '.config');

  const dir = path.join(root, APP_NAME);
  return {
    dir,
    file: path.join(dir, 'config.json'),
  };
}

export class ConfigStore {
  readonly paths: ConfigPaths;

  constructor(options: ConfigStoreOptions = {}) {
    this.paths = getConfigPaths(options);
  }

  async load(): Promise<StoredConfig | null> {
    try {
      const contents = await readFile(this.paths.file, 'utf8');
      const parsed = JSON.parse(contents) as Partial<StoredConfig>;

      if (
        parsed.version !== CONFIG_VERSION ||
        typeof parsed.baseUrl !== 'string' ||
        typeof parsed.account !== 'string'
      ) {
        throw new CliError('MISSING_CONFIGURATION', 'Config file is invalid or outdated.');
      }

      return {
        version: CONFIG_VERSION,
        baseUrl: normalizeBaseUrl(parsed.baseUrl),
        account: parsed.account,
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async save(config: Omit<StoredConfig, 'version'>): Promise<StoredConfig> {
    const normalized: StoredConfig = {
      version: CONFIG_VERSION,
      baseUrl: normalizeBaseUrl(config.baseUrl),
      account: config.account,
    };

    await mkdir(this.paths.dir, {recursive: true});
    await writeFile(this.paths.file, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
    return normalized;
  }

  async remove(): Promise<void> {
    await rm(this.paths.file, {force: true});
  }
}
