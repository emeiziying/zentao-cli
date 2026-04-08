import {errorToJson, normalizeError} from './errors.ts';
import type {ParsedCommand, ResolvedOutputFormat} from './types.ts';

export interface Writer {
  write(chunk: string): void;
}

const LIST_COLUMN_PRIORITY = [
  'id',
  'title',
  'name',
  'status',
  'type',
  'pri',
  'severity',
  'stage',
  'assignedTo',
  'openedBy',
  'openedDate',
  'deadline',
] as const;

const DETAIL_KEY_PRIORITY = [
  'id',
  'title',
  'name',
  'status',
  'type',
  'pri',
  'severity',
  'stage',
  'account',
  'realname',
  'role',
  'assignedTo',
  'openedBy',
  'openedDate',
  'deadline',
] as const;

const TEXT_LIST_LABEL_PRIORITY = ['title', 'name', 'account', 'realname'] as const;
const TEXT_LIST_EXTRA_PRIORITY = [
  'status',
  'type',
  'assignedTo',
  'pri',
  'severity',
  'stage',
  'openedDate',
  'deadline',
] as const;

const DATE_FIELD_PATTERN = /(date|time|deadline|begin|end)$/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isScalar(value: unknown): value is string | number | boolean | null {
  return value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function compactJson(value: unknown): string {
  try {
    const serialized = JSON.stringify(value);
    return serialized ?? String(value);
  } catch {
    return String(value);
  }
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

function truncate(value: string, maxLength: number): string {
  if (getDisplayWidth(value) <= maxLength) return value;

  const ellipsis = '...';
  if (maxLength <= getDisplayWidth(ellipsis)) {
    let result = '';
    let width = 0;
    for (const char of value) {
      const charWidth = getCodePointWidth(char.codePointAt(0) ?? 0);
      if (width + charWidth > maxLength) break;
      result += char;
      width += charWidth;
    }
    return result;
  }

  const targetWidth = maxLength - getDisplayWidth(ellipsis);
  let result = '';
  let width = 0;

  for (const char of value) {
    const charWidth = getCodePointWidth(char.codePointAt(0) ?? 0);
    if (width + charWidth > targetWidth) break;
    result += char;
    width += charWidth;
  }

  return `${result.trimEnd()}${ellipsis}`;
}

function padNumber(value: number): string {
  return String(value).padStart(2, '0');
}

function looksLikeDateField(key: string | undefined): boolean {
  return Boolean(key && DATE_FIELD_PATTERN.test(key));
}

function formatLocalDateTime(date: Date): string {
  return [
    date.getFullYear(),
    padNumber(date.getMonth() + 1),
    padNumber(date.getDate()),
  ].join('-') + ` ${padNumber(date.getHours())}:${padNumber(date.getMinutes())}:${padNumber(date.getSeconds())}`;
}

function formatTemporalValue(key: string | undefined, value: string): string {
  if (!looksLikeDateField(key)) return value;

  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    return value;
  }

  if (
    !/^\d{4}-\d{2}-\d{2}[ tT]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/u.test(value)
  ) {
    return value;
  }

  const normalizedValue = value.includes(' ') ? value.replace(' ', 'T') : value;
  const parsedDate = new Date(normalizedValue);
  if (Number.isNaN(parsedDate.getTime())) return value;

  return formatLocalDateTime(parsedDate);
}

function formatInlineValue(value: unknown, maxLength: number, key?: string): string {
  const raw = isScalar(value)
    ? value === null
      ? 'null'
      : typeof value === 'string'
        ? formatTemporalValue(key, value)
        : String(value)
    : compactJson(value);

  return truncate(raw.replace(/\s*\n\s*/gu, ' ').trim(), maxLength);
}

function formatJson(writer: Writer, value: unknown, pretty: boolean): void {
  writer.write(JSON.stringify(value, null, pretty ? 2 : 0) + '\n');
}

function pad(value: string, width: number): string {
  return value + ' '.repeat(Math.max(0, width - getDisplayWidth(value)));
}

function renderTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((header, columnIndex) =>
    Math.max(
      getDisplayWidth(header),
      ...rows.map((row) => getDisplayWidth(row[columnIndex] ?? ''))
    )
  );

  const headerLine = headers.map((header, index) => pad(header, widths[index])).join('  ');
  const separatorLine = widths.map((width) => '-'.repeat(width)).join('  ');
  const bodyLines = rows.map((row) => row.map((cell, index) => pad(cell ?? '', widths[index])).join('  '));

  return [headerLine, separatorLine, ...bodyLines].join('\n');
}

