import {readFile} from 'node:fs/promises';

import {ENV_KEYS, LIST_RESOURCES, type ListResource} from './constants.ts';
import {ConfigStore, normalizeBaseUrl} from './config.ts';
import {CliError} from './errors.ts';
import {ApiClient} from './http.ts';
import {MacOsKeychain, type KeychainLike} from './keychain.ts';
import {normalizeGetEnvelope, normalizeListEnvelope} from './normalize.ts';
import {resolveSuccessOutputMode, writeCommandResult} from './output.ts';
import {parseCliArgs} from './parser.ts';
import type {ParsedCommand, RuntimeCredentials} from './types.ts';

export interface RuntimeIO {
  stdout: {write(chunk: string): void; isTTY?: boolean};
  stderr: {write(chunk: string): void; isTTY?: boolean};
  stdin: {
    isTTY?: boolean;
    setEncoding?(encoding: BufferEncoding): void;
    [Symbol.asyncIterator](): AsyncIterableIterator<string | Buffer>;
  };
}

export interface RuntimeDependencies {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  io?: RuntimeIO;
  configStore?: ConfigStore;
  keychain?: KeychainLike;
  fetchImpl?: typeof fetch;
}

interface AuthContext {
  baseUrl: string;
  account?: string;
  password?: string;
  token?: string;
}

function getResourcePath(resource: ListResource, command: ParsedCommand): string {
  switch (resource) {
    case 'products':
      return command.kind === 'list' ? '/products' : `/products/${command.id}`;
    case 'projects':
      return command.kind === 'list' ? '/projects' : `/projects/${command.id}`;
    case 'executions':
      return command.kind === 'list'
        ? `/projects/${command.flags.project}/executions`
        : `/executions/${command.id}`;
    case 'stories':
      return command.kind === 'list'
        ? `/products/${command.flags.product}/stories`
        : `/stories/${command.id}`;
    case 'bugs':
      return command.kind === 'list'
        ? `/products/${command.flags.product}/bugs`
        : `/bugs/${command.id}`;
    case 'tasks':
      return command.kind === 'list'
        ? `/executions/${command.flags.execution}/tasks`
        : `/tasks/${command.id}`;
    case 'users':
      return command.kind === 'list' ? '/users' : `/users/${command.id}`;
  }
}

function getResourceScope(resource: ListResource, command: ParsedCommand): Record<string, number> | null {
  if (command.kind !== 'list') return null;
  switch (resource) {
    case 'executions':
      if (!command.flags.project) {
        throw new CliError('MISSING_ARGUMENT', '`executions list` requires --project <id>.');
      }
      return {project: command.flags.project};
    case 'stories':
      if (!command.flags.product) {
        throw new CliError('MISSING_ARGUMENT', '`stories list` requires --product <id>.');
      }
      return {product: command.flags.product};
    case 'bugs':
      if (!command.flags.product) {
        throw new CliError('MISSING_ARGUMENT', '`bugs list` requires --product <id>.');
      }
      return {product: command.flags.product};
    case 'tasks':
      if (!command.flags.execution) {
        throw new CliError('MISSING_ARGUMENT', '`tasks list` requires --execution <id>.');
      }
      return {execution: command.flags.execution};
    default:
      return null;
  }
}

async function readStdin(io: RuntimeIO['stdin']): Promise<string> {
  io.setEncoding?.('utf8');
  let buffer = '';
  for await (const chunk of io) {
    buffer += chunk.toString();
  }
  return buffer;
}

function resolveField(
  explicitValue: string | undefined,
  envValue: string | undefined,
  configValue: string | undefined
): string | undefined {
  return explicitValue ?? envValue ?? configValue;
}

function parseBody(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody);
  } catch (error) {
    throw new CliError('INVALID_BODY', 'Request body must be valid JSON.', {cause: error});
  }
}

