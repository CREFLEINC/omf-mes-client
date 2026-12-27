import type { ApiError } from './errors';
import { isRequestTimeout } from './request-deadline';

export const READ_RETRY_LIMIT = 2;

const READ_RETRY_DELAYS_MS: readonly number[] = [1_000, 3_000];

const RETRYABLE_STATUSES: readonly number[] = [408, 429, 502, 503, 504];

const isKnownOffline = (): boolean =>
  typeof navigator !== 'undefined' && navigator.onLine === false;

// 숨겨진 문서에서는 캐시 라이브러리가 재시도를 보류해 조회가 오류로 끝나지 않는다.
const isDocumentHidden = (): boolean =>
  typeof document !== 'undefined' && document.visibilityState === 'hidden';

export const isRetryableReadFailure = (error: ApiError, cause?: unknown): boolean => {
  if (error.kind === 'network') return !isRequestTimeout(cause);

  return error.status !== undefined && RETRYABLE_STATUSES.includes(error.status);
};

export const shouldRetryRead = (failureCount: number, error: ApiError, cause?: unknown): boolean =>
  failureCount < READ_RETRY_LIMIT &&
  !isKnownOffline() &&
  !isDocumentHidden() &&
  isRetryableReadFailure(error, cause);

export const readRetryDelayMs = (attempt: number): number =>
  READ_RETRY_DELAYS_MS[Math.min(Math.max(attempt, 0), READ_RETRY_DELAYS_MS.length - 1)] ?? 0;
