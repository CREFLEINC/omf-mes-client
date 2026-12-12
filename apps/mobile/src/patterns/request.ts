import { NETWORK_ERROR, normalizeApiError, type ApiError } from '@omf-mes/api-client';

import { noteServerAnswered, noteServerSilent } from './online-status';

export interface ApiCallResult<TData> {
  data?: TData;
  error?: unknown;
  response: Response;
}

const NO_HTTP_STATUS = 0;

export class ApiRequestError extends Error {
  readonly apiError: ApiError;

  constructor(apiError: ApiError, options?: ErrorOptions) {
    super(`API 요청 실패 (${apiError.kind})`, options);
    this.name = 'ApiRequestError';
    this.apiError = apiError;
  }
}

export const runRequest = async <TData>(
  call: () => Promise<ApiCallResult<TData>>,
): Promise<TData> => {
  let result: ApiCallResult<TData>;

  try {
    result = await call();
  } catch (cause) {
    noteServerSilent();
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
