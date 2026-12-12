import type { ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { statusName } from './message-labels';
import type { IntegrationMessageRow } from './types';
import { toPlantDateTimeParts, type PlantDateTimeParts } from '../../patterns/plant-time';
import type { StatusWords } from '../../patterns/status-words';

const t = messages.integrationSync;

export const KNOWN_STATUS = {
  pending: 'PENDING',
  processing: 'PROCESSING',
  done: 'DONE',
  failed: 'FAILED',
} as const;

export const MESSAGE_STATUS_WORDS = {
  [KNOWN_STATUS.pending]: 'Wait',
  [KNOWN_STATUS.processing]: 'Active',
  [KNOWN_STATUS.done]: 'Done',
  [KNOWN_STATUS.failed]: 'Failed',
} as const satisfies StatusWords;

const TONE: Readonly<Record<string, ChipStatus>> = {
  [KNOWN_STATUS.pending]: 'idle',
  [KNOWN_STATUS.processing]: 'info',
  [KNOWN_STATUS.done]: 'success',
  [KNOWN_STATUS.failed]: 'error',
};

export interface StatusView {
  tone: ChipStatus;
  label: string;
  note: string | null;
}

const parseParts = (value: string | null | undefined): PlantDateTimeParts | null =>
  toPlantDateTimeParts(value);

export const formatDateTime = (value: string | null | undefined): string | null => {
  const parts = parseParts(value);

  return parts === null ? null : `${parts.date} ${parts.time}`;
};

const isFuture = (value: string | null | undefined, now: Date): boolean => {
  if (value === null || value === undefined) return false;

  const at = new Date(value).getTime();

  return !Number.isNaN(at) && at > now.getTime();
};

const toNote = (row: IntegrationMessageRow, now: Date): string | null => {
  const lockedBy = row.lockedBy ?? '';

  if (lockedBy !== '') {
    const at = formatDateTime(row.lockedAt);

    return at === null ? t.status.processingNoTime : t.status.processing(at);
  }

  if (isFuture(row.availableAt, now)) {
    const at = formatDateTime(row.availableAt);

    return at === null ? null : t.status.autoRetry(at);
  }

  return null;
};

export const toStatusView = (row: IntegrationMessageRow, now: Date): StatusView => ({
  tone: TONE[row.statusCode] ?? 'idle',
  label: statusName(row.statusCode),
  note: toNote(row, now),
});
