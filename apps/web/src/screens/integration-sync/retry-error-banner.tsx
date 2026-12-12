import { AlertBanner, Button } from '@crefle/web-ui';
import { isForbidden, type ApiError, type ConflictCause } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { forbiddenLines } from '../../patterns/forbidden-lines';
import { formatDateTime } from './message-status';

const t = messages.integrationSync;

const NOT_RETRYABLE = 'NOT_RETRYABLE';

export interface RetryErrorBannerProps {
  error: ApiError | null;
  onReload?: () => void;
  lockedAt?: string | null;
}

interface BannerContent {
  lines: string[];
  canReload: boolean;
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

const describeConflict = (cause: ConflictCause, lockedAt: string | null | undefined): string => {
  switch (cause) {
    case 'workerLease': {
      const at = formatDateTime(lockedAt);

      return at === null ? t.retryError.workerLease : t.retryError.workerLeaseAt(at);
    }
    case 'user':
      return t.retryError.user;
    case 'erpSync':
      return t.retryError.erpSync;
  }
};

const describeValidation = (error: { errors: { code: string; message: string }[] }): string[] => {
  const lines: string[] = [];

  for (const item of error.errors) {
    if (item.code === NOT_RETRYABLE) lines.push(t.retryError.notRetryable);
    if (item.message !== '') lines.push(item.message);
  }

  return lines;
};

const describeError = (error: ApiError, lockedAt: string | null | undefined): BannerContent => {
  if (isForbidden(error)) return { lines: forbiddenLines(error), canReload: false };
  switch (error.kind) {
    case 'conflict':
      return { lines: [describeConflict(error.cause, lockedAt)], canReload: true };
    case 'validation': {
      const lines = describeValidation(error);
      const isNotRetryable = error.errors.some((item) => item.code === NOT_RETRYABLE);

      return {
        lines: lines.length > 0 ? lines : [messages.httpError.description],
        canReload: isNotRetryable,
      };
    }
    case 'stateLocked': {
      const serverLines = error.errors
        .map((item) => item.message)
        .filter((message) => message !== '');

      return {
        lines: [messages.stateLocked.description, ...serverLines],
        canReload: false,
      };
    }
    case 'http': {
      const serverLines =
        error.message === undefined || error.message === '' ? [] : [error.message];

      return { lines: [messages.httpError.description, ...serverLines], canReload: false };
    }
    case 'network':
      return { lines: [messages.httpError.offline], canReload: false };
  }
};

export const RetryErrorBanner = ({ error, onReload, lockedAt }: RetryErrorBannerProps) => {
  if (error === null) return null;

  const { lines, canReload } = describeError(error, lockedAt);

  return (
    <div className="banner-slot">
      <AlertBanner
        variant="error"
        title={t.retryError.title}
        action={
          canReload && onReload !== undefined ? (
            <Button variant="outlined" size="sm" onClick={onReload}>
              {t.actions.reload}
            </Button>
          ) : undefined
        }
      >
        <BannerLines lines={lines} />
      </AlertBanner>
    </div>
  );
};
