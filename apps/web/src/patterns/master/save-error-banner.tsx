import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { forbiddenLines } from '../forbidden-lines';

export interface SaveErrorBannerProps {
  error: ApiError | null;
  onReload?: () => void;
  onDismiss?: () => void;
}

interface BannerContent {
  title?: string;
  lines: string[];
}

const BannerLines = ({ lines }: { lines: string[] }): ReactNode => {
  if (lines.length <= 1) return lines[0] ?? null;

  return (
    <ul>
      {lines.map((line, index) => (
        <li key={`${String(index)}-${line}`}>{line}</li>
      ))}
    </ul>
  );
};

const describeError = (error: ApiError): BannerContent => {
  if (isForbidden(error)) return { title: messages.httpError.title, lines: forbiddenLines(error) };
  switch (error.kind) {
    case 'conflict':
      return { lines: [messages.conflict[error.cause]] };
    case 'stateLocked': {
      const serverLines = error.errors
        .map((item) => item.message)
        .filter((message) => message !== '');

      return {
        title: messages.stateLocked.title,
        lines: [messages.stateLocked.description, ...serverLines],
      };
    }
    case 'validation':
      return { lines: error.errors.map((item) => item.message) };
    case 'http': {
      const serverLines =
        error.message === undefined || error.message === '' ? [] : [error.message];

      return {
        title: messages.httpError.title,
        lines: [messages.httpError.description, ...serverLines],
      };
    }
    case 'network':
      return { title: messages.httpError.title, lines: [messages.httpError.offline] };
  }
};

export const SaveErrorBanner = ({ error, onReload, onDismiss }: SaveErrorBannerProps) => {
  if (error === null) return null;

  const { title, lines } = describeError(error);
  const canReload = error.kind === 'conflict' && onReload !== undefined;

  return (
    <div className="banner-slot">
      <AlertBanner
        variant="error"
        title={title}
        {...(onDismiss === undefined ? {} : { onDismiss })}
        action={
          canReload ? (
            <>
              <Button variant="outlined" size="sm" onClick={onReload}>
                {messages.conflict.reloadAction}
              </Button>
              <span className="field-note">{messages.conflict.reloadNote}</span>
            </>
          ) : undefined
        }
      >
        <BannerLines lines={lines} />
      </AlertBanner>
    </div>
  );
};
