import {LIST_RESOURCES, type ListResource} from './constants.ts';
import {CliError} from './errors.ts';
import type {OutputFormat, ParsedCommand, ParsedFlagValues} from './types.ts';

interface OptionSpec {
  takesValue: boolean;
  multiple?: boolean;
}

const OPTION_SPECS: Record<string, OptionSpec> = {
  '--base-url': {takesValue: true},
  '--account': {takesValue: true},
  '--token': {takesValue: true},
  '--page': {takesValue: true},
  '--limit': {takesValue: true},
  '--project': {takesValue: true},
  '--product': {takesValue: true},
  '--execution': {takesValue: true},
  '--method': {takesValue: true},
  '--body': {takesValue: true},
  '--format': {takesValue: true},
  '--param': {takesValue: true, multiple: true},
  '--json': {takesValue: false},
  '--pretty': {takesValue: false},
  '--raw': {takesValue: false},
  '--help': {takesValue: false},
  '--password-stdin': {takesValue: false},
};

interface ParsedOptions {
  values: Record<string, string[]>;
  booleans: Set<string>;
  positionals: string[];
}

function parseIntegerOption(value: string | undefined, optionName: string): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new CliError('INVALID_ARGUMENT', `${optionName} must be a positive integer.`);
  }
  return parsed;
}

function parseKeyValuePairs(values: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const value of values) {
    const index = value.indexOf('=');
    if (index <= 0) {
      throw new CliError('INVALID_ARGUMENT', `Invalid --param value "${value}". Expected key=value.`);
    }

    result[value.slice(0, index)] = value.slice(index + 1);
  }

  return result;
}

function getLastValue(values: Record<string, string[]>, name: string): string | undefined {
  const items = values[name];
  return items?.[items.length - 1];
}

function parseOutputFormat(value: string | undefined): OutputFormat | undefined {
  if (value === undefined) return undefined;
  if (value === 'json' || value === 'table' || value === 'text') return value;
  throw new CliError('INVALID_ARGUMENT', '--format must be one of: json, table, text.');
}

function parseOptions(argv: string[]): ParsedOptions {
  const values: Record<string, string[]> = {};
  const booleans = new Set<string>();
  const positionals: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    if (!current.startsWith('--')) {
      positionals.push(current);
      continue;
    }

    const [rawName, inlineValue] = current.split('=', 2);
    const spec = OPTION_SPECS[rawName];
    if (!spec) throw new CliError('INVALID_ARGUMENT', `Unknown option: ${rawName}`);

    if (!spec.takesValue) {
      if (inlineValue !== undefined) {
        throw new CliError('INVALID_ARGUMENT', `${rawName} does not take a value.`);
      }
      booleans.add(rawName);
      continue;
    }

    let value = inlineValue;
    if (value === undefined) {
      index += 1;
      value = argv[index];
    }

    if (!value || value.startsWith('--')) {
      throw new CliError('MISSING_ARGUMENT', `${rawName} requires a value.`);
    }

    if (!spec.multiple && values[rawName]) {
      throw new CliError('INVALID_ARGUMENT', `${rawName} can only be provided once.`);
    }

    values[rawName] ??= [];
    values[rawName].push(value);
  }

  return {values, booleans, positionals};
}

function getFlags(options: ParsedOptions): ParsedFlagValues {
  return {
    baseUrl: getLastValue(options.values, '--base-url'),
    account: getLastValue(options.values, '--account'),
    token: getLastValue(options.values, '--token'),
    page: parseIntegerOption(getLastValue(options.values, '--page'), '--page'),
    limit: parseIntegerOption(getLastValue(options.values, '--limit'), '--limit'),
    project: parseIntegerOption(getLastValue(options.values, '--project'), '--project'),
    product: parseIntegerOption(getLastValue(options.values, '--product'), '--product'),
    execution: parseIntegerOption(getLastValue(options.values, '--execution'), '--execution'),
    method: getLastValue(options.values, '--method'),
    body: getLastValue(options.values, '--body'),
    format: parseOutputFormat(getLastValue(options.values, '--format')),
    params: parseKeyValuePairs(options.values['--param'] ?? []),
    json: options.booleans.has('--json'),
    raw: options.booleans.has('--raw'),
    pretty: options.booleans.has('--pretty'),
    help: options.booleans.has('--help'),
    passwordStdin: options.booleans.has('--password-stdin'),
  };
}

function validateOutputFlags(flags: ParsedFlagValues): void {
  if (flags.json && flags.format && flags.format !== 'json') {
    throw new CliError('INVALID_ARGUMENT', '`--json` cannot be combined with `--format table` or `--format text`.');
  }

  if (flags.pretty && flags.format && flags.format !== 'json') {
    throw new CliError('INVALID_ARGUMENT', '`--pretty` cannot be combined with `--format table` or `--format text`.');
  }

  if (flags.raw && flags.format && flags.format !== 'json') {
    throw new CliError('INVALID_ARGUMENT', '`--raw` cannot be combined with `--format table` or `--format text`.');
  }
}

function parseId(value: string | undefined, label: string): number {
  if (!value) throw new CliError('MISSING_ARGUMENT', `Missing ${label}.`);
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new CliError('INVALID_ARGUMENT', `${label} must be a positive integer.`);
  }
  return parsed;
}

function parseResourceCommand(positionals: string[], flags: ParsedFlagValues): ParsedCommand {
  const resource = positionals[0] as ListResource;
  const action = positionals[1];
  if (!LIST_RESOURCES.includes(resource)) {
    throw new CliError('INVALID_ARGUMENT', `Unknown resource: ${resource}`);
  }

  if (flags.help) {
    return {kind: 'help', resource, flags};
  }

  if (!action) throw new CliError('MISSING_ARGUMENT', `${resource} requires a subcommand.`);
  if (action === 'list') return {kind: 'list', resource, flags};
  if (action === 'get') {
    return {
      kind: 'get',
      resource,
      id: parseId(positionals[2], `${resource} id`),
      flags,
    };
  }

  throw new CliError('INVALID_ARGUMENT', `Unknown ${resource} subcommand: ${action}`);
}

export function parseCliArgs(argv: string[]): ParsedCommand {
  const parsedOptions = parseOptions(argv);
  const flags = getFlags(parsedOptions);
  validateOutputFlags(flags);
  const [command, second] = parsedOptions.positionals;

  if (!command || flags.help) {
    return {kind: 'help', resource: command, flags};
  }

  if (LIST_RESOURCES.includes(command as ListResource)) {
    return parseResourceCommand(parsedOptions.positionals, flags);
  }

  switch (command) {
    case 'login':
      return {kind: 'login', flags};
    case 'logout':
      return {kind: 'logout', flags};
    case 'whoami':
      return {kind: 'whoami', flags};
    case 'config':
      if (second !== 'show') {
        throw new CliError('INVALID_ARGUMENT', 'Only `config show` is supported.');
      }
      return {kind: 'config-show', flags};
    case 'request':
      return {
        kind: 'request',
        path: second,
        flags,
      };
    default:
      throw new CliError('INVALID_ARGUMENT', `Unknown command: ${command}`);
  }
}
