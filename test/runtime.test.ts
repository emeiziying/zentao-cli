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

function createMemoryIo(options: {stdoutIsTTY?: boolean; stderrIsTTY?: boolean} = {}): {
  io: {
    stdout: {write(chunk: string): void; isTTY?: boolean};
    stderr: {write(chunk: string): void; isTTY?: boolean};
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
      stdout: {write(chunk: string) { stdout.push(chunk); }, isTTY: options.stdoutIsTTY},
      stderr: {write(chunk: string) { stderr.push(chunk); }, isTTY: options.stderrIsTTY},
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

function getCodePointWidth(codePoint: number): number {
  if (
    codePoint === 0 ||
    codePoint < 32 ||
    (codePoint >= 0x7f && codePoint < 0xa0) ||
    (codePoint >= 0x0300 && codePoint <= 0x036f) ||
    (codePoint >= 0x1ab0 && codePoint <= 0x1aff) ||
    (codePoint >= 0x1dc0 && codePoint <= 0x1dff) ||
    (codePoint >= 0x20d0 && codePoint <= 0x20ff) ||
    (codePoint >= 0xfe00 && codePoint <= 0xfe0f) ||
    (codePoint >= 0xfe20 && codePoint <= 0xfe2f)
  ) {
    return 0;
  }

  if (
    codePoint >= 0x1100 &&
    (
      codePoint <= 0x115f ||
      codePoint === 0x2329 ||
      codePoint === 0x232a ||
      (codePoint >= 0x2e80 && codePoint <= 0x3247 && codePoint !== 0x303f) ||
      (codePoint >= 0x3250 && codePoint <= 0x4dbf) ||
      (codePoint >= 0x4e00 && codePoint <= 0xa4c6) ||
      (codePoint >= 0xa960 && codePoint <= 0xa97c) ||
      (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
      (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
      (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
      (codePoint >= 0xfe30 && codePoint <= 0xfe6b) ||
      (codePoint >= 0xff01 && codePoint <= 0xff60) ||
      (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
      (codePoint >= 0x1b000 && codePoint <= 0x1b001) ||
      (codePoint >= 0x1f200 && codePoint <= 0x1f251) ||
      (codePoint >= 0x1f300 && codePoint <= 0x1faff) ||
      (codePoint >= 0x20000 && codePoint <= 0x3fffd)
    )
  ) {
    return 2;
  }

  return 1;
}

function getDisplayWidth(value: string): number {
  let width = 0;
  for (const char of value) {
    width += getCodePointWidth(char.codePointAt(0) ?? 0);
  }
  return width;
}

function padNumber(value: number): string {
  return String(value).padStart(2, '0');
}

function formatExpectedLocalDateTime(value: string): string {
  const date = new Date(value);
  return [
    date.getFullYear(),
    padNumber(date.getMonth() + 1),
    padNumber(date.getDate()),
  ].join('-') + ` ${padNumber(date.getHours())}:${padNumber(date.getMinutes())}:${padNumber(date.getSeconds())}`;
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

test('runCli forwards whoami query params for undocumented task field access', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setToken('https://zentao.example.com', 'admin', 'token-1');
  const io = createMemoryIo();

  const exitCode = await runCli(['whoami', '--param', 'fields=task'], {
    env: {},
    io: io.io,
    configStore,
    keychain,
    fetchImpl: async (input, init) => {
      const url = input instanceof URL ? input : new URL(String(input));
      assert.equal(url.pathname, '/api.php/v1/user');
      assert.equal(url.searchParams.get('fields'), 'task');
      assert.equal(init?.method, 'GET');
      return jsonResponse({task: {id: 9, name: 'Current task'}});
    },
  });

  assert.equal(exitCode, 0);
  assert.equal(io.stdout.join('').trim(), '{"ok":true,"action":"whoami","user":{"task":{"id":9,"name":"Current task"}}}');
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
  assert.match(output, /zentao whoami \[--param key=value\]/);
  assert.match(output, /--json\s+Force JSON output\./);
  assert.match(output, /--format <type>\s+Set output format: json, table, text\./);
});

test('runCli renders list output as a table in TTY mode by default', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setToken('https://zentao.example.com', 'admin', 'token-1');
  const io = createMemoryIo({stdoutIsTTY: true});

  const exitCode = await runCli(['products', 'list'], {
    env: {},
    io: io.io,
    configStore,
    keychain,
    fetchImpl: async () =>
      jsonResponse({
        products: [
          {id: 1, name: 'Alpha', status: 'normal', type: 'product'},
          {id: 2, name: 'Beta', status: 'closed', type: 'product'},
        ],
        page: 1,
        total: 2,
        limit: 20,
      }),
  });

  const output = io.stdout.join('');
  assert.equal(exitCode, 0);
  assert.match(output, /products total=2 page=1 limit=20/);
  assert.match(output, /\bid\b/);
  assert.match(output, /\bname\b/);
  assert.doesNotMatch(output, /"resource":"products"/);
});

test('runCli renders detail output as text in TTY mode by default', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setToken('https://zentao.example.com', 'admin', 'token-1');
  const io = createMemoryIo({stdoutIsTTY: true});

  const exitCode = await runCli(['products', 'get', '1'], {
    env: {},
    io: io.io,
    configStore,
    keychain,
    fetchImpl: async () =>
      jsonResponse({
        id: 1,
        name: 'Alpha',
        status: 'normal',
        type: 'product',
      }),
  });

  const output = io.stdout.join('');
  assert.equal(exitCode, 0);
  assert.match(output, /^products #1/m);
  assert.match(output, /^id: 1$/m);
  assert.match(output, /^name: Alpha$/m);
  assert.doesNotMatch(output, /"item":/);
});

test('runCli keeps request output as json in TTY mode by default', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setToken('https://zentao.example.com', 'admin', 'token-1');
  const io = createMemoryIo({stdoutIsTTY: true});

  const exitCode = await runCli(['request', '/users'], {
    env: {},
    io: io.io,
    configStore,
    keychain,
    fetchImpl: async () => jsonResponse([{id: 1, name: 'Alpha'}]),
  });

  assert.equal(exitCode, 0);
  assert.equal(io.stdout.join('').trim(), '[{"id":1,"name":"Alpha"}]');
});

test('runCli supports explicit json output in TTY mode', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setToken('https://zentao.example.com', 'admin', 'token-1');
  const io = createMemoryIo({stdoutIsTTY: true});

  const exitCode = await runCli(['products', 'list', '--json'], {
    env: {},
    io: io.io,
    configStore,
    keychain,
    fetchImpl: async () =>
      jsonResponse({
        products: [{id: 1, name: 'Alpha'}],
        page: 1,
        total: 1,
        limit: 20,
      }),
  });

  assert.equal(exitCode, 0);
  assert.match(io.stdout.join(''), /"resource":"products"/);
});

test('runCli aligns table columns for wide CJK characters', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setToken('https://zentao.example.com', 'admin', 'token-1');
  const io = createMemoryIo({stdoutIsTTY: true});

  const exitCode = await runCli(['projects', 'list'], {
    env: {},
    io: io.io,
    configStore,
    keychain,
    fetchImpl: async () =>
      jsonResponse({
        projects: [
          {id: 1, name: 'AI+电力交易现货算法平台', status: 'doing', type: 'project', pri: 1},
          {id: 2, name: 'B-iSolar', status: 'wait', type: 'project', pri: 1},
        ],
        page: 1,
        total: 2,
        limit: 20,
      }),
  });

  assert.equal(exitCode, 0);

  const lines = io.stdout.join('').trimEnd().split('\n');
  const headerLine = lines[1];
  const firstRow = lines[3];
  const secondRow = lines[4];
  const statusDisplayColumn = getDisplayWidth(headerLine.split('status')[0] ?? '');

  assert.equal(getDisplayWidth(firstRow.split('doing')[0] ?? ''), statusDisplayColumn);
  assert.equal(getDisplayWidth(secondRow.split('wait')[0] ?? ''), statusDisplayColumn);
});

test('runCli formats time fields in table output', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setToken('https://zentao.example.com', 'admin', 'token-1');
  const io = createMemoryIo({stdoutIsTTY: true});
  const openedDate = '2026-03-04T09:46:26Z';

  const exitCode = await runCli(['projects', 'list'], {
    env: {},
    io: io.io,
    configStore,
    keychain,
    fetchImpl: async () =>
      jsonResponse({
        projects: [
          {id: 1, name: 'AI+电力交易现货算法平台', status: 'doing', type: 'project', pri: 1, openedDate},
        ],
        page: 1,
        total: 1,
        limit: 20,
      }),
  });

  const output = io.stdout.join('');
  assert.equal(exitCode, 0);
  assert.doesNotMatch(output, /T09:46:26Z/);
  assert.match(output, new RegExp(formatExpectedLocalDateTime(openedDate).replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')));
});

test('runCli formats time fields in detail text output', async () => {
  const configStore = new MemoryConfigStore({
    version: 1,
    baseUrl: 'https://zentao.example.com',
    account: 'admin',
  });
  const keychain = new MemoryKeychain();
  await keychain.setToken('https://zentao.example.com', 'admin', 'token-1');
  const io = createMemoryIo({stdoutIsTTY: true});
  const openedDate = '2026-03-04T23:30:00Z';

  const exitCode = await runCli(['projects', 'get', '1'], {
    env: {},
    io: io.io,
    configStore,
    keychain,
    fetchImpl: async () =>
      jsonResponse({
        id: 1,
        name: 'AI+电力交易现货算法平台',
        openedDate,
        deadline: '2026-03-10',
      }),
  });

  const output = io.stdout.join('');
  assert.equal(exitCode, 0);
  assert.match(output, new RegExp(`^openedDate: ${formatExpectedLocalDateTime(openedDate).replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}$`, 'm'));
  assert.match(output, /^deadline: 2026-03-10$/m);
});
