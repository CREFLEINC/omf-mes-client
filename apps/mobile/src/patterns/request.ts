import { NETWORK_ERROR, normalizeApiError, type ApiError } from '@omf-mes/api-client';

import { noteServerAnswered, noteServerSilent } from './online-status';

export interface ApiCallResult<TData> {
  data?: TData;
  error?: unknown;
  response: Response;
}

const NO_HTTP_STATUS = 0;
const SERVER_FAULT = 500;

export class ApiRequestError extends Error {
  readonly apiError: ApiError;

  constructor(apiError: ApiError, options?: ErrorOptions) {
    super(`API 요청 실패 (${apiError.kind})`, options);
    this.name = 'ApiRequestError';
    this.apiError = apiError;
  }
}

export const isAbortedRequest = (cause: unknown): boolean =>
  typeof cause === 'object' &&
  cause !== null &&
  (cause as { name?: unknown }).name === 'AbortError';

export const runRequest = async <TData>(
  call: () => Promise<ApiCallResult<TData>>,
): Promise<TData> => {
  let result: ApiCallResult<TData>;

  try {
    result = await call();
  } catch (cause) {
    if (!isAbortedRequest(cause)) noteServerSilent();
    throw new ApiRequestError(NETWORK_ERROR, { cause });
  }

  noteServerAnswered();

  if (!result.response.ok) {
    throw new ApiRequestError(normalizeApiError(result.response.status, result.error));
  }

  return result.data as TData;
};

export const toApiError = (error: unknown): ApiError =>
  error instanceof ApiRequestError ? error.apiError : { kind: 'http', status: NO_HTTP_STATUS };

export const isOutcomeUnknown = (error: ApiError): boolean =>
  error.kind === 'network' || (error.status ?? 0) >= SERVER_FAULT;
