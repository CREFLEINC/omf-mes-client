import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { GroupBy } from './filters';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.downtimeSummary;

type DowntimeSummary = components['schemas']['DowntimeSummary'];
type Downtime = components['schemas']['Downtime'];

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface DistributionRow {
  key: string;
  label: string;
  count: number;
  totalMinutes: number;
  averageMinutes: number | null;
  sharePercent: number | null;
}

export interface DowntimeSummaryView {
  operatingMinutes: number;
  plannedDowntimeMinutes: number | null;
  actualDowntimeMinutes: number;
  availabilityPercent: number | null;
  openIntervalCount: number;
  overlappingIntervalCount: number;
  minorStopCount: number | null;
  minorStopMinutes: number | null;
  minorStopThresholdMinutes: number | null;
  sessionsWithoutEquipmentCount: number | null;
  correctiveMaintenanceCount: number | null;
  preventiveMaintenanceCount: number | null;
  breakdownsClosedWithoutOrderCount: number | null;
  rows: DistributionRow[];
}

export interface DowntimeIntervalView {
  downtimeId: number;
  equipmentCode: string | null;
  reasonCode: string;
  reasonName: string | null;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
}

const groupThousands = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export const formatCount = (value: number): string => groupThousands(String(Math.round(value)));

export const formatDecimal = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  const whole = Math.trunc(abs);
  const fraction = Math.round((abs - whole) * 10);

  return fraction === 0
    ? `${sign}${groupThousands(String(whole))}`
    : `${sign}${groupThousands(String(whole))}.${String(fraction)}`;
};

export const formatDuration = (minutes: number): string => {
  const total = Math.round(minutes);
  const hours = Math.trunc(total / 60);
  const rest = total % 60;

  if (hours === 0) return t.duration.minutesOnly(formatCount(rest));
  if (rest === 0) return t.duration.hoursOnly(formatCount(hours));

  return t.duration.hoursMinutes(formatCount(hours), String(rest));
};

const nullable = (value: number | null | undefined): number | null => value ?? null;

export const toDistributionRows = (
  source: DowntimeSummary,
  groupBy: GroupBy,
): DistributionRow[] => {
  switch (groupBy) {
    case 'REASON':
      return (source.byReason ?? []).map((row) => ({
        key: row.reasonCode,
        label:
          row.reasonName === undefined || row.reasonName === '' ? row.reasonCode : row.reasonName,
        count: row.count,
        totalMinutes: row.totalMinutes,
        averageMinutes: nullable(row.averageMinutes),
        sharePercent: nullable(row.sharePercent),
      }));
    case 'EQUIPMENT':
      return (source.byEquipment ?? []).map((row) => ({
        key: String(row.equipmentId),
        label:
          row.equipmentName === undefined || row.equipmentName === null || row.equipmentName === ''
            ? row.equipmentCode
            : `${row.equipmentCode} · ${row.equipmentName}`,
        count: row.count,
        totalMinutes: row.totalMinutes,
        averageMinutes: nullable(row.averageMinutes),
        sharePercent: nullable(row.sharePercent),
      }));
    case 'PERIOD':
      return (source.byPeriod ?? []).map((row) => ({
        key: row.periodStart,
        label: row.periodStart,
        count: row.count,
        totalMinutes: row.totalMinutes,
        averageMinutes: null,
        sharePercent: null,
      }));
  }
};

export const toSummaryView = (source: DowntimeSummary, groupBy: GroupBy): DowntimeSummaryView => ({
  operatingMinutes: source.operatingMinutes,
  plannedDowntimeMinutes: nullable(source.plannedDowntimeMinutes),
  actualDowntimeMinutes: source.actualDowntimeMinutes,
  availabilityPercent: nullable(source.availabilityPercent),
  openIntervalCount: source.openIntervalCount,
  overlappingIntervalCount: source.overlappingIntervalCount,
  minorStopCount: nullable(source.minorStopCount),
  minorStopMinutes: nullable(source.minorStopMinutes),
  minorStopThresholdMinutes: nullable(source.minorStopThresholdMinutes),
  sessionsWithoutEquipmentCount: nullable(source.sessionsWithoutEquipmentCount),
  correctiveMaintenanceCount: nullable(source.correctiveMaintenanceCount),
  preventiveMaintenanceCount: nullable(source.preventiveMaintenanceCount),
  breakdownsClosedWithoutOrderCount: nullable(source.breakdownsClosedWithoutOrderCount),
  rows: toDistributionRows(source, groupBy),
});

export const formatMoment = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

export const toIntervalView = (source: Downtime): DowntimeIntervalView => ({
  downtimeId: source.downtimeId,
  equipmentCode: source.equipmentCode ?? null,
  reasonCode: source.reasonCode,
  reasonName: source.reasonName ?? null,
  startedAt: source.startedAt,
  endedAt: source.endedAt ?? null,
  durationMinutes: nullable(source.durationMinutes),
});