function getOrderedKeys(record: Record<string, unknown>): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];

  for (const key of DETAIL_KEY_PRIORITY) {
    if (key in record) {
      seen.add(key);
      keys.push(key);
    }
  }

  const remaining = Object.keys(record)
    .filter((key) => !seen.has(key))
    .sort((left, right) => left.localeCompare(right));

  return [...keys, ...remaining];
}

function chooseListColumns(items: unknown[]): string[] {
  const objectItems = items.filter(isPlainObject);
  if (objectItems.length === 0) return ['value'];

  const chosen = LIST_COLUMN_PRIORITY.filter((column) =>
    objectItems.some((item) => column in item && isScalar(item[column]))
  ).slice(0, 6);

  if (chosen.length > 0) return [...chosen];

  const fallback = Object.keys(objectItems[0] ?? {})
    .filter((key) => objectItems.some((item) => isScalar(item[key])))
    .slice(0, 6);

  return fallback.length > 0 ? fallback : ['value'];
}

function getArrayItemsForDisplay(command: ParsedCommand, value: unknown): {
  summary?: string;
  items: unknown[];
} | null {
  if (command.kind === 'list' && isPlainObject(value) && Array.isArray(value.items)) {
    const summaryParts = [
      `${String(value.resource ?? 'items')} total=${String(value.total ?? value.items.length)}`,
      `page=${String(value.page ?? 1)}`,
      `limit=${String(value.limit ?? value.items.length)}`,
    ];

    if (isPlainObject(value.scope)) {
      for (const [key, scopeValue] of Object.entries(value.scope)) {
        summaryParts.push(`${key}=${String(scopeValue)}`);
      }
    }

    return {
      summary: summaryParts.join(' '),
      items: value.items,
    };
  }

  if (Array.isArray(value)) {
    return {items: value};
  }

  return null;
}

function renderListTable(command: ParsedCommand, value: unknown): string {
  const display = getArrayItemsForDisplay(command, value);
  if (!display) return renderGenericValue(command, value, 'table');

  if (display.items.length === 0) {
    return [display.summary, 'No items.'].filter(Boolean).join('\n');
  }

  const columns = chooseListColumns(display.items);
  const rows = display.items.map((item) => {
    if (columns.length === 1 && columns[0] === 'value') {
      return [formatInlineValue(item, 40)];
    }

    if (!isPlainObject(item)) {
      return columns.map((_column, index) => (index === 0 ? formatInlineValue(item, 40) : ''));
    }

    return columns.map((column) => formatInlineValue(item[column], 40, column));
  });

  const table = renderTable(columns, rows);
  return [display.summary, table].filter(Boolean).join('\n');
}

function renderListText(command: ParsedCommand, value: unknown): string {
  const display = getArrayItemsForDisplay(command, value);
  if (!display) return renderGenericValue(command, value, 'text');

  if (display.items.length === 0) {
    return [display.summary, 'No items.'].filter(Boolean).join('\n');
  }

  const lines = display.items.map((item) => {
    if (!isPlainObject(item)) return formatInlineValue(item, 120);

    const id = item.id !== undefined ? formatInlineValue(item.id, 24, 'id') : '';
    const labelKey = TEXT_LIST_LABEL_PRIORITY.find((key) => item[key] !== undefined);
    const label = labelKey ? formatInlineValue(item[labelKey], 60, labelKey) : '';
    const extras = TEXT_LIST_EXTRA_PRIORITY
      .filter((key) => item[key] !== undefined)
      .slice(0, 4)
      .map((key) => `${key}=${formatInlineValue(item[key], 24, key)}`);

    const line = [id, label, extras.join(' ')].filter(Boolean).join('  ');
    return line || formatInlineValue(item, 120);
  });

  return [display.summary, ...lines].filter(Boolean).join('\n');
}

function omitKnownEnvelopeKeys(command: ParsedCommand, value: Record<string, unknown>): Record<string, unknown> {
  const entries = Object.entries(value).filter(([key]) => {
    if (key === 'ok') return false;
    if (command.kind === 'login' || command.kind === 'logout') return key !== 'action';
    return true;
  });

  return Object.fromEntries(entries);
}

function getDetailTitle(command: ParsedCommand): string {
  switch (command.kind) {
    case 'login':
      return 'login succeeded';
    case 'logout':
      return 'logout succeeded';
    case 'config-show':
      return 'config';
    case 'whoami':
      return 'whoami';
    case 'get':
      return `${command.resource} #${command.id}`;
    case 'request':
      return 'response';
    default:
      return command.kind;
  }
}

