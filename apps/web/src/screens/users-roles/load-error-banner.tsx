import { AlertBanner, Button } from '@crefle/web-ui';
import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { ApiRequestError, toApiError } from '../../patterns/request';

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
        .map((item) => item.message)
        .filter((message) => message.trim() !== '')
        .join(' ');
      return lines === '' ? messages.httpError.description : lines;
    }
  }
};

export const isForbiddenLoadError = (error: unknown): boolean =>
  (error instanceof ApiRequestError && error.httpStatus === 403) || isForbidden(toApiError(error));

export interface LoadErrorBannerProps {
  error: unknown;
  onRetry: () => void;
}

export const LoadErrorBanner = ({ error, onRetry }: LoadErrorBannerProps) => {
  const apiError = toApiError(error);
  const forbidden = isForbiddenLoadError(error);

  return (
    <div className="banner-slot">
      <AlertBanner
        variant="error"
        title={forbidden ? messages.httpError.title : messages.httpError.loadTitle}
        action={
          forbidden ? undefined : (
            <Button variant="outlined" size="sm" onClick={onRetry}>
              {messages.common.retry}
            </Button>
          )
        }
      >
        {forbidden ? messages.httpError.forbidden : describeLoadError(apiError)}
      </AlertBanner>
    </div>
  );
};
