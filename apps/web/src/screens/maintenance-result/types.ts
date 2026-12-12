import type { components } from '@omf-mes/api-client';
import { formatPlantDateTime } from '../../patterns/plant-time';

type MaintenanceResult = components['schemas']['MaintenanceResult'];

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

export const EQUIPMENT_TARGET = 'EQUIPMENT';

export interface ResultPartView {
  sparePartId: number;
  partName: string | null;
  usedQty: number;
  goodsIssueId: number | null;
  goodsIssueNo: string | null;
  issuedAt: string | null;
  uomCode: string | null;
}

export interface ResultView {
  maintenanceResultId: number;
  maintenanceOrderId: number | null;
  breakdownId: number | null;
  targetTypeCode: string;
  targetId: number;
  startedAt: string;
  finishedAt: string | null;
  resultNote: string;
  performedByUserId: number | null;
  isOutsourced: boolean;
  outsourceVendorName: string | null;
  closed: boolean;
  parts: ResultPartView[];
}

export interface ResultListResult {
  items: ResultView[];
  page: PageMeta;
}

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

export const toResultView = (source: MaintenanceResult): ResultView => ({
  maintenanceResultId: source.maintenanceResultId,
  maintenanceOrderId: nullable(source.maintenanceOrderId),
  breakdownId: nullable(source.breakdownId),
  targetTypeCode: source.targetTypeCode,
  targetId: source.targetId,
  startedAt: source.startedAt,
  finishedAt: nullable(source.finishedAt),
  resultNote: source.resultNote,
  performedByUserId: nullable(source.performedByUserId),
  isOutsourced: source.isOutsourced ?? false,
  outsourceVendorName: nullable(source.outsourceVendorName),
  closed: source.closed ?? false,
  parts: (source.parts ?? []).map((part) => ({
    sparePartId: part.sparePartId,
    partName: nullable(part.partName),
    usedQty: part.usedQty,
    goodsIssueId: nullable(part.goodsIssueId),
    goodsIssueNo: nullable(part.goodsIssueNo),
    issuedAt: nullable(part.issuedAt),
    uomCode: nullable(part.uomCode),
  })),
});

export const formatMoment = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
