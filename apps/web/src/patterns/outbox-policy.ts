import { isTransientStatus } from '@omf-mes/api-client';

import { toApiError } from './request';

const RETRY_DELAY_MS = 5_000;

const MAX_RETRY_DELAY_MS = 60_000;

export const MAX_AUTO_ATTEMPTS = 6;

export const retryDelayOf = (attempts: number): number =>
  Math.min(RETRY_DELAY_MS * 2 ** (attempts - 1), MAX_RETRY_DELAY_MS);

export const isRejected = (error: unknown): boolean => {
  const apiError = toApiError(error);

  if (apiError.kind === 'network') return false;

  return !(apiError.kind === 'http' && isTransientStatus(apiError.status));
};
