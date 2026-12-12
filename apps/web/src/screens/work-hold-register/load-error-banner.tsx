import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { PuButton, PuNote } from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';

const usableMessages = (errors: readonly { message: string }[]): string[] =>
  errors.map((item) => item.message).filter((message) => message.trim() !== '');

export const describeError = (error: ApiError): string => {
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
      const lines = usableMessages(error.errors);

      return lines.length === 0 ? messages.httpError.description : lines.join(' ');
    }
  }
};

export interface LoadErrorBannerProps {
  error: unknown;
  title: string;
  onRetry?: () => void;
}

export const LoadErrorBanner = ({ error, title, onRetry }: LoadErrorBannerProps) => {
  const apiError = toApiError(error);
  const forbidden = isForbidden(apiError);

  return (
    <PuNote
      tone="bad"
      action={
        forbidden || onRetry === undefined ? undefined : (
          <PuButton size="sm" onClick={onRetry}>
            {messages.common.retry}
          </PuButton>
        )
      }
    >
      <b>{title}</b> {describeError(apiError)}
    </PuNote>
  );
};
