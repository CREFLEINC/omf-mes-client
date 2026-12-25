import type { ApiError } from '@omf-mes/api-client';

import type { GoodsIssue, GoodsIssueLine } from './issue-cancel';
import { reasonsOf } from './issue-errors';

const SUPPLIER_RETURN = 'SUPPLIER_RETURN';
const SERVER_FAULT = 500;

export type ScanPostKind = 'supplierReturn' | 'disposal';

export const scanPostKindOf = (issue: Pick<GoodsIssue, 'issueTypeCode'>): ScanPostKind =>
  issue.issueTypeCode === SUPPLIER_RETURN ? 'supplierReturn' : 'disposal';

export interface ItemLots {
  itemId: number;
  lines: GoodsIssueLine[];
}

export const linesByItem = (
  lines: readonly GoodsIssueLine[],
  placeOf: (locationId: number) => string,
): ItemLots[] => {
  const groups = new Map<number, GoodsIssueLine[]>();

  for (const line of lines) {
    groups.set(line.itemId, [...(groups.get(line.itemId) ?? []), line]);
  }

  return [...groups].map(([itemId, own]) => ({
    itemId,
    lines: [...own].sort(
      (a, b) =>
        placeOf(a.sourceLocationId).localeCompare(placeOf(b.sourceLocationId)) ||
        a.lotNo.localeCompare(b.lotNo),
    ),
  }));
};

export const lotIdsOf = (lines: readonly GoodsIssueLine[]): number[] => [
  ...new Set(lines.map((line) => line.lotId)),
];

export type ScanPostFailure =
  { kind: 'unknown' } | { kind: 'changed' } | { kind: 'refused'; reasons: string[] };

const LINE_FIELD = /^lines\[(\d+)\]/;

export const scanPostFailureOf = (
  error: ApiError,
  lines: readonly GoodsIssueLine[],
): ScanPostFailure => {
  if (error.kind === 'network' || (error.status ?? 0) >= SERVER_FAULT) return { kind: 'unknown' };
  if (error.kind === 'conflict') return { kind: 'changed' };
  if (error.kind !== 'validation' && error.kind !== 'stateLocked') {
    return { kind: 'refused', reasons: reasonsOf(error) };
  }

  return {
    kind: 'refused',
    reasons: error.errors.flatMap(({ field, message }) => {
      const index = LINE_FIELD.exec(field ?? '')?.[1];
      const lotNo = index === undefined ? undefined : lines[Number(index)]?.lotNo;

      if (message === '') return [];
      return [lotNo === undefined ? message : `${lotNo}: ${message}`];
    }),
  };
};
