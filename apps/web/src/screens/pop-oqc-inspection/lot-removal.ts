import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { toDefectInputs, type DefectRowDraft } from '../../patterns/defect-reason-rows';
import { formatBaseQty, isCountUom, parseQtyInput } from '../../patterns/package-qty';
import { locationLabelWithRole } from '../../patterns/system-location';
import {
  conflictingLotIdOf,
  errorCodesOf,
  type LotOqcInspectionResult,
  type LotOqcLookup,
  type RemovalInput,
} from './lot-model';

export type LotOqcStockLocation = components['schemas']['LotOqcStockLocation'];
export type LotOqcRefillCandidate = components['schemas']['LotOqcRefillCandidate'];
type RefillBlockedCode = NonNullable<LotOqcRefillCandidate['blockedCode']>;
type RemovalBlockedCode = NonNullable<LotOqcLookup['removalBlockedCode']>;

const t = messages.popLotOqc.removal;

const PRECISION = 1_000_000;

const rounded = (qty: number): number => Math.round(qty * PRECISION) / PRECISION;

const sumOf = (qtys: readonly number[]): number =>
  rounded(qtys.reduce((total, qty) => total + qty, 0));

export const defectTotalOf = (rows: readonly DefectRowDraft[]): number =>
  sumOf(toDefectInputs(rows).map((defect) => defect.defectQty));

export const lotQtyOf = (lookup: LotOqcLookup): number =>
  sumOf([...lookup.stocks.map((stock) => stock.qty), lookup.receivableQty]);

export const stockLocationLabel = (location: LotOqcStockLocation): string =>
  `${location.warehouseCode} ${locationLabelWithRole({
    locationCode: location.locationCode,
    aliasName: location.locationAliasName,
    systemRoleCode: location.systemRoleCode,
  })}`;

export interface RefillRow {
  lot: LotOqcRefillCandidate;
  locationId: number | null;
  qty: string;
}

const locationOf = (
  locations: readonly LotOqcStockLocation[],
  locationId: number | null,
): LotOqcStockLocation | null =>
  locations.length === 1
    ? (locations[0] ?? null)
    : (locations.find((each) => each.locationId === locationId) ?? null);

export const refillTotalOf = (rows: readonly RefillRow[]): number =>
  sumOf(rows.map((row) => parseQtyInput(row.qty) ?? 0));

export const refillRowOf = (
  lot: LotOqcRefillCandidate,
  removedQty: number,
  rows: readonly RefillRow[],
): RefillRow => {
  const only = lot.locations.length === 1 ? lot.locations[0] : undefined;
  const left = rounded(removedQty - refillTotalOf(rows));
  const qty = Math.min(left, only?.availableQty ?? lot.availableQty);

  return { lot, locationId: only?.locationId ?? null, qty: qty > 0 ? String(qty) : '' };
};

export interface RemovalDraft {
  qty: string;
  locationId: number | null;
  refills: readonly RefillRow[];
}

export interface RemovalLimits {
  defectTotal: number;
  lotQty: number;
  locations: readonly LotOqcStockLocation[];
  uomCode: string;
}

const removedQtyProblem = (draft: RemovalDraft, limits: RemovalLimits): string | null => {
  const { defectTotal, lotQty, locations, uomCode } = limits;
  const qty = parseQtyInput(draft.qty);
  if (qty === null) return t.problem.qty;
  if (isCountUom(uomCode) && !Number.isInteger(qty)) return t.problem.integer;
  if (qty > defectTotal) return t.problem.overDefects(formatBaseQty(defectTotal, uomCode));
  if (qty === 0) return null;
  if (qty >= lotQty) return t.problem.wholeLot;
  const location = locationOf(locations, draft.locationId);
  if (location === null) return t.problem.location;

  return qty > location.availableQty
    ? t.problem.overLocation(formatBaseQty(location.availableQty, uomCode))
    : null;
};

const refillRowProblem = (row: RefillRow, uomCode: string): string | null => {
  const { lotNo, locations } = row.lot;
  const location = locationOf(locations, row.locationId);
  if (location === null) return t.problem.refillLocation(lotNo);
  const qty = parseQtyInput(row.qty);
  if (qty === null || qty <= 0) return t.problem.refillQty(lotNo);
  if (isCountUom(uomCode) && !Number.isInteger(qty)) return t.problem.integer;

  return qty > location.availableQty
    ? t.problem.overSource(lotNo, formatBaseQty(location.availableQty, uomCode))
    : null;
};

export const removableQtyOf = (draft: RemovalDraft, limits: RemovalLimits): number | null => {
  const qty = parseQtyInput(draft.qty);

  return qty !== null && qty > 0 && removedQtyProblem(draft, limits) === null ? qty : null;
};

