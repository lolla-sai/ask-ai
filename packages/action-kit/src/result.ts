import type { ActionErrorPayload, AffectedRecord, ErrorCode } from '@ask-ai/contracts';

/** What every handler returns. The executor branches on `ok` and `error.code`, never on prose. */
export type ActionResult<T> =
  | { ok: true; data: T; summary: string; affected: AffectedRecord[] }
  | { ok: false; error: ActionErrorPayload };

const RETRYABLE: ReadonlySet<ErrorCode> = new Set(['TIMEOUT', 'RATE_LIMITED', 'EXTERNAL_FAILURE']);

export const isRetryable = (code: ErrorCode): boolean => RETRYABLE.has(code);

export function ok<T>(data: T, summary: string, affected: AffectedRecord[] = []): ActionResult<T> {
  return { ok: true, data, summary, affected };
}

export function fail<T = never>(code: ErrorCode, message: string, details?: unknown): ActionResult<T> {
  return { ok: false, error: { code, message, retryable: isRetryable(code), details } };
}

/** Throw this from a handler (or a helper it calls) to fail with a typed code. */
export class ActionError extends Error {
  readonly code: ErrorCode;
  readonly details: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'ActionError';
    this.code = code;
    this.details = details;
  }
}
