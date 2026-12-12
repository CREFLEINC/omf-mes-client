import type { components } from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

type MaintenanceResult = components['schemas']['MaintenanceResult'];
type Mold = components['schemas']['Mold'];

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

export interface ToolView {
  moldId: number;
  moldCode: string;
  moldName: string;
  currentShotCount: number;
  guaranteedShotCount: number | null;
}

export interface ToolResultView {
  maintenanceResultId: number;
  maintenanceOrderId: number | null;
  startedAt: string;
  finishedAt: string | null;
  resultNote: string;
  resetCounter: boolean;
  shotCountBeforeReset: number | null;
  shotCountAfterReset: number | null;
  closed: boolean;
}

export interface ToolResultListResult {
  items: ToolResultView[];
  page: PageMeta;
}

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

export const toToolView = (source: Mold): ToolView => ({
  moldId: source.moldId,
  moldCode: source.moldCode,
  moldName: source.moldName,
  currentShotCount: source.currentShotCount,
  guaranteedShotCount: nullable(source.guaranteedShotCount),
});

export const toToolResultView = (source: MaintenanceResult): ToolResultView => ({
  maintenanceResultId: source.maintenanceResultId,
  maintenanceOrderId: nullable(source.maintenanceOrderId),
  startedAt: source.startedAt,
  finishedAt: nullable(source.finishedAt),
  resultNote: source.resultNote,
  resetCounter: source.resetCounter ?? false,
  shotCountBeforeReset: nullable(source.shotCountBeforeReset),
  shotCountAfterReset: nullable(source.shotCountAfterReset),
  closed: source.closed ?? false,
});

const groupThousands = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export const formatCount = (value: number): string => groupThousands(String(Math.round(value)));

export const formatMoment = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
