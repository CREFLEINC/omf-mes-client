import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { serverReasonOf } from './server-reason';

export const forbiddenLines = (error: ApiError): string[] => {
  const reason = serverReasonOf(error);

  return reason === null || reason === messages.httpError.forbidden
    ? [messages.httpError.forbidden]
    : [messages.httpError.forbidden, reason];
};
