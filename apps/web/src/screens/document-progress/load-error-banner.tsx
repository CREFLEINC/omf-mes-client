import { AlertBanner, Button } from '@crefle/web-ui';
import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { toApiError } from '../../patterns/request';
import { isUnsupportedDocumentType } from './queries';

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

const t = messages.documentProgress;

export interface LoadErrorBannerProps {
  error: unknown;
  onRetry: () => void;
}

export const LoadErrorBanner = ({ error, onRetry }: LoadErrorBannerProps) => {
  const apiError = toApiError(error);
  const unsupported = isUnsupportedDocumentType(error);
  const retryless = unsupported || isForbidden(apiError);

  const title = unsupported
    ? t.errors.unsupportedTitle
    : isForbidden(apiError)
      ? messages.httpError.title
      : messages.httpError.loadTitle;

  return (
    <div className="banner-slot">
      <AlertBanner
        variant="error"
        title={title}
        action={
          retryless ? undefined : (
            <Button variant="outlined" size="sm" onClick={onRetry}>
              {messages.common.retry}
            </Button>
          )
        }
      >
        {unsupported ? null : describeLoadError(apiError)}
      </AlertBanner>
    </div>
  );
};
