import { AlertBanner, Button } from '@crefle/web-ui';
import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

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
        .map((item) => item.message)
        .filter((message) => message.trim() !== '')
        .join(' ');
      return lines === '' ? messages.httpError.description : lines;
    }
  }
};

const PERIOD_FIELDS = ['dateFrom', 'dateTo'];

export const periodErrorOf = (error: unknown): string | undefined => {
  if (error === null || error === undefined) return undefined;
  const apiError = toApiError(error);
  if (apiError.kind !== 'validation' || apiError.errors.length === 0) return undefined;
  const onlyPeriod = apiError.errors.every(
    (item) => item.scope === 'field' && PERIOD_FIELDS.includes(item.field ?? ''),
  );
  if (!onlyPeriod) return undefined;

  const text = apiError.errors
    .map((item) => item.message.trim())
    .filter((message) => message !== '')
    .join(' ');

  return text === '' ? messages.httpError.description : text;
};

export interface LoadErrorBannerProps {
  error: unknown;
  onRetry: () => void;
}

export const LoadErrorBanner = ({ error, onRetry }: LoadErrorBannerProps) => {
  const apiError = toApiError(error);
  const forbidden = isForbidden(apiError);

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
        {describeLoadError(apiError)}
      </AlertBanner>
    </div>
  );
};
