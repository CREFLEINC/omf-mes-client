import { messages } from '@omf-mes/i18n';

import type { StatusWords } from '../../patterns/status-words';

export type StatusTone = 'idle' | 'info' | 'success' | 'warning' | 'error';

export interface StatusBadge {
  label: string;
  tone: StatusTone;
}

const BADGE_OF: Record<string, StatusBadge> = {
  REQUESTED: { label: messages.oqcInspection.status.requested, tone: 'idle' },
  IN_PROGRESS: { label: messages.oqcInspection.status.inProgress, tone: 'info' },
  COMPLETED: { label: messages.oqcInspection.status.completed, tone: 'success' },
  SKIPPED: { label: messages.oqcInspection.status.skipped, tone: 'warning' },
  CANCELLED: { label: messages.oqcInspection.status.cancelled, tone: 'error' },
};

export const OQC_STATUS_WORDS = {
  REQUESTED: 'Wait',
  IN_PROGRESS: 'Active',
  COMPLETED: 'Done',
  SKIPPED: 'Skip',
  CANCELLED: 'Canceled',
} as const satisfies StatusWords;

const SKIPPED_OF: Record<string, StatusBadge> = {
  DEFAULT: { label: messages.oqcInspection.status.skippedDefault, tone: 'warning' },
};

export const toStatusBadge = (statusCode: string, skipBasisCode?: string | null): StatusBadge =>
  (statusCode === 'SKIPPED' && skipBasisCode != null ? SKIPPED_OF[skipBasisCode] : undefined) ??
  BADGE_OF[statusCode] ?? { label: statusCode, tone: 'idle' };
