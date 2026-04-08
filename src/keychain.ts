import {execFile as execFileCallback} from 'node:child_process';
import {promisify} from 'node:util';

import {PASSWORD_SERVICE, TOKEN_SERVICE} from './constants.ts';
import {CliError} from './errors.ts';
import {normalizeBaseUrl} from './config.ts';

const execFile = promisify(execFileCallback);

export interface ExecFileLike {
  (
    file: string,
    args: string[],
    options?: {encoding?: BufferEncoding; maxBuffer?: number}
  ): Promise<{stdout: string; stderr: string}>;
}

export interface KeychainLike {
  getPassword(baseUrl: string, account: string): Promise<string | null>;
  setPassword(baseUrl: string, account: string, password: string): Promise<void>;
  deletePassword(baseUrl: string, account: string): Promise<void>;
  getToken(baseUrl: string, account: string): Promise<string | null>;
  setToken(baseUrl: string, account: string, token: string): Promise<void>;
  deleteToken(baseUrl: string, account: string): Promise<void>;
}

function buildSecurityAccount(baseUrl: string, account: string): string {
  return `${normalizeBaseUrl(baseUrl)}#${account}`;
}

function isNotFoundError(error: unknown): boolean {
  const stderr = (error as {stderr?: string}).stderr ?? '';
  const message = error instanceof Error ? error.message : '';
  return stderr.includes('could not be found') || message.includes('could not be found');
}

export class MacOsKeychain implements KeychainLike {
  private readonly binary: string;
  private readonly exec: ExecFileLike;
  private readonly platform: NodeJS.Platform;

  constructor(options: {binary?: string; exec?: ExecFileLike; platform?: NodeJS.Platform} = {}) {
    this.binary = options.binary ?? '/usr/bin/security';
    this.exec = options.exec ?? execFile;
    this.platform = options.platform ?? process.platform;
  }

  private ensureSupportedPlatform(): void {
    if (this.platform !== 'darwin') {
      throw new CliError(
        'UNSUPPORTED_PLATFORM',
        'macOS Keychain is only available on darwin. Use environment variables on this platform.'
      );
    }
  }

  private async getSecret(service: string, baseUrl: string, account: string): Promise<string | null> {
    this.ensureSupportedPlatform();
    try {
      const {stdout} = await this.exec(this.binary, [
        'find-generic-password',
        '-a',
        buildSecurityAccount(baseUrl, account),
        '-s',
        service,
        '-w',
      ]);
      return stdout.trim() || null;
    } catch (error) {
      if (isNotFoundError(error)) return null;
      throw new CliError('KEYCHAIN_ERROR', `Unable to read ${service} from macOS Keychain.`, {
        cause: error,
      });
    }
  }

  private async setSecret(
    service: string,
    baseUrl: string,
    account: string,
    secret: string
  ): Promise<void> {
    this.ensureSupportedPlatform();
    try {
      await this.exec(this.binary, [
        'add-generic-password',
        '-a',
        buildSecurityAccount(baseUrl, account),
        '-s',
        service,
        '-w',
        secret,
        '-U',
      ]);
    } catch (error) {
      throw new CliError('KEYCHAIN_ERROR', `Unable to save ${service} to macOS Keychain.`, {
        cause: error,
      });
    }
  }

  private async deleteSecret(service: string, baseUrl: string, account: string): Promise<void> {
    this.ensureSupportedPlatform();
    try {
      await this.exec(this.binary, [
        'delete-generic-password',
        '-a',
        buildSecurityAccount(baseUrl, account),
        '-s',
        service,
      ]);
    } catch (error) {
      if (isNotFoundError(error)) return;
      throw new CliError('KEYCHAIN_ERROR', `Unable to delete ${service} from macOS Keychain.`, {
        cause: error,
      });
    }
  }

  async getPassword(baseUrl: string, account: string): Promise<string | null> {
    return this.getSecret(PASSWORD_SERVICE, baseUrl, account);
  }

  async setPassword(baseUrl: string, account: string, password: string): Promise<void> {
    await this.setSecret(PASSWORD_SERVICE, baseUrl, account, password);
  }

  async deletePassword(baseUrl: string, account: string): Promise<void> {
    await this.deleteSecret(PASSWORD_SERVICE, baseUrl, account);
  }

  async getToken(baseUrl: string, account: string): Promise<string | null> {
    return this.getSecret(TOKEN_SERVICE, baseUrl, account);
  }

  async setToken(baseUrl: string, account: string, token: string): Promise<void> {
    await this.setSecret(TOKEN_SERVICE, baseUrl, account, token);
  }

  async deleteToken(baseUrl: string, account: string): Promise<void> {
    await this.deleteSecret(TOKEN_SERVICE, baseUrl, account);
  }
}
