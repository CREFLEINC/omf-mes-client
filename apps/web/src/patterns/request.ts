import { NETWORK_ERROR, normalizeApiError, type ApiError } from '@omf-mes/api-client';

export interface ApiCallResult<TData> {
  data?: TData;
  error?: unknown;
  response: Response;
}

const NO_HTTP_STATUS = 0;

export class ApiRequestError extends Error {
  readonly apiError: ApiError;
  readonly httpStatus: number | undefined;

  constructor(apiError: ApiError, options?: ErrorOptions & { httpStatus?: number }) {
    super(`API 요청 실패 (${apiError.kind})`, options);
    this.name = 'ApiRequestError';
    this.apiError = apiError;
    this.httpStatus = options?.httpStatus;
  }
}

export const runRequestWithResponse = async <TData>(
  call: () => Promise<ApiCallResult<TData>>,
): Promise<{ data: TData; response: Response }> => {
  let result: ApiCallResult<TData>;

  try {
    result = await call();
  } catch (cause) {
    if (cause instanceof ApiRequestError) throw cause;

    throw new ApiRequestError(NETWORK_ERROR, { cause });
  }

  if (!result.response.ok) {
    throw new ApiRequestError(normalizeApiError(result.response.status, result.error), {
      httpStatus: result.response.status,
    });
  }

  return { data: result.data as TData, response: result.response };
};

export const runRequest = async <TData>(
  call: () => Promise<ApiCallResult<TData>>,
): Promise<TData> => (await runRequestWithResponse(call)).data;

export const toApiError = (error: unknown): ApiError =>
  error instanceof ApiRequestError ? error.apiError : { kind: 'http', status: NO_HTTP_STATUS };
