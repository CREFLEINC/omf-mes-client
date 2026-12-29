import type {
  components,
  DashboardCardForward,
  DashboardCardNotYetReasonCode,
  DashboardProduction,
  DashboardQuality,
  DashboardShipment,
  DashboardSummarySections,
  DashboardTrendItemGroup,
  DashboardTrendPointForward,
} from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { toEquipmentView, type EquipmentView } from './equipment';

type DashboardSummarySchema = components['schemas']['DashboardSummary'];
type DashboardSummary = Omit<DashboardSummarySchema, 'trend'> & {
  trend?: Omit<NonNullable<DashboardSummarySchema['trend']>, 'points'> & {
    points: DashboardTrendPointForward[];
  };
} & DashboardSummarySections;
type DashboardCard = components['schemas']['DashboardCard'] & DashboardCardForward;
type Notification = components['schemas']['Notification'];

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

export type CardValueStatus = DashboardCard['valueStatusCode'];

export interface DashboardCardView {
  cardCode: string;
  label: string;
  value: number;
  unit: string | null;
  deltaRatio: number | null;
  note: string | null;
  valueStatusCode: CardValueStatus;
  excludedCount: number | null;
  notYetReasonCode: DashboardCardNotYetReasonCode | null;
}

export interface DashboardTrendPointView {
  label: string;
  value: number | null;
  groups: DashboardTrendItemGroup[] | null;
}

export interface DashboardTrendView {
  seriesName: string | null;
  unit: string | null;
  targetValue: number | null;
  points: DashboardTrendPointView[];
  asOfText: string | null;
}

export interface DashboardAlertView {
  notificationId: number;
  eventCode: string;
  message: string;
  occurredAt: string;
  occurredAtText: string;
  read: boolean;
  locationPath: string | null;
}

export interface DashboardView {
  baseDate: string;
  plantId: number | null;
  cards: DashboardCardView[];
  alerts: DashboardAlertView[];
  trend: DashboardTrendView | null;
  equipment: EquipmentView | null;
  shipment: DashboardShipment | null;
  quality: DashboardQuality | null;
  production: DashboardProduction | null;
}

export const formatAsOf = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;

  return formatPlantDateTime(value);
};

const groupThousands = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export const formatFigure = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  const whole = Math.trunc(abs);
  const fraction = Math.round((abs - whole) * 10);

  return fraction === 0
    ? `${sign}${groupThousands(String(whole))}`
    : `${sign}${groupThousands(String(whole))}.${String(fraction)}`;
};

export const toChartMax = (
  points: readonly Pick<DashboardTrendPointView, 'value'>[],
  targetValue: number | null,
): number | undefined => {
  if (targetValue === null || points.length === 0) return undefined;

  const dataMax = points.reduce((max, point) => Math.max(max, point.value ?? 0), 0);

  return targetValue > dataMax ? targetValue : undefined;
};

const NICE_STEPS = [1, 2, 2.5, 5, 10] as const;

export const toNiceAxis = (top: number): { max: number; ticks: number } | undefined => {
  if (!(top > 0)) return undefined;

  const raw = top / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = (NICE_STEPS.find((nice) => nice * magnitude >= raw) ?? 10) * magnitude;
  const divisions = Math.max(1, Math.ceil(top / step - 1e-9));

  return { max: step * divisions, ticks: divisions + 1 };
};

const toCardView = (source: DashboardCard): DashboardCardView => ({
  cardCode: source.cardCode,
  label: source.label,
  value: source.value,
  unit: source.unit ?? null,
  deltaRatio: source.deltaRatio ?? null,
  note: source.note ?? null,
  valueStatusCode: source.valueStatusCode,
  excludedCount: source.excludedCount ?? null,
  notYetReasonCode: source.notYetReasonCode ?? null,
});

const toAlertView = (source: Notification): DashboardAlertView => ({
  notificationId: source.notificationId,
  eventCode: source.eventCode,
  message: source.message,
  occurredAt: source.occurredAt,
  occurredAtText: formatAsOf(source.occurredAt) ?? source.occurredAt,
  read: source.read,
  locationPath: source.locationPath ?? null,
});

export const toDashboardView = (source: DashboardSummary): DashboardView => ({
  baseDate: source.baseDate,
  plantId: source.plantId ?? null,
  cards: source.cards.map(toCardView),
  alerts: (source.alerts ?? []).map(toAlertView),
  trend:
    source.trend === undefined
      ? null
      : {
          seriesName: source.trend.seriesName ?? null,
          unit: source.trend.unit ?? null,
          targetValue: source.trend.targetValue ?? null,
          points: source.trend.points.map((point) => ({
            label: point.label,
            value: point.value,
            groups: point.byItemGroup ?? null,
          })),
          asOfText: formatAsOf(source.trend.asOf),
        },
  equipment: toEquipmentView(source.equipment),
  shipment: source.shipment ?? null,
  quality: source.quality ?? null,
  production: source.production ?? null,
});
