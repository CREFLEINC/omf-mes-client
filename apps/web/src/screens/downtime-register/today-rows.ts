import type { components } from '@omf-mes/api-client';

import { toPlantDateTimeParts } from '../../patterns/plant-time';

import { toDowntimeView, type DowntimeView } from '../../patterns/pop-ongoing-downtime';

type DowntimeCreate = components['schemas']['DowntimeCreate'];
type Downtime = components['schemas']['Downtime'];

export interface TodayRow {
  key: string;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
  reasonLabel: string;
  remarks: string | null;
}

export type ReasonNames = ReadonlyMap<string, string>;

const toReasonLabel = (reasonCode: string, serverName: string | null, names: ReasonNames): string =>
  serverName ?? names.get(reasonCode) ?? reasonCode;

export const fromDowntimeView = (downtime: DowntimeView, names: ReasonNames): TodayRow => ({
  key: `downtime:${String(downtime.downtimeId)}`,
  startedAt: downtime.startedAt,
  endedAt: downtime.endedAt,
  durationMinutes: downtime.durationMinutes,
  reasonLabel: toReasonLabel(downtime.reasonCode, downtime.reasonName, names),
  remarks: downtime.remarks,
});

export const fromAccepted = (downtime: Downtime, names: ReasonNames): TodayRow =>
  fromDowntimeView(toDowntimeView(downtime), names);

export const fromPending = (
  idempotencyKey: string,
  body: DowntimeCreate,
  names: ReasonNames,
): TodayRow => ({
  key: `pending:${idempotencyKey}`,
  startedAt: body.startedAt,
  endedAt: body.endedAt ?? null,
  durationMinutes: null,
  reasonLabel: toReasonLabel(body.reasonCode, null, names),
  remarks: body.remarks ?? null,
});

export const startedOn = (row: TodayRow, day: string): boolean => {
  const at = new Date(row.startedAt);
  if (Number.isNaN(at.getTime())) return false;

  return toPlantDateTimeParts(at.toISOString())?.date === day;
};

export const byStartedAtDesc = (left: TodayRow, right: TodayRow): number =>
  right.startedAt.localeCompare(left.startedAt);
