import type { components } from '@omf-mes/api-client';

import { PLANT_UTC_OFFSET, toPlantDateTimeParts } from '../../patterns/plant-time';

import { readInterval, type IntervalDraft } from './interval';

type DowntimeCreate = components['schemas']['DowntimeCreate'];

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

export const toOffsetDateTime = (at: Date): string => {
  const parts = toPlantDateTimeParts(at.toISOString());
  const date = parts?.date ?? at.toISOString().slice(0, 10);
  const time = parts?.time ?? at.toISOString().slice(11, 16);

  return `${date}T${time}:${pad(at.getUTCSeconds(), 2)}${PLANT_UTC_OFFSET}`;
};

export interface DowntimeDraft {
  interval: IntervalDraft;
  reasonCode: string | null;
  breakdownId: number | null;
  remarks: string;
}

export const EMPTY_REMARKS = '';

export const isDraftEmpty = (draft: DowntimeDraft): boolean =>
  draft.reasonCode === null &&
  draft.breakdownId === null &&
  draft.remarks === EMPTY_REMARKS &&
  !draft.interval.stillOngoing &&
  draft.interval.startedAt.date === '' &&
  draft.interval.startedAt.time === '' &&
  draft.interval.endedAt.date === '' &&
  draft.interval.endedAt.time === '';

export const toDowntimeCreate = (
  equipmentId: number | null,
  draft: DowntimeDraft,
): DowntimeCreate | null => {
  if (equipmentId === null || draft.reasonCode === null || draft.reasonCode === '') return null;

  const { started, ended } = readInterval(draft.interval);
  if (started === null) return null;

  if (ended !== null && ended.getTime() < started.getTime()) return null;

  const remarks = draft.remarks.trim();

  return {
    equipmentId,
    reasonCode: draft.reasonCode,
    startedAt: toOffsetDateTime(started),
    ...(ended === null ? {} : { endedAt: toOffsetDateTime(ended) }),
    ...(draft.breakdownId === null ? {} : { breakdownId: draft.breakdownId }),
    ...(remarks === '' ? {} : { remarks }),
  };
};
