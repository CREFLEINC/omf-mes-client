import type { ApiError, ErrorItem } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../api-context';
import { ApiRequestError, runRequest, toApiError, type ApiCallResult } from '../request';

export type IdempotencyKeyLifetime = 'per-attempt' | 'until-applied';

/** 쓰기 요청이 반드시 갖춰야 하는 헤더. 계약이 전 쓰기 API에 멱등 키를 요구한다. */
export interface WriteHeaders {
  'Idempotency-Key': string;
  'If-Match'?: string;
}

export interface MasterWriteOptions<TVariables, TData> {
  request: (variables: TVariables, headers: WriteHeaders) => Promise<ApiCallResult<TData>>;
  etagPath: string | null;
  invalidateKeys: readonly (readonly unknown[])[];
  knownFields: readonly string[];
  restateFieldError?: (item: ErrorItem) => string | undefined;
  keyLifetime?: IdempotencyKeyLifetime;
  onSuccess?: (data: TData) => void;
}

export interface MasterWriteResult<TVariables> {
  write: (variables: TVariables) => void;
  isSaving: boolean;
  fieldErrors: Record<string, string>;
  error: ApiError | null;
  reset: () => void;
  clearFieldError: (field: string) => void;
  peekIdempotencyKey: () => string | null;
  discardIdempotencyKey: () => void;
}

interface WritePayload<TVariables, TData> {
  variables: TVariables;
  headers: WriteHeaders;
  request: (variables: TVariables, headers: WriteHeaders) => Promise<ApiCallResult<TData>>;
  settle: {
    onSuccess: ((data: TData) => void) | undefined;
    invalidateKeys: readonly (readonly unknown[])[];
    knownFields: readonly string[];
    restateFieldError: ((item: ErrorItem) => string | undefined) | undefined;
  };
}

export interface SplitError {
  fieldErrors: Record<string, string>;
  error: ApiError | null;
}

const signatureOf = (variables: unknown): string | null => {
  try {
    return JSON.stringify(variables, (_key, value: unknown) =>
      value !== null && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
              left < right ? -1 : 1,
            ),
          )
        : value,
    );
  } catch {
    return null;
  }
};

interface IdempotencyState {
  signature: string | null;
  key: string;
}

const staleTokenError = (): ApiError => ({
  kind: 'validation',
  errors: [{ scope: 'screen', code: 'STALE_TOKEN', message: messages.save.staleToken }],
});

export const requireIfMatch = (headers: WriteHeaders): string => {
  const ifMatch = headers['If-Match'];

  if (ifMatch === undefined) throw new ApiRequestError(staleTokenError());

  return ifMatch;
};

export const splitError = (
  apiError: ApiError,
  knownFields: readonly string[],
  restate: ((item: ErrorItem) => string | undefined) | undefined,
): SplitError => {
  if (apiError.kind !== 'validation') {
    return { fieldErrors: {}, error: apiError };
  }

  const fieldErrors: Record<string, string> = {};
  const remaining: ErrorItem[] = [];

  for (const item of apiError.errors) {
    const field = item.field;
    const isInline =
      item.scope === 'field' &&
      field !== undefined &&
      knownFields.includes(field) &&
      !(field in fieldErrors);

    if (isInline && field !== undefined) {
      fieldErrors[field] = restate?.(item) ?? item.message;
    } else {
      remaining.push(item);
    }
  }

  return {
    fieldErrors,
    error:
      remaining.length > 0
        ? {
            kind: 'validation',
            errors: remaining,
            ...(apiError.status === undefined ? {} : { status: apiError.status }),
          }
        : null,
  };
};

export const useMasterWrite = <TVariables, TData>(
  options: MasterWriteOptions<TVariables, TData>,
): MasterWriteResult<TVariables> => {
  const { etags } = useApiClient();
  const queryClient = useQueryClient();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<ApiError | null>(null);

  const idempotency = useRef<IdempotencyState | null>(null);

  const mutation = useMutation({
    mutationFn: (payload: WritePayload<TVariables, TData>): Promise<TData> =>
      runRequest(() => payload.request(payload.variables, payload.headers)),
    onSuccess: (data, payload) => {
      idempotency.current = null;

      for (const queryKey of payload.settle.invalidateKeys) {
        void queryClient.invalidateQueries({ queryKey });
      }
      payload.settle.onSuccess?.(data);
    },
    onError: (cause, payload) => {
      const split = splitError(
        toApiError(cause),
        payload.settle.knownFields,
        payload.settle.restateFieldError,
      );

      setFieldErrors(split.fieldErrors);
      setError(split.error);
    },
  });

  const clearErrors = useCallback(() => {
    setFieldErrors({});
    setError(null);
  }, []);

  const clearFieldError = useCallback((field: string) => {
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }, []);

  const peekIdempotencyKey = useCallback((): string | null => idempotency.current?.key ?? null, []);

  const discardIdempotencyKey = useCallback((): void => {
    idempotency.current = null;
  }, []);

  const reset = useCallback(() => {
    clearErrors();
    mutation.reset();
  }, [clearErrors, mutation]);

  const write = (variables: TVariables): void => {
    clearErrors();

    const keepsKey = options.keyLifetime === 'until-applied';

    const signature = keepsKey ? signatureOf(variables) : null;

    if (
      !keepsKey ||
      signature === null ||
      idempotency.current === null ||
      idempotency.current.signature !== signature
    ) {
      idempotency.current = { signature, key: createIdempotencyKey() };
    }

    const headers: WriteHeaders = { 'Idempotency-Key': idempotency.current.key };

    if (options.etagPath !== null) {
      const ifMatch = etags.ifMatch(options.etagPath);

      if (ifMatch === undefined) {
        setError(staleTokenError());
        return;
      }

      headers['If-Match'] = ifMatch;
    }

    mutation.mutate({
      variables,
      headers,
      request: options.request,
      settle: {
        onSuccess: options.onSuccess,
        invalidateKeys: options.invalidateKeys,
        knownFields: options.knownFields,
        restateFieldError: options.restateFieldError,
      },
    });
  };

  return {
    write,
    isSaving: mutation.isPending,
    fieldErrors,
    error,
    reset,
    clearFieldError,
    peekIdempotencyKey,
    discardIdempotencyKey,
  };
};
