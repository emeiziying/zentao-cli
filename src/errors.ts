export type ErrorCode =
  | 'INVALID_ARGUMENT'
  | 'INVALID_BODY'
  | 'MISSING_ARGUMENT'
  | 'MISSING_CONFIGURATION'
  | 'NOT_AUTHENTICATED'
  | 'REQUEST_FAILED'
  | 'REST_V1_UNSUPPORTED'
  | 'TIMEOUT'
  | 'UNSUPPORTED_PLATFORM'
  | 'KEYCHAIN_ERROR'
  | 'INTERNAL_ERROR';

export interface CliErrorOptions {
  status?: number;
  details?: unknown;
  exitCode?: number;
  cause?: unknown;
}

export class CliError extends Error {
  readonly code: ErrorCode;
  readonly status?: number;
  readonly details?: unknown;
  readonly exitCode: number;

  constructor(code: ErrorCode, message: string, options: CliErrorOptions = {}) {
    super(message, options.cause ? {cause: options.cause} : undefined);
    this.name = 'CliError';
    this.code = code;
    this.status = options.status;
    this.details = options.details;
    this.exitCode = options.exitCode ?? 1;
  }
}

export function isCliError(error: unknown): error is CliError {
  return error instanceof CliError;
}

export function normalizeError(error: unknown): CliError {
  if (error instanceof CliError) return error;
  if (error instanceof Error) {
    return new CliError('INTERNAL_ERROR', error.message, {cause: error});
  }

  return new CliError('INTERNAL_ERROR', 'Unknown error', {details: error});
}

export function errorToJson(error: unknown): {ok: false; error: Record<string, unknown>} {
  const normalized = normalizeError(error);
  const payload: Record<string, unknown> = {
    code: normalized.code,
    message: normalized.message,
  };

  if (normalized.status !== undefined) payload.status = normalized.status;
  if (normalized.details !== undefined) payload.details = normalized.details;

  return {
    ok: false,
    error: payload,
  };
}
