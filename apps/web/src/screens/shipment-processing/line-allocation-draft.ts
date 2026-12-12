import { createLocalKey } from '../../patterns/local-key';
import type { ShipmentRequestLineCandidate } from './types';

export interface LotAllocationDraft {
  draftId: string;
  lotId: number | null;
  qty: string;
}

export interface LineAllocationDraft {
  shipmentRequestLineId: number;
  lineNo: number;
  itemId: number;
  uomId: number;
  requestedQty: number;
  allocatedQty: number;
  pickedQty: number;
  shippedQty: string;
  allocations: LotAllocationDraft[];
}

export const createLineAllocationDrafts = (
  lines: readonly ShipmentRequestLineCandidate[],
): LineAllocationDraft[] =>
  lines.map((line) => ({
    shipmentRequestLineId: line.shipmentRequestLineId,
    lineNo: line.lineNo,
    itemId: line.itemId,
    uomId: line.uomId,
    requestedQty: line.requestedQty,
    allocatedQty: line.allocatedQty,
    pickedQty: line.pickedQty,
    shippedQty: '',
    allocations: [],
  }));

export const addAllocation = (line: LineAllocationDraft): LineAllocationDraft => ({
  ...line,
  allocations: [...line.allocations, { draftId: createLocalKey(), lotId: null, qty: '' }],
});

export const removeAllocation = (
  line: LineAllocationDraft,
  draftId: string,
): LineAllocationDraft => ({
  ...line,
  allocations: line.allocations.filter((allocation) => allocation.draftId !== draftId),
});

export const setAllocationLot = (
  line: LineAllocationDraft,
  draftId: string,
  lotId: number,
): LineAllocationDraft => ({
  ...line,
  allocations: line.allocations.map((allocation) =>
    allocation.draftId === draftId ? { ...allocation, lotId } : allocation,
  ),
});

export const setAllocationQty = (
  line: LineAllocationDraft,
  draftId: string,
  qty: string,
): LineAllocationDraft => ({
  ...line,
  allocations: line.allocations.map((allocation) =>
    allocation.draftId === draftId ? { ...allocation, qty } : allocation,
  ),
});

export const setShippedQty = (
  line: LineAllocationDraft,
  shippedQty: string,
): LineAllocationDraft => ({
  ...line,
  shippedQty,
});

const parseQty = (raw: string): number | null => {
  if (raw.trim() === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
};

export const allocationSum = (line: LineAllocationDraft): number =>
  line.allocations.reduce((total, allocation) => total + (parseQty(allocation.qty) ?? 0), 0);

export type LineAllocationIssue =
  | 'SHIPPED_QTY_INVALID'
  | 'NO_ALLOCATIONS'
  | 'LOT_NOT_SELECTED'
  | 'ALLOCATION_QTY_INVALID'
  | 'DUPLICATE_LOT'
  | 'SUM_MISMATCH';

const SUM_EPSILON = 1e-6;

export const lineAllocationIssues = (line: LineAllocationDraft): LineAllocationIssue[] => {
  const issues: LineAllocationIssue[] = [];
  const shippedQty = parseQty(line.shippedQty);

  if (shippedQty === null) issues.push('SHIPPED_QTY_INVALID');
  if (line.allocations.length === 0) issues.push('NO_ALLOCATIONS');
  if (line.allocations.some((allocation) => allocation.lotId === null))
    issues.push('LOT_NOT_SELECTED');
  if (line.allocations.some((allocation) => parseQty(allocation.qty) === null)) {
    issues.push('ALLOCATION_QTY_INVALID');
  }

  const lotIds = line.allocations
    .map((allocation) => allocation.lotId)
    .filter((lotId): lotId is number => lotId !== null);
  if (new Set(lotIds).size !== lotIds.length) issues.push('DUPLICATE_LOT');

  const otherIssuesClear =
    shippedQty !== null &&
    line.allocations.length > 0 &&
    !line.allocations.some((allocation) => allocation.lotId === null) &&
    !line.allocations.some((allocation) => parseQty(allocation.qty) === null);

  if (
    otherIssuesClear &&
    shippedQty !== null &&
    Math.abs(allocationSum(line) - shippedQty) > SUM_EPSILON
  ) {
    issues.push('SUM_MISMATCH');
  }

  return issues;
};

export const isLineBalanced = (line: LineAllocationDraft): boolean =>
  lineAllocationIssues(line).length === 0;

export interface ShipmentLineAllocationRow {
  rowKey: string;
  shipmentRequestLineId: number;
  lineNo: number;
  itemId: number;
  uomId: number;
  requestedQty: number;
  allocatedQty: number;
  pickedQty: number;
  shippedQty: string;
  draftId: string;
  lotId: number | null;
  qty: string;
  isPlaceholder: boolean;
}

export const toAllocationRows = (
  lines: readonly LineAllocationDraft[],
): ShipmentLineAllocationRow[] =>
  lines.flatMap((line): ShipmentLineAllocationRow[] => {
    const base = {
      shipmentRequestLineId: line.shipmentRequestLineId,
      lineNo: line.lineNo,
      itemId: line.itemId,
      uomId: line.uomId,
      requestedQty: line.requestedQty,
      allocatedQty: line.allocatedQty,
      pickedQty: line.pickedQty,
      shippedQty: line.shippedQty,
    };

    if (line.allocations.length === 0) {
      return [
        {
          ...base,
          rowKey: `${String(line.shipmentRequestLineId)}:placeholder`,
          draftId: 'placeholder',
          lotId: null,
          qty: '',
          isPlaceholder: true,
        },
      ];
    }

    return line.allocations.map((allocation) => ({
      ...base,
      rowKey: `${String(line.shipmentRequestLineId)}:${allocation.draftId}`,
      draftId: allocation.draftId,
      lotId: allocation.lotId,
      qty: allocation.qty,
      isPlaceholder: false,
    }));
  });
