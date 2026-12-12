import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { PuButton, PuNote } from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';

export const describeLoadError = (error: ApiError): string => {
  if (isForbidden(error)) return messages.httpError.forbidden;
  switch (error.kind) {
    case 'network':
      return messages.httpError.offline;
    case 'http':
      return error.message === undefined || error.message === ''
        ? messages.httpError.description
        : error.message;
    case 'conflict':
      return error.message === '' ? messages.httpError.description : error.message;
    case 'stateLocked':
    case 'validation': {
      const lines = error.errors
        .map((item) => item.message.trim())
        .filter((message) => message !== '')
        .join(' ');

      return lines === '' ? messages.httpError.description : lines;
    }
  }
};

export interface LoadErrorBannerProps {
  error: unknown;
  onRetry: () => void;
}

export const LoadErrorBanner = ({ error, onRetry }: LoadErrorBannerProps) => {
  const apiError = toApiError(error);
  const forbidden = isForbidden(apiError);

  return (
    <PuNote
      tone="bad"
      action={
        forbidden ? undefined : (
          <PuButton size="sm" onClick={onRetry}>
            {messages.common.retry}
          </PuButton>
        )
      }
    >
      <b>{forbidden ? messages.httpError.title : messages.httpError.loadTitle}</b>{' '}
      {describeLoadError(apiError)}
    </PuNote>
  );
};
