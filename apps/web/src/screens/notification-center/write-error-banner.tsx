import { AlertBanner } from '@crefle/web-ui';
import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { forbiddenLines } from '../../patterns/forbidden-lines';

const t = messages.notificationCenter;

export const describeWriteError = (error: ApiError): string => {
  if (isForbidden(error)) return forbiddenLines(error).join(' ');
  switch (error.kind) {
    case 'network':
      return messages.httpError.offline;
    case 'http':
      if (error.status === 404) return t.writeError.notFound;
      return error.message === undefined || error.message.trim() === ''
        ? messages.httpError.description
        : error.message;
    case 'conflict':
      return error.message.trim() === '' ? messages.httpError.description : error.message;
    case 'stateLocked':
    case 'validation': {
      const lines = error.errors
        .map((item) => item.message)
        .filter((message) => message.trim() !== '');

      return lines.length === 0 ? messages.httpError.description : lines.join(' ');
    }
  }
};

export type WriteScope = 'read' | 'allRead';

export const writeFailureTitle = (kind: 'request' | 'feedback', scope: WriteScope): string => {
  if (kind === 'feedback') {
    return scope === 'read' ? t.writeError.readFeedbackTitle : t.writeError.allReadFeedbackTitle;
  }

  return scope === 'read' ? t.writeError.readTitle : t.writeError.allReadTitle;
};

export interface WriteErrorBannerProps {
  error: ApiError;
  title: string;
}

export const WriteErrorBanner = ({ error, title }: WriteErrorBannerProps) => (
  <div className="banner-slot">
    <AlertBanner variant="error" title={title}>
      {describeWriteError(error)}
    </AlertBanner>
  </div>
);
