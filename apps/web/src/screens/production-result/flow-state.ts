import type { components } from '@omf-mes/api-client';

import { plantToday } from '../../patterns/plant-time';

export type DocumentIssueCreate = components['schemas']['DocumentIssueCreate'];
export type LotComplete = components['schemas']['LotComplete'];
type DocumentIssueSummary = components['schemas']['DocumentIssueSummary'];
type Item = components['schemas']['Item'];
type PageMeta = components['schemas']['PageMeta'];
type SerialNumber = components['schemas']['SerialNumber'];

export const CONTRACT_BATCH_SIZE = 1000;

export interface BatchCount {
  quantity: number;
  remaining: number;
}

export const nextBatchCount = (total: number): BatchCount | null => {
  if (!Number.isSafeInteger(total) || total <= 0) return null;

  const quantity = Math.min(total, CONTRACT_BATCH_SIZE);

  return { quantity, remaining: total - quantity };
};

export const chunkTargets = <T>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / CONTRACT_BATCH_SIZE) }, (_, index) =>
    items.slice(index * CONTRACT_BATCH_SIZE, (index + 1) * CONTRACT_BATCH_SIZE),
  );

export const hasResultOnLot = (
  results: readonly { lotAllocations?: readonly { lotId: number }[] }[] | undefined,
  lotId: number,
): boolean =>
  (results ?? []).some((result) =>
    (result.lotAllocations ?? []).some((allocation) => allocation.lotId === lotId),
  );

export const appliedGoodQty = (
  lot: { progress?: { goodQty: number } | null } | null | undefined,
): number | null => {
  const goodQty = lot?.progress?.goodQty;

  return goodQty !== undefined && goodQty > 0 ? goodQty : null;
};

export const hasSucceededIdentificationPrint = (
  summary: DocumentIssueSummary | undefined,
): boolean =>
  summary !== undefined && summary.issueCount > 0 && summary.lastPrintOutcome === 'SUCCEEDED';

export interface PageBoundary {
  page: number;
  totalPages: number;
  canPageUp: boolean;
  canPageDown: boolean;
}

export const completedLotPageBoundary = (meta: PageMeta | undefined): PageBoundary => {
  if (meta === undefined) {
    return { page: 1, totalPages: 0, canPageUp: false, canPageDown: false };
  }

  const page = Math.max(1, meta.page);
  const totalPages = Math.ceil(meta.total / Math.max(1, meta.size));

  return {
    page,
    totalPages,
    canPageUp: page > 1,
    canPageDown: page < totalPages,
  };
};

export const requiresIdentificationTag = (item: Item): boolean =>
  item.serialControlTypeCode !== 'NONE';

export const missingIdentificationCount = (actualQty: number, issuedCount: number): number =>
  Math.max(0, actualQty - issuedCount);

export const canMatchIdentificationCount = (actualQty: number, issuedCount: number): boolean =>
  actualQty > 0 && actualQty === issuedCount;

export const buildTagIssue = (
  serials: readonly SerialNumber[],
  options: { reissueReasonCode?: string; printerName?: string | null } = {},
): DocumentIssueCreate => ({
  documentTypeCode: 'IDENTIFICATION_TAG',
  targets: serials.map((serial) => ({
    targetTypeCode: 'SERIAL_NUMBER',
    targetId: serial.serialNumberId,
    lotId: serial.lotId,
  })),
  ...(options.reissueReasonCode === undefined
    ? {}
    : { reissueReasonCode: options.reissueReasonCode }),
  ...(options.printerName === undefined || options.printerName === null
    ? {}
    : { printerName: options.printerName }),
});

export const buildLotIssue = (lotId: number, printerName: string | null): DocumentIssueCreate => ({
  documentTypeCode: 'PRODUCTION_LOT_LABEL',
  targets: [{ targetTypeCode: 'LOT', targetId: lotId, lotId }],
  ...(printerName === null ? {} : { printerName }),
});

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

const offsetText = (at: Date): string => {
  const minutes = -at.getTimezoneOffset();
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);

  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

export const buildLotComplete = (
  at: Date,
  varianceReasonCode: string | null = null,
): LotComplete => ({
  ...(varianceReasonCode === null ? {} : { completionVarianceReasonCode: varianceReasonCode }),
  businessDate: plantToday(at),
  occurredAt: `${String(at.getFullYear())}-${pad(at.getMonth() + 1, 2)}-${pad(
    at.getDate(),
    2,
  )}T${pad(at.getHours(), 2)}:${pad(at.getMinutes(), 2)}:${pad(
    at.getSeconds(),
    2,
  )}${offsetText(at)}`,
});

export type ScanVerdict = 'empty' | 'mismatch' | 'match';

export const judgeLotScan = (scanned: string, currentLotNo: string): ScanVerdict => {
  const normalized = scanned.trim();
  if (normalized === '') return 'empty';

  return normalized === currentLotNo ? 'match' : 'mismatch';
};
