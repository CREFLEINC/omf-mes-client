import type { ApiError } from '@omf-mes/api-client';

export const serverReasonOf = (error: ApiError): string | null => {
  const lines =
    error.kind === 'validation' || error.kind === 'stateLocked'
      ? error.errors.map((item) => item.message)
      : error.kind === 'conflict' || (error.kind === 'http' && error.status === HTTP_UNAUTHORIZED)
        ? [error.message ?? '']
        : [];
  const text = lines
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join(' ');

  return text === '' ? null : text;
};

const HTTP_UNAUTHORIZED = 401;
