import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

export const apiErrorText = (error: ApiError, fallback: string): string => {
  switch (error.kind) {
    case 'conflict':
      return messages.conflict[error.cause];
    case 'validation':
    case 'stateLocked':
      return error.errors.map((item) => item.message).join(' ') || fallback;
    case 'http':
      return error.message === undefined || error.message === '' ? fallback : error.message;
    case 'network':
      return messages.httpError.offline;
  }
};
