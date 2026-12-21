import { parseQtyInput } from '../../patterns/package-qty';
import type { ItemBrief } from './batch-queries';
import { masterLotTypeOf, parseLotType, type BatchRow } from './batch-rows';

export interface DefaultsDraft {
  lotSize: string;
  packageUomCode: string;
  packageCount: string;
}

export const EMPTY_DEFAULTS_DRAFT: DefaultsDraft = {
  lotSize: '',
  packageUomCode: '',
  packageCount: '',
};

export type DefaultsField = keyof DefaultsDraft;

export type DefaultsIssue = 'LOT_SIZE' | 'UOM' | 'PAIR' | 'COUNT' | 'INDIVISIBLE';

export type UomIdOf = (uomCode: string) => number | null;

export interface DefaultsPatch {
  itemId: number;
  defaultLotStorageUomId?: number;
  defaultProductionLotSize?: number;
  defaultPackageUomId?: number;
  defaultPackageCount?: number;
}

export const lacksLotSize = (item: ItemBrief): boolean =>
  item.defaultLotSize === null || item.defaultLotStorageUomId === null;

export const lacksPackage = (item: ItemBrief): boolean =>
  item.defaultPackageUomId === null || item.defaultPackageCount === null;

export const missingDefaultItems = (
  rows: readonly BatchRow[],
  itemOf: (code: string) => ItemBrief | null | undefined,
): ItemBrief[] => {
  const found = new Map<number, ItemBrief>();
  for (const row of rows) {
    const item = itemOf(row.itemCode);
    if (item === null || item === undefined || found.has(item.itemId)) continue;
    const lotType = parseLotType(row.lotTypeCode) ?? masterLotTypeOf(item.itemTypeCode);
    if (lotType !== 'MATERIAL') continue;
    if (lacksLotSize(item) || lacksPackage(item)) found.set(item.itemId, item);
  }
  return [...found.values()];
};

export const draftOf = (item: ItemBrief): DefaultsDraft => ({
  lotSize: lacksLotSize(item) && item.defaultLotSize !== null ? String(item.defaultLotSize) : '',
  packageUomCode: '',
  packageCount: '',
});

const isDraftBlank = (draft: DefaultsDraft): boolean =>
  draft.lotSize.trim() === '' &&
  draft.packageUomCode.trim() === '' &&
  draft.packageCount.trim() === '';

const splitsToTenths = (size: number, count: number): boolean => {
  const tenths = size * 10;
  const rounded = Math.round(tenths);
  return Math.abs(tenths - rounded) < 1e-6 && rounded % count === 0;
};

export const defaultsIssues = (
  item: ItemBrief,
  draft: DefaultsDraft,
  uomIdOf: UomIdOf,
): Partial<Record<DefaultsField, DefaultsIssue>> => {
  const issues: Partial<Record<DefaultsField, DefaultsIssue>> = {};
  let lotSize = lacksLotSize(item) ? null : item.defaultLotSize;
  if (lacksLotSize(item) && draft.lotSize.trim() !== '') {
    const entered = parseQtyInput(draft.lotSize);
    if (entered === null || !(entered > 0)) issues.lotSize = 'LOT_SIZE';
    else lotSize = entered;
  }
  if (!lacksPackage(item)) return issues;
  const hasUom = draft.packageUomCode.trim() !== '';
  const hasCount = draft.packageCount.trim() !== '';
  if (hasUom && uomIdOf(draft.packageUomCode) === null) issues.packageUomCode = 'UOM';
  if (hasUom !== hasCount) {
    issues[hasUom ? 'packageCount' : 'packageUomCode'] = 'PAIR';
    return issues;
  }
  if (!hasCount) return issues;
  const count = parseQtyInput(draft.packageCount);
  if (count === null || !Number.isInteger(count) || count < 1) {
    issues.packageCount = 'COUNT';
  } else if (lotSize !== null && !splitsToTenths(lotSize, count)) {
    issues.packageCount = 'INDIVISIBLE';
  }
  return issues;
};

export const defaultsPatchOf = (
  item: ItemBrief,
  draft: DefaultsDraft,
  uomIdOf: UomIdOf,
): DefaultsPatch | null => {
  if (isDraftBlank(draft) || Object.keys(defaultsIssues(item, draft, uomIdOf)).length > 0) {
    return null;
  }
  const patch: DefaultsPatch = { itemId: item.itemId };
  const lotSize = parseQtyInput(draft.lotSize);
  if (lacksLotSize(item) && lotSize !== null) {
    patch.defaultProductionLotSize = lotSize;
    patch.defaultLotStorageUomId = item.defaultLotStorageUomId ?? item.baseUomId;
  }
  const count = parseQtyInput(draft.packageCount);
  const packageUomId = uomIdOf(draft.packageUomCode);
  if (lacksPackage(item) && packageUomId !== null && count !== null) {
    patch.defaultPackageUomId = packageUomId;
    patch.defaultPackageCount = count;
  }
  return Object.keys(patch).length > 1 ? patch : null;
};

export const clearPackageFilledWithout = (
  row: BatchRow,
  before: ItemBrief,
  packageUomCode: string | null,
): BatchRow => {
  if (!lacksLotSize(before) || packageUomCode === null || before.defaultPackageCount === null) {
    return row;
  }
  return row.packageUomCode.trim() === packageUomCode &&
    row.packageCount.trim() === String(before.defaultPackageCount)
    ? { ...row, packageUomCode: '', packageCount: '' }
    : row;
};
