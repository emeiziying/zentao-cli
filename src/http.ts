import {API_PREFIX, DEFAULT_TIMEOUT_MS} from './constants.ts';
import {CliError} from './errors.ts';
import {normalizeBaseUrl} from './config.ts';
import type {RequestSpec} from './types.ts';

export interface FetchLike {
  (input: URL | RequestInfo, init?: RequestInit): Promise<Response>;
}

export interface ApiClientOptions {
  baseUrl: string;
  fetchImpl?: FetchLike;
}

function normalizePath(path: string): string {
  if (!path.trim()) throw new CliError('INVALID_ARGUMENT', 'Request path cannot be empty.');

  const trimmed = path.trim();
  let withoutPrefix = trimmed;
  try {
    const url = new URL(trimmed);
    withoutPrefix = url.pathname + url.search;
  } catch {
    // Keep relative values as-is.
  }

  withoutPrefix = withoutPrefix.replace(/^\/api\.php\/v1/iu, '');
  if (!withoutPrefix.startsWith('/')) withoutPrefix = `/${withoutPrefix}`;
  return withoutPrefix;
}

function buildUrl(baseUrl: string, path: string, query?: Record<string, string>): URL {
  const url = new URL(`${normalizeBaseUrl(baseUrl)}${API_PREFIX}${normalizePath(path)}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, value);
    }
  }

  return url;
}

function looksLikeHtml(input: string): boolean {
  const trimmed = input.trimStart().toLowerCase();
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) return null;

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json') || text.trimStart().startsWith('{') || text.trimStart().startsWith('[')) {
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new CliError('REQUEST_FAILED', 'Response was not valid JSON.', {
        status: response.status,
        details: {contentType, preview: text.slice(0, 200)},
        cause: error,
      });
    }
  }

  if (looksLikeHtml(text)) {
    throw new CliError(
      'REST_V1_UNSUPPORTED',
      'The Zentao instance did not return JSON from /api.php/v1. Confirm RESTful API v1 is available.',
      {
        status: response.status,
        details: {preview: text.slice(0, 200)},
      }
    );
  }

  return {text};
}

function extractErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === 'object') {
    const objectBody = body as Record<string, unknown>;
    for (const key of ['message', 'msg', 'error']) {
      if (typeof objectBody[key] === 'string' && objectBody[key]) return objectBody[key];
    }
  }

  return fallback;
}

export function extractToken(body: unknown): string {
  if (typeof body === 'string' && body) return body;
  if (!body || typeof body !== 'object') {
    throw new CliError('REQUEST_FAILED', 'Token response did not contain a token value.', {
      details: body,
    });
  }

  const record = body as Record<string, unknown>;
  const candidates = [record.token, record.data, record.result];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate) return candidate;
    if (
      candidate &&
      typeof candidate === 'object' &&
      typeof (candidate as Record<string, unknown>).token === 'string'
    ) {
      return (candidate as Record<string, string>).token;
    }
  }

  throw new CliError('REQUEST_FAILED', 'Token response did not contain a token value.', {
    details: body,
  });
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: ApiClientOptions) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async authenticate(account: string, password: string): Promise<string> {
    const response = await this.request({
      method: 'POST',
      path: '/tokens',
      body: {account, password},
    });
    return extractToken(response);
  }

  async request(spec: RequestSpec): Promise<unknown> {
    const method = (spec.method ?? 'GET').toUpperCase();
    const url = buildUrl(this.baseUrl, spec.path, spec.query);
    const headers = new Headers({
      Accept: 'application/json',
    });

    if (spec.token) headers.set('Token', spec.token);

    let body: string | undefined;
    if (spec.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(spec.body);
    }

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(spec.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw new CliError('TIMEOUT', `Request timed out after ${spec.timeoutMs ?? DEFAULT_TIMEOUT_MS}ms.`);
      }

      throw new CliError('REQUEST_FAILED', 'Request to Zentao failed.', {cause: error});
    }

    const parsedBody = await parseResponseBody(response);

    if (!response.ok) {
      throw new CliError(
        response.status === 401 ? 'NOT_AUTHENTICATED' : 'REQUEST_FAILED',
        extractErrorMessage(parsedBody, `Request failed with status ${response.status}.`),
        {
          status: response.status,
          details: parsedBody,
        }
      );
    }

    return parsedBody;
  }
}
