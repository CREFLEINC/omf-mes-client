import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PuButton, PuNote } from '../../patterns/pop-uniform';

const FORBIDDEN = 403;

const NO_RETRY_STATUSES: readonly number[] = [400, 422];

interface BannerContent {
  lines: string[];
  canRetry: boolean;
}

const usableMessages = (errors: readonly { message: string }[]): string[] =>
  errors.map((item) => item.message).filter((message) => message.trim() !== '');

const toContent = (error: ApiError): BannerContent => {
  switch (error.kind) {
    case 'network':
      return { lines: [messages.httpError.offline], canRetry: true };
    case 'validation':
    case 'stateLocked': {
      const lines = usableMessages(error.errors);

      return lines.length === 0
        ? { lines: [messages.toolUsage.save.rejected], canRetry: false }
        : { lines, canRetry: false };
    }
    case 'conflict':
      return { lines: [messages.httpError.description], canRetry: true };
    case 'http': {
      if (error.status === FORBIDDEN) {
        return { lines: [messages.toolUsage.save.forbidden], canRetry: false };
      }

      const canRetry = !NO_RETRY_STATUSES.includes(error.status);
      const serverLines = usableMessages(
        error.message === undefined ? [] : [{ message: error.message }],
      );

      if (serverLines.length > 0) return { lines: serverLines, canRetry };

      return {
        lines: [canRetry ? messages.httpError.description : messages.toolUsage.save.rejected],
        canRetry,
      };
    }
  }
};

export interface ErrorBannerProps {
  error: ApiError;
  title: string;
  onRetry: () => void;
}

export const ErrorBanner = ({ error, title, onRetry }: ErrorBannerProps) => {
  const content = toContent(error);

  const action: ReactNode = content.canRetry ? (
    <PuButton size="sm" onClick={onRetry}>
      {messages.common.retry}
    </PuButton>
  ) : undefined;

  return (
    <PuNote tone="bad" action={action}>
      <b>{title}</b> {content.lines.join(' ')}
    </PuNote>
  );
};