export function getHelpText(resource?: string): string {
  const shared = `
Output defaults:
  Wrapped commands use table/text in TTY mode and JSON in non-TTY mode.
  \`request\` stays JSON by default unless you explicitly set --format.

Global options:
  --json                Force JSON output.
  --format <type>       Set output format: json, table, text.
  --pretty              Force pretty JSON output.
  --raw                 Return upstream JSON for wrapped resource commands.
  --base-url <url>      Override ${ENV_KEYS.baseUrl}.
  --account <name>      Override ${ENV_KEYS.account}.
  --token <token>       Override ${ENV_KEYS.token}.
  --param key=value     Repeatable query parameter.
  --help                Show help.
`;

  if (resource && LIST_RESOURCES.includes(resource as ListResource)) {
    return `${resource} commands:
  zentao ${resource} list [scope options] [--page <n>] [--limit <n>] [--param k=v]
  zentao ${resource} get <id>

Scope options:
  executions list       requires --project <id>
  stories list          requires --product <id>
  bugs list             requires --product <id>
  tasks list            requires --execution <id>

${shared}`;
  }

  return `zentao

Commands:
  zentao login --base-url <url> --account <account> [--password-stdin]
  zentao logout
  zentao whoami [--param key=value]
  zentao config show
  zentao products list|get
  zentao projects list|get
  zentao executions list --project <id>
  zentao executions get <id>
  zentao stories list --product <id>
  zentao stories get <id>
  zentao bugs list --product <id>
  zentao bugs get <id>
  zentao tasks list --execution <id>
  zentao tasks get <id>
  zentao users list|get
  zentao request <path> [--method GET] [--param key=value] [--body <json-or-@file>]

Examples:
  zentao login --base-url https://zentao.example.com --account admin --password-stdin
  zentao whoami --param fields=task --pretty
  zentao products list --page 1 --limit 20
  zentao stories list --product 3 --pretty
  zentao request /products/1/stories --param status=unclosed --pretty

${shared}`;
}

async function resolveCredentials(
  command: ParsedCommand,
  configStore: ConfigStore,
  keychain: KeychainLike,
  env: NodeJS.ProcessEnv
): Promise<RuntimeCredentials> {
  const storedConfig = await configStore.load();
  const baseUrl = resolveField(command.flags.baseUrl, env[ENV_KEYS.baseUrl], storedConfig?.baseUrl);
  const account = resolveField(command.flags.account, env[ENV_KEYS.account], storedConfig?.account);
  const normalizedBaseUrl = baseUrl ? normalizeBaseUrl(baseUrl) : undefined;

  let token = command.flags.token ?? env[ENV_KEYS.token];
  let password = env[ENV_KEYS.password];

  if (normalizedBaseUrl && account) {
    token ??= (await keychain.getToken(normalizedBaseUrl, account)) ?? undefined;
    password ??= (await keychain.getPassword(normalizedBaseUrl, account)) ?? undefined;
  }

  return {
    baseUrl: normalizedBaseUrl,
    account,
    token,
    password,
  };
}

async function authenticateIfNeeded(
  context: AuthContext,
  keychain: KeychainLike,
  fetchImpl: typeof fetch
): Promise<AuthContext> {
  if (!context.baseUrl) throw new CliError('MISSING_CONFIGURATION', 'A Zentao base URL is required.');
  if (context.token) return context;
  if (!context.account || !context.password) {
    throw new CliError(
      'NOT_AUTHENTICATED',
      'No saved token is available. Run `zentao login` or provide ZENTAO_TOKEN.'
    );
  }

  const client = new ApiClient({baseUrl: context.baseUrl, fetchImpl});
  const token = await client.authenticate(context.account, context.password);
  await keychain.setToken(context.baseUrl, context.account, token);
  return {...context, token};
}

async function requestWithRefresh(
  context: AuthContext,
  keychain: KeychainLike,
  fetchImpl: typeof fetch,
  request: Parameters<ApiClient['request']>[0]
): Promise<{body: unknown; token: string}> {
  const authed = await authenticateIfNeeded(context, keychain, fetchImpl);
  const client = new ApiClient({baseUrl: authed.baseUrl, fetchImpl});

  try {
    const body = await client.request({...request, token: authed.token});
    return {body, token: authed.token!};
  } catch (error) {
    const cliError = error instanceof CliError ? error : new CliError('REQUEST_FAILED', 'Request failed.', {cause: error});
    if (
      cliError.code !== 'NOT_AUTHENTICATED' ||
      !authed.account ||
      !authed.password
    ) {
      throw cliError;
    }

    const refreshedToken = await client.authenticate(authed.account, authed.password);
    await keychain.setToken(authed.baseUrl, authed.account, refreshedToken);
    const body = await client.request({...request, token: refreshedToken});
    return {body, token: refreshedToken};
  }
}

