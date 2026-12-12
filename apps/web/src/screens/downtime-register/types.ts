import type { components } from '@omf-mes/api-client';

type DowntimeResponse = components['schemas']['Downtime'];
type BreakdownResponse = components['schemas']['Breakdown'];

export interface DowntimeView {
  downtimeId: number;
  equipmentId: number;
  reasonCode: string;
  reasonName: string | null;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
  breakdownId: number | null;
  remarks: string | null;
}

export const isOngoing = (downtime: Pick<DowntimeView, 'endedAt'>): boolean =>
  downtime.endedAt === null;

export const toDowntimeView = (downtime: DowntimeResponse): DowntimeView => ({
  downtimeId: downtime.downtimeId,
  equipmentId: downtime.equipmentId,
  reasonCode: downtime.reasonCode,
  reasonName: downtime.reasonName ?? null,
  startedAt: downtime.startedAt,
  endedAt: downtime.endedAt ?? null,
  durationMinutes: downtime.durationMinutes ?? null,
  breakdownId: downtime.breakdownId ?? null,
  remarks: downtime.remarks ?? null,
});

export interface BreakdownView {
  breakdownId: number;
  breakdownNo: string | null;
  symptom: string;
  stoppedAt: string | null;
}

export const toBreakdownView = (breakdown: BreakdownResponse): BreakdownView => ({
  breakdownId: breakdown.breakdownId,
  breakdownNo: breakdown.breakdownNo ?? null,
  symptom: breakdown.symptom,
  stoppedAt: breakdown.stoppedAt ?? null,
});
