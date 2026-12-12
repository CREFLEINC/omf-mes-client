import { AlertBanner, Button } from '@crefle/web-ui';
import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

interface BannerContent {
  lines: string[];
  canRetry: boolean;
}

const FORBIDDEN = 403;

const usableMessages = (errors: readonly { message: string }[]): string[] =>
  errors.map((item) => item.message).filter((message) => message.trim() !== '');

const toContent = (error: ApiError): BannerContent => {
  if (isForbidden(error)) return { lines: [messages.httpError.forbidden], canRetry: false };
  switch (error.kind) {
    case 'network':
      return { lines: [messages.httpError.offline], canRetry: true };
    case 'validation':
    case 'stateLocked': {
      const lines = usableMessages(error.errors);

      return lines.length === 0
        ? { lines: [messages.httpError.description], canRetry: true }
        : { lines, canRetry: false };
    }
    case 'conflict':
      return { lines: [messages.httpError.description], canRetry: true };
    case 'http':
      return error.status === FORBIDDEN
        ? { lines: [messages.httpError.forbidden], canRetry: false }
        : { lines: [messages.httpError.description], canRetry: true };
  }
};

export interface QueueLoadErrorBannerProps {
  error: ApiError;
  onRetry: () => void;
}

export const QueueLoadErrorBanner = ({ error, onRetry }: QueueLoadErrorBannerProps) => {
  const content = toContent(error);

  const action: ReactNode = content.canRetry ? (
    <Button variant="outlined" size="sm" onClick={onRetry}>
      {messages.common.retry}
    </Button>
  ) : undefined;

  return (
    <div className="banner-slot">
      <AlertBanner variant="error" title={messages.httpError.loadTitle} action={action}>
        {content.lines.join(' ')}
      </AlertBanner>
    </div>
  );
};
