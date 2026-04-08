import test from 'node:test';
import assert from 'node:assert/strict';

import {ConfigStore} from '../src/config.ts';
import {runCli} from '../src/runtime.ts';
import type {StoredConfig} from '../src/types.ts';

class MemoryConfigStore extends ConfigStore {
  private config: StoredConfig | null;

  constructor(config: StoredConfig | null) {
    super({
      env: {XDG_CONFIG_HOME: '/tmp/zentao-cli-tests'},
      platform: 'darwin',
      homeDir: '/tmp',
    });
    this.config = config;
  }

  override async load(): Promise<StoredConfig | null> {
    return this.config;
  }

  override async save(config: Omit<StoredConfig, 'version'>): Promise<StoredConfig> {
    this.config = {version: 1, ...config};
    return this.config;
  }

  override async remove(): Promise<void> {
    this.config = null;
  }
}

class MemoryKeychain {
  readonly passwordMap = new Map<string, string>();
  readonly tokenMap = new Map<string, string>();

  private key(baseUrl: string, account: string): string {
    return `${baseUrl}#${account}`;
  }

  async getPassword(baseUrl: string, account: string): Promise<string | null> {
    return this.passwordMap.get(this.key(baseUrl, account)) ?? null;
  }

  async setPassword(baseUrl: string, account: string, password: string): Promise<void> {
    this.passwordMap.set(this.key(baseUrl, account), password);
  }

  async deletePassword(baseUrl: string, account: string): Promise<void> {
    this.passwordMap.delete(this.key(baseUrl, account));
  }

  async getToken(baseUrl: string, account: string): Promise<string | null> {
    return this.tokenMap.get(this.key(baseUrl, account)) ?? null;
  }

  async setToken(baseUrl: string, account: string, token: string): Promise<void> {
    this.tokenMap.set(this.key(baseUrl, account), token);
  }

  async deleteToken(baseUrl: string, account: string): Promise<void> {
    this.tokenMap.delete(this.key(baseUrl, account));
  }
}

function createMemoryIo(): {
  io: {
    stdout: {write(chunk: string): void};
    stderr: {write(chunk: string): void};
    stdin: AsyncIterableIterator<string> & {setEncoding(encoding: BufferEncoding): void};
  };
  stdout: string[];
  stderr: string[];
} {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const stdin: AsyncIterableIterator<string> & {setEncoding(encoding: BufferEncoding): void} = {
    setEncoding() {},
    async next() {
      return {done: true, value: undefined};
    },
    [Symbol.asyncIterator]() {
      return this;
    },
  };

  return {
    io: {
      stdout: {write(chunk: string) { stdout.push(chunk); }},
      stderr: {write(chunk: string) { stderr.push(chunk); }},
      stdin,
    },
    stdout,
    stderr,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {'content-type': 'application/json'},
  });
}

test('runCli performs login and persists credentials', async () => {
  const configStore = new MemoryConfigStore(null);
  const keychain = new MemoryKeychain();
  const io = createMemoryIo();
  io.io.stdin = {
    setEncoding() {},
    done: false,
    async next() {
      if (this.done) return {done: true, value: undefined};
      this.done = true;
      return {done: false, value: 'secret\n'};
    },
    [Symbol.asyncIterator]() {
      return this;
    },
  } as AsyncIterableIterator<string> & {setEncoding(encoding: BufferEncoding): void; done: boolean};

  const exitCode = await runCli(
    ['login', '--base-url', 'https://zentao.example.com', '--account', 'admin', '--password-stdin'],
    {
      env: {},
      io: io.io,
      configStore,
      keychain,
      fetchImpl: async (_input, init) => {
        const parsed = JSON.parse(String(init?.body));
        assert.deepEqual(parsed, {account: 'admin', password: 'secret'});
        return jsonResponse({token: 'token-1'});
      },
    }
  );

  assert.equal(exitCode, 0);
  assert.equal(await keychain.getPassword('https://zentao.example.com', 'admin'), 'secret');
  assert.equal(await keychain.getToken('https://zentao.example.com', 'admin'), 'token-1');
  assert.match(io.stdout.join(''), /"action":"login"/);
});

test('runCli refreshes token after a 401 once', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setPassword('https://zentao.example.com', 'admin', 'secret');
  await keychain.setToken('https://zentao.example.com', 'admin', 'expired');
  const io = createMemoryIo();

  let requestCount = 0;
  const exitCode = await runCli(['products', 'list'], {
    env: {},
    io: io.io,
    configStore,
    keychain,
    fetchImpl: async (input, init) => {
      const url = input instanceof URL ? input.toString() : String(input);
      if (url.endsWith('/api.php/v1/tokens')) {
        return jsonResponse({token: 'fresh-token'});
      }

      requestCount += 1;
      if (requestCount === 1) {
        assert.equal(new Headers(init?.headers).get('Token'), 'expired');
        return jsonResponse({message: 'expired'}, 401);
      }

      assert.equal(new Headers(init?.headers).get('Token'), 'fresh-token');
      return jsonResponse({products: [{id: 1}], page: 1, total: 1, limit: 20});
    },
  });

  assert.equal(exitCode, 0);
  assert.equal(await keychain.getToken('https://zentao.example.com', 'admin'), 'fresh-token');
  assert.match(io.stdout.join(''), /"resource":"products"/);
});

test('runCli passes through request command body and params', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setToken('https://zentao.example.com', 'admin', 'token-1');
  const io = createMemoryIo();

  const exitCode = await runCli(
    ['request', '/products/1/stories', '--method', 'POST', '--param', 'status=unclosed', '--body', '{"name":"Story"}'],
    {
      env: {},
      io: io.io,
      configStore,
      keychain,
      fetchImpl: async (input, init) => {
        const url = input instanceof URL ? input : new URL(String(input));
        assert.equal(url.pathname, '/api.php/v1/products/1/stories');
        assert.equal(url.searchParams.get('status'), 'unclosed');
        assert.equal(init?.method, 'POST');
        assert.deepEqual(JSON.parse(String(init?.body)), {name: 'Story'});
        return jsonResponse({ok: 1});
      },
    }
  );

  assert.equal(exitCode, 0);
  assert.equal(io.stdout.join('').trim(), '{"ok":1}');
});

test('runCli resolves env overrides before config values in config show', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'stored-user',
  });
  const keychain = new MemoryKeychain();
  const io = createMemoryIo();

  await runCli(['config', 'show'], {
    env: {
      ZENTAO_BASE_URL: 'https://override.example.com/',
      ZENTAO_ACCOUNT: 'env-user',
      ZENTAO_TOKEN: 'env-token',
    },
    io: io.io,
    configStore,
    keychain,
  });

  const output = JSON.parse(io.stdout.join(''));
  assert.equal(output.config.baseUrl, 'https://override.example.com');
  assert.equal(output.config.account, 'env-user');
  assert.equal(output.config.hasToken, true);
});

test('runCli help output uses zentao as the only command name', async () => {
  const io = createMemoryIo();

  const exitCode = await runCli(['--help'], {
    env: {},
    io: io.io,
  });

  const output = io.stdout.join('');
  assert.equal(exitCode, 0);
  assert.match(output, /\bzentao login\b/);
  assert.doesNotMatch(output, /\bzentao-cli login\b/);
});
