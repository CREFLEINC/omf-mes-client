import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { PuButton, PuNote, PuRemoveButton } from '../../patterns/pop-uniform';
import { toApiError } from '../../patterns/request';

const KEEPS_USER_TEXT = new Set([400, 409, 422]);

export const describeError = (error: ApiError): string => {
  if (isForbidden(error)) return messages.httpError.forbidden;
  switch (error.kind) {
    case 'network':
      return messages.httpError.offline;
    case 'http': {
      if (!KEEPS_USER_TEXT.has(error.status)) return messages.httpError.description;

      return error.message === undefined || error.message === ''
        ? messages.httpError.description
        : error.message;
    }
    case 'conflict':
      return error.message === '' ? messages.httpError.description : error.message;
    case 'stateLocked':
    case 'validation': {
      const lines = error.errors.map((item) => item.message).join(' ');
      return lines === '' ? messages.httpError.description : lines;
    }
  }
};

export interface LoadErrorBannerProps {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export const LoadErrorBanner = ({ error, title, onRetry, onDismiss }: LoadErrorBannerProps) => {
  const apiError = toApiError(error);
  const forbidden = isForbidden(apiError);

  return (
    <PuNote
      tone="bad"
      action={
        forbidden || onRetry === undefined ? (
          onDismiss === undefined ? undefined : (
            <PuRemoveButton label={messages.popUniform.dialog.close} onClick={onDismiss} />
          )
        ) : (
          <PuButton size="sm" onClick={onRetry}>
            {messages.common.retry}
          </PuButton>
        )
      }
    >
      <b>{title ?? (forbidden ? messages.httpError.title : messages.httpError.loadTitle)}</b>{' '}
      {describeError(apiError)}
    </PuNote>
  );
};
