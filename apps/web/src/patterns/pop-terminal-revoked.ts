import type { ApiError } from '@omf-mes/api-client';
import { useSyncExternalStore } from 'react';

import { discardStoredTerminalToken, storedTerminalToken } from './pop-terminal-token';
import { toApiError } from './request';

export const TERMINAL_TOKEN_REISSUED = 'TERMINAL_TOKEN_REISSUED';
export const TERMINAL_INACTIVE = 'TERMINAL_INACTIVE';
export const TERMINAL_EQUIPMENT_STALE = 'TERMINAL_EQUIPMENT_STALE';

const REVOKING_CODES: ReadonlySet<string> = new Set([TERMINAL_TOKEN_REISSUED, TERMINAL_INACTIVE]);

const HTTP_UNAUTHORIZED = 401;

export interface TerminalRevocation {
  code: string;
  message: string;
}

let revocation: TerminalRevocation | null = null;
const listeners = new Set<() => void>();

const publish = (next: TerminalRevocation | null): void => {
  revocation = next;
  for (const listener of listeners) listener();
};

export const clearTerminalRevocation = (): void => {
  if (revocation !== null) publish(null);
};

const subscribe = (onChange: () => void): (() => void) => {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
};

export const useTerminalRevocation = (): TerminalRevocation | null =>
  useSyncExternalStore(
    subscribe,
    () => revocation,
    () => null,
  );

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const firstErrorOf = (body: unknown): { code: string; message: string } | null => {
  if (!isRecord(body) || !Array.isArray(body.errors)) return null;
  const first: unknown = body.errors[0];
  if (!isRecord(first) || typeof first.code !== 'string' || typeof first.message !== 'string') {
    return null;
  }
  return { code: first.code, message: first.message };
};

const sentStoredToken = (request: Request): boolean => {
  const stored = storedTerminalToken();
  return stored !== null && request.headers.get('Authorization') === `Bearer ${stored}`;
};

export const noteTerminalRevocation = async (
  request: Request,
  response: Response,
): Promise<void> => {
  if (response.status !== HTTP_UNAUTHORIZED || !sentStoredToken(request)) return;

  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  const first = firstErrorOf(body);

  if (first === null || !REVOKING_CODES.has(first.code)) return;

  await discardStoredTerminalToken();
  if (revocation === null) publish(first);
};

export const staleEquipmentNoticeOf = (error: unknown, fallback: string): string | null => {
  const apiError: ApiError = toApiError(error);
  if (apiError.kind !== 'http' || apiError.status !== HTTP_UNAUTHORIZED) return null;
  if (apiError.code !== TERMINAL_EQUIPMENT_STALE) return null;
  const message = apiError.message?.trim() ?? '';
  return message === '' ? fallback : message;
};

export const restartPop = (): void => {
  globalThis.location.reload();
};