async function handleLogin(
  command: ParsedCommand,
  deps: Required<Pick<RuntimeDependencies, 'fetchImpl'>> & {
    env: NodeJS.ProcessEnv;
    io: RuntimeIO;
    configStore: ConfigStore;
    keychain: KeychainLike;
  }
): Promise<Record<string, unknown>> {
  const credentials = await resolveCredentials(command, deps.configStore, deps.keychain, deps.env);
  if (!credentials.baseUrl) throw new CliError('MISSING_ARGUMENT', '`login` requires --base-url <url>.');
  if (!credentials.account) throw new CliError('MISSING_ARGUMENT', '`login` requires --account <account>.');

  let password = credentials.password;
  if (command.flags.passwordStdin) {
    password = (await readStdin(deps.io.stdin)).trim();
  }

  if (!password) {
    throw new CliError(
      'MISSING_ARGUMENT',
      '`login` needs a password from --password-stdin, ZENTAO_PASSWORD, or macOS Keychain.'
    );
  }

  const client = new ApiClient({baseUrl: credentials.baseUrl, fetchImpl: deps.fetchImpl});
  const token = await client.authenticate(credentials.account, password);

  await deps.configStore.save({
    baseUrl: credentials.baseUrl,
    account: credentials.account,
  });
  await deps.keychain.setPassword(credentials.baseUrl, credentials.account, password);
  await deps.keychain.setToken(credentials.baseUrl, credentials.account, token);

  return {
    ok: true,
    action: 'login',
    baseUrl: credentials.baseUrl,
    account: credentials.account,
    tokenStored: true,
    passwordStored: true,
  };
}

async function handleLogout(
  command: ParsedCommand,
  deps: {
    env: NodeJS.ProcessEnv;
    configStore: ConfigStore;
    keychain: KeychainLike;
  }
): Promise<Record<string, unknown>> {
  const credentials = await resolveCredentials(command, deps.configStore, deps.keychain, deps.env);
  const hadConfig = (await deps.configStore.load()) !== null;

  if (credentials.baseUrl && credentials.account) {
    await deps.keychain.deletePassword(credentials.baseUrl, credentials.account);
    await deps.keychain.deleteToken(credentials.baseUrl, credentials.account);
  }

  await deps.configStore.remove();

  return {
    ok: true,
    action: 'logout',
    cleared: {
      config: hadConfig,
      keychain: Boolean(credentials.baseUrl && credentials.account),
    },
  };
}

async function handleConfigShow(
  command: ParsedCommand,
  deps: {
    env: NodeJS.ProcessEnv;
    configStore: ConfigStore;
    keychain: KeychainLike;
  }
): Promise<Record<string, unknown>> {
  const credentials = await resolveCredentials(command, deps.configStore, deps.keychain, deps.env);
  return {
    ok: true,
    action: 'config.show',
    config: {
      baseUrl: credentials.baseUrl ?? null,
      account: credentials.account ?? null,
      hasPassword: Boolean(credentials.password),
      hasToken: Boolean(credentials.token),
      configPath: deps.configStore.paths.file,
    },
  };
}

async function handleWhoAmI(
  command: ParsedCommand,
  deps: {
    env: NodeJS.ProcessEnv;
    configStore: ConfigStore;
    keychain: KeychainLike;
    fetchImpl: typeof fetch;
  }
): Promise<Record<string, unknown>> {
  const credentials = await resolveCredentials(command, deps.configStore, deps.keychain, deps.env);
  if (!credentials.baseUrl) throw new CliError('MISSING_CONFIGURATION', 'No Zentao base URL is configured.');

  const {body} = await requestWithRefresh(
    credentials as AuthContext,
    deps.keychain,
    deps.fetchImpl,
    {
      path: '/user',
      query: command.flags.params,
    }
  );

  return {
    ok: true,
    action: 'whoami',
    user: body,
  };
}