function getDetailValue(command: ParsedCommand, value: unknown): unknown {
  if (!isPlainObject(value)) return value;

  switch (command.kind) {
    case 'login':
    case 'logout':
      return omitKnownEnvelopeKeys(command, value);
    case 'config-show':
      return isPlainObject(value.config) ? value.config : value;
    case 'whoami':
      return value.user ?? value;
    case 'get':
      return value.item ?? value;
    default:
      return value;
  }
}

function renderDetailText(command: ParsedCommand, value: unknown): string {
  const title = getDetailTitle(command);
  const detailValue = getDetailValue(command, value);

  if (!isPlainObject(detailValue)) {
    return `${title}\n${formatInlineValue(detailValue, 120)}`;
  }

  const lines = getOrderedKeys(detailValue).map((key) => `${key}: ${formatInlineValue(detailValue[key], 120, key)}`);
  return [title, ...lines].join('\n');
}

function renderDetailTable(command: ParsedCommand, value: unknown): string {
  const title = getDetailTitle(command);
  const detailValue = getDetailValue(command, value);

  if (!isPlainObject(detailValue)) {
    return `${title}\n${formatInlineValue(detailValue, 120)}`;
  }

  const rows = getOrderedKeys(detailValue).map((key) => [key, formatInlineValue(detailValue[key], 120, key)]);
  return `${title}\n${renderTable(['field', 'value'], rows)}`;
}

function renderGenericValue(command: ParsedCommand, value: unknown, mode: 'table' | 'text'): string {
  if (Array.isArray(value)) {
    return mode === 'table' ? renderListTable(command, value) : renderListText(command, value);
  }

  if (isPlainObject(value)) {
    return mode === 'table' ? renderDetailTable(command, value) : renderDetailText(command, value);
  }

  return formatInlineValue(value, 120);
}

export function resolveSuccessOutputMode(command: ParsedCommand, isTTY: boolean | undefined): ResolvedOutputFormat {
  if (command.flags.pretty) return 'json-pretty';
  if (command.flags.json) return 'json';
  if (command.flags.format) return command.flags.format;
  if (command.kind === 'request') return 'json';
  if (command.flags.raw) return 'json';
  if (!isTTY) return 'json';
  if (command.kind === 'list') return 'table';
  return 'text';
}

export function inferErrorOutputModeFromArgv(
  argv: string[],
  isTTY: boolean | undefined
): 'json' | 'json-pretty' | 'text' {
  if (argv.includes('--pretty')) return 'json-pretty';
  if (argv.includes('--json')) return 'json';

  const formatOption = argv.find((argument) => argument.startsWith('--format='));
  if (formatOption) {
    return formatOption.slice('--format='.length) === 'json' ? 'json' : !isTTY ? 'json' : 'text';
  }

  const formatIndex = argv.indexOf('--format');
  if (formatIndex !== -1) {
    return argv[formatIndex + 1] === 'json' ? 'json' : !isTTY ? 'json' : 'text';
  }

  return isTTY ? 'text' : 'json';
}

export function writeCommandResult(
  writer: Writer,
  value: unknown,
  command: ParsedCommand,
  mode: ResolvedOutputFormat
): void {
  if (mode === 'json' || mode === 'json-pretty') {
    formatJson(writer, value, mode === 'json-pretty');
    return;
  }

  if (command.kind === 'list') {
    writer.write((mode === 'table' ? renderListTable(command, value) : renderListText(command, value)) + '\n');
    return;
  }

  if (mode === 'table') {
    writer.write(renderDetailTable(command, value) + '\n');
    return;
  }

  writer.write(renderDetailText(command, value) + '\n');
}

export function writeError(
  writer: Writer,
  error: unknown,
  mode: 'json' | 'json-pretty' | 'text'
): void {
  if (mode === 'json' || mode === 'json-pretty') {
    formatJson(writer, errorToJson(error), mode === 'json-pretty');
    return;
  }

  const normalized = normalizeError(error);
  const lines = [`Error [${normalized.code}]: ${normalized.message}`];

  if (normalized.status !== undefined) {
    lines.push(`status: ${normalized.status}`);
  }

  if (normalized.details !== undefined) {
    lines.push(`details: ${formatInlineValue(normalized.details, 160)}`);
  }

  writer.write(lines.join('\n') + '\n');
}