export const removalProblemOf = (draft: RemovalDraft, limits: RemovalLimits): string | null => {
  const problem = removedQtyProblem(draft, limits);
  const removedQty = parseQtyInput(draft.qty) ?? 0;
  if (problem !== null || removedQty === 0) return problem;
  const rowProblem = draft.refills
    .map((row) => refillRowProblem(row, limits.uomCode))
    .find((each) => each !== null);
  if (rowProblem !== undefined) return rowProblem;

  return refillTotalOf(draft.refills) > removedQty
    ? t.problem.overRemoved(formatBaseQty(removedQty, limits.uomCode))
    : null;
};

export const toRemovalInput = (
  draft: RemovalDraft,
  limits: RemovalLimits,
  businessDate: string,
): RemovalInput | null => {
  const removedQty = removableQtyOf(draft, limits);
  if (removedQty === null) return null;
  const removalLocation = locationOf(limits.locations, draft.locationId);
  const refills = draft.refills.flatMap((row) => {
    const location = locationOf(row.lot.locations, row.locationId);
    const qty = parseQtyInput(row.qty);

    return location === null || qty === null
      ? []
      : [{ sourceLotId: row.lot.lotId, sourceLocationId: location.locationId, qty }];
  });

  return {
    removedQty,
    businessDate,
    ...(removalLocation === null ? {} : { removalLocationId: removalLocation.locationId }),
    ...(refills.length === 0 ? {} : { refills }),
  };
};

const isOneOf = <Code extends string>(texts: Record<Code, string>, code: string): code is Code =>
  Object.hasOwn(texts, code);

export const refillBlockedTextOf = (code: RefillBlockedCode): string => t.refillBlocked[code];

export const removalBlockedTextOf = (code: RemovalBlockedCode): string => t.blocked[code];

export const refillErrorOf = (
  error: ApiError | null,
  rows: readonly RefillRow[],
): string | null => {
  const lotId = conflictingLotIdOf(error);
  if (lotId === null) return null;
  const lotNo = rows.find((row) => row.lot.lotId === lotId)?.lot.lotNo;
  const code = errorCodesOf(error).find((each) => isOneOf(t.refillBlocked, each));
  if (lotNo === undefined || code === undefined) return null;

  return t.refillFailed(lotNo, t.refillBlocked[code]);
};

export const removalErrorOf = (error: ApiError | null): string | null => {
  if (conflictingLotIdOf(error) !== null) return null;
  const code = errorCodesOf(error).find((each) => isOneOf(t.blocked, each));

  return code === undefined ? null : t.blocked[code];
};

export const defectBoxNameOf = (workOrderNo: string | null | undefined): string =>
  workOrderNo == null ? t.box.sameWorkOrder : t.box.ofWorkOrder(workOrderNo);

const newDefectBoxTextOf = (workOrderNo: string | null | undefined): string =>
  workOrderNo == null ? t.box.create : `${t.box.create}. ${t.box.write(workOrderNo)}`;

export const defectBoxTextOf = (
  lookup: LotOqcLookup,
  draft: RemovalDraft,
  removedQty: number,
): string | null => {
  const { openDefectLots, workOrderNo, uomCode } = lookup;
  if (openDefectLots === undefined) return null;
  const location = locationOf(lookup.removalLocations, draft.locationId);
  const open = openDefectLots.find((each) => each.locationId === location?.locationId);

  return open === undefined
    ? newDefectBoxTextOf(workOrderNo)
    : t.box.add(
        defectBoxNameOf(workOrderNo),
        formatBaseQty(open.totalQty, uomCode),
        formatBaseQty(sumOf([open.totalQty, removedQty]), uomCode),
      );
};

export const savedDefectBoxTextOf = (
  { workOrderNo, uomCode }: Pick<LotOqcLookup, 'workOrderNo' | 'uomCode'>,
  { totalQty, isNew }: NonNullable<LotOqcInspectionResult['defectLot']>,
): string | null => {
  if (totalQty === undefined) return null;

  return isNew === true
    ? newDefectBoxTextOf(workOrderNo)
    : t.box.total(defectBoxNameOf(workOrderNo), formatBaseQty(totalQty, uomCode));
};

export const removalSummaryOf = ({
  removedQty,
  refills,
  uomCode,
}: {
  removedQty: number;
  refills: readonly { qty: number }[];
  uomCode: string;
}): string =>
  t.summary(
    formatBaseQty(removedQty, uomCode),
    formatBaseQty(sumOf(refills.map((refill) => refill.qty)), uomCode),
  );