async function handleResourceCommand(
  command: ParsedCommand,
  deps: {
    env: NodeJS.ProcessEnv;
    configStore: ConfigStore;
    keychain: KeychainLike;
    fetchImpl: typeof fetch;
  }
): Promise<Record<string, unknown> | unknown> {
  const resource = command.resource as ListResource;
  const credentials = await resolveCredentials(command, deps.configStore, deps.keychain, deps.env);
  if (!credentials.baseUrl) throw new CliError('MISSING_CONFIGURATION', 'No Zentao base URL is configured.');

  const scope = getResourceScope(resource, command);
  const query = {...command.flags.params};
  if (command.flags.page !== undefined) query.page = String(command.flags.page);
  if (command.flags.limit !== undefined) query.limit = String(command.flags.limit);

  const {body} = await requestWithRefresh(
    credentials as AuthContext,
    deps.keychain,
    deps.fetchImpl,
    {
      path: getResourcePath(resource, command),
      query,
    }
  );

  if (command.flags.raw) return body;
  return command.kind === 'list'
    ? normalizeListEnvelope(resource, body, scope)
    : normalizeGetEnvelope(resource, command.id!, body);
}

async function parseRequestBody(bodyOption: string): Promise<unknown> {
  if (!bodyOption.startsWith('@')) return parseBody(bodyOption);
  const fileContents = await readFile(bodyOption.slice(1), 'utf8');
  return parseBody(fileContents);
}

async function handleRawRequest(
  command: ParsedCommand,
  deps: {
    env: NodeJS.ProcessEnv;
    configStore: ConfigStore;
    keychain: KeychainLike;
    fetchImpl: typeof fetch;
  }
): Promise<unknown> {
  const credentials = await resolveCredentials(command, deps.configStore, deps.keychain, deps.env);
  if (!credentials.baseUrl) throw new CliError('MISSING_CONFIGURATION', 'No Zentao base URL is configured.');
  if (!command.path) throw new CliError('MISSING_ARGUMENT', '`request` requires a path.');

  const body = command.flags.body ? await parseRequestBody(command.flags.body) : undefined;
  const {body: responseBody} = await requestWithRefresh(
    credentials as AuthContext,
    deps.keychain,
    deps.fetchImpl,
    {
      method: command.flags.method ?? 'GET',
      path: command.path,
      query: command.flags.params,
      body,
    }
  );

  return responseBody;
}

export async function runCli(argv: string[], dependencies: RuntimeDependencies = {}): Promise<number> {
  const env = dependencies.env ?? process.env;
  const io = dependencies.io ?? {
    stdout: process.stdout,
    stderr: process.stderr,
    stdin: process.stdin,
  };
  const configStore = dependencies.configStore ?? new ConfigStore({env, platform: dependencies.platform});
  const keychain = dependencies.keychain ?? new MacOsKeychain({platform: dependencies.platform});
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const command = parseCliArgs(argv);

  if (command.kind === 'help') {
    io.stdout.write(getHelpText(command.resource));
    return 0;
  }

  let result: unknown;
  switch (command.kind) {
    case 'login':
      result = await handleLogin(command, {env, io, configStore, keychain, fetchImpl});
      break;
    case 'logout':
      result = await handleLogout(command, {env, configStore, keychain});
      break;
    case 'config-show':
      result = await handleConfigShow(command, {env, configStore, keychain});
      break;
    case 'whoami':
      result = await handleWhoAmI(command, {env, configStore, keychain, fetchImpl});
      break;
    case 'list':
    case 'get':
      result = await handleResourceCommand(command, {env, configStore, keychain, fetchImpl});
      break;
    case 'request':
      result = await handleRawRequest(command, {env, configStore, keychain, fetchImpl});
      break;
  }

  const outputMode = resolveSuccessOutputMode(command, io.stdout.isTTY);
  writeCommandResult(io.stdout, result, command, outputMode);
  return 0;
}
