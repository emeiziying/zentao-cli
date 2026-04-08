import type {ListResource} from './constants.ts';

function findListItems(body: unknown, resource: string): unknown[] {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return [];

  const record = body as Record<string, unknown>;
  if (Array.isArray(record[resource])) return record[resource] as unknown[];
  if (Array.isArray(record.items)) return record.items as unknown[];
  if (Array.isArray(record.data)) return record.data as unknown[];

  const arrayEntries = Object.values(record).filter(Array.isArray);
  if (arrayEntries.length === 1) return arrayEntries[0] as unknown[];

  return [];
}

function findNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && !Number.isNaN(Number(value))) return Number(value);
  return null;
}

export function normalizeListEnvelope(
  resource: ListResource,
  body: unknown,
  scope: Record<string, number> | null
): Record<string, unknown> {
  const items = findListItems(body, resource);
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const total = findNumber(record, 'total') ?? items.length;
  const page = findNumber(record, 'page') ?? 1;
  const limit = findNumber(record, 'limit') ?? items.length;

  return {
    ok: true,
    resource,
    scope,
    page,
    total,
    limit,
    items,
  };
}

export function normalizeGetEnvelope(resource: string, id: number, body: unknown): Record<string, unknown> {
  return {
    ok: true,
    resource,
    id,
    item: body,
  };
}
