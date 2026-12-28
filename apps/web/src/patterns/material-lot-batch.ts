import type { MaterialLotBatchCreate, MaterialPackageInput } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { matchesPackage, packageProduct, parseQtyInput } from './package-qty';
import { plantToday } from './plant-time';
import { runRequest } from './request';
import { fetchAllPages } from './fetch-all-pages';

export type BatchSource = 'item' | 'itemStorage' | 'none';

export interface ItemLotDefault {
  lotQty: number;
  package: { uomId: number; count: number; qtyPerPackage: number } | null;
}

export interface ItemLotFields {
  baseUomId: number;
  defaultLotStorageUomId?: number | null;
  defaultProductionLotSize?: number | null;
  defaultPackageUomId?: number | null;
  defaultPackageCount?: number | null;
}

const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;

export const itemLotDefaultOf = (
  item: ItemLotFields,
  storageRate: number | null,
): ItemLotDefault | null => {
  const storageUomId = item.defaultLotStorageUomId ?? null;
  const size = item.defaultProductionLotSize ?? null;

  if (storageUomId === null || size === null || !(size > 0)) return null;

  let lotQty = size;

  if (storageUomId !== item.baseUomId) {
    if (storageRate === null || !(storageRate > 0)) return null;
    lotQty = round6(size * storageRate);
  }

  const packageUomId = item.defaultPackageUomId ?? null;
  const packageCount = item.defaultPackageCount ?? null;

  return {
    lotQty,
    package:
      packageUomId === null || packageCount === null || packageCount < 1
        ? null
        : {
            uomId: packageUomId,
            count: packageCount,
            qtyPerPackage: round6(lotQty / packageCount),
          },
  };
};

export interface ItemStorageUnit {
  uomId: number;
  qtyPerPackage: number | null;
}

export interface BatchDraft {
  packageOn: boolean;
  packageUomId: number | null;
  packageCount: string;
  qtyPerPackage: string;
  lotQty: string;
  lotQtyEdited: boolean;
  supplierLotNo: string;
  lotCount: string;
}

export interface BatchPrefill {
  source: BatchSource;
  draft: BatchDraft;
  defaultWithoutPackage: boolean;
}

const EMPTY_DRAFT: BatchDraft = {
  packageOn: false,
  packageUomId: null,
  packageCount: '',
  qtyPerPackage: '',
  lotQty: '',
  lotQtyEdited: false,
  supplierLotNo: '',
  lotCount: '',
};

const text = (value: number): string => String(value);

export const prefillBatch = (
  itemDefault: ItemLotDefault | null,
  storage: ItemStorageUnit | null,
): BatchPrefill => {
  if (itemDefault !== null) {
    const pkg = itemDefault.package;

    return {
      source: 'item',
      defaultWithoutPackage: pkg === null,
      draft: {
        ...EMPTY_DRAFT,
        packageOn: pkg !== null,
        packageUomId: pkg?.uomId ?? storage?.uomId ?? null,
        packageCount: pkg === null ? '' : text(pkg.count),
        qtyPerPackage: pkg === null ? '' : text(pkg.qtyPerPackage),
        lotQty: text(itemDefault.lotQty),
        lotQtyEdited: pkg === null,
      },
    };
  }

  if (storage !== null) {
    return {
      source: 'itemStorage',
      defaultWithoutPackage: false,
      draft: {
        ...EMPTY_DRAFT,
        packageOn: true,
        packageUomId: storage.uomId,
        qtyPerPackage: storage.qtyPerPackage === null ? '' : text(storage.qtyPerPackage),
      },
    };
  }

  return { source: 'none', defaultWithoutPackage: false, draft: EMPTY_DRAFT };
};

export interface BatchErrors {
  packageCount?: 'invalid';
  qtyPerPackage?: 'invalid';
  packageUom?: 'required';
  lotQty?: 'required' | 'integer';
  mismatch?: true;
  lotCount?: 'range';
}

export interface BatchCheck {
  lotQty: number | null;
  package: MaterialPackageInput | null;
  product: number | null;
  lotCount: number | null;
  supplierLotNo: string | null;
  errors: BatchErrors;
  ok: boolean;
}

export const MAX_LOT_COUNT = 200;

export const checkBatch = (draft: BatchDraft, integerOnly: boolean): BatchCheck => {
  const errors: BatchErrors = {};
  let pkg: MaterialPackageInput | null = null;
  let product: number | null = null;

  if (draft.packageOn) {
    const count = parseQtyInput(draft.packageCount);
    const per = parseQtyInput(draft.qtyPerPackage);

    if (draft.packageUomId === null) errors.packageUom = 'required';
    if (count === null || !Number.isInteger(count) || count < 1) errors.packageCount = 'invalid';
    if (per === null || !(per > 0)) errors.qtyPerPackage = 'invalid';

    if (
      count !== null &&
      per !== null &&
      errors.packageCount === undefined &&
      errors.qtyPerPackage === undefined
    ) {
      product = packageProduct(count, per);
      if (draft.packageUomId !== null) {
        pkg = { uomId: draft.packageUomId, count, qtyPerPackage: per };
      }
    }
  }

  const typed = parseQtyInput(draft.lotQty);
  const lotQty = draft.packageOn && !draft.lotQtyEdited && product !== null ? product : typed;

  if (lotQty === null || !(lotQty > 0)) errors.lotQty = 'required';
  else if (integerOnly && !Number.isInteger(lotQty)) errors.lotQty = 'integer';
  else if (pkg !== null && !matchesPackage(lotQty, { uomCode: '', ...pkg })) errors.mismatch = true;

  const lotCount = parseQtyInput(draft.lotCount);

  if (
    lotCount === null ||
    !Number.isInteger(lotCount) ||
    lotCount < 1 ||
    lotCount > MAX_LOT_COUNT
  ) {
    errors.lotCount = 'range';
  }

  const supplierLotNo = draft.supplierLotNo.trim();

  return {
    lotQty,
    package: pkg,
    product,
    lotCount,
    supplierLotNo: supplierLotNo === '' ? null : supplierLotNo,
    errors,
    ok: Object.keys(errors).length === 0,
  };
};

export const editByPackageCount = (
  previous: BatchDraft,
  patch: Partial<BatchDraft>,
): BatchDraft => {
  const next = { ...previous, ...patch };
  const packageOn = next.packageCount.trim() !== '';
  const wasCounted = previous.packageCount.trim() !== '';

  if (wasCounted && !packageOn && !previous.lotQtyEdited) {
    const product = checkBatch({ ...previous, packageOn: true }, false).product;

    return {
      ...next,
      packageOn,
      lotQtyEdited: true,
      lotQty: product === null ? next.lotQty : String(product),
    };
  }

  return { ...next, packageOn };
};

export const toBatchBody = (
  check: BatchCheck,
  target: { plantId: number; supplierId: number; itemId: number },
  now: Date = new Date(),
): MaterialLotBatchCreate | null => {
  if (!check.ok || check.lotQty === null || check.lotCount === null) return null;

  return {
    plantId: target.plantId,
    supplierId: target.supplierId,
    itemId: target.itemId,
    lotQty: check.lotQty,
    package: check.package,
    supplierLotNo: check.supplierLotNo,
    lotCount: check.lotCount,
    businessDate: plantToday(now),
    occurredAt: now.toISOString(),
  };
};

export const lotNoPattern = (
  itemCode: string,
  lotQty: number,
  supplierCode: string,
  today: string,
): string =>
  `${itemCode}|${String(lotQty)}|${today.slice(2, 4)}${today.slice(5, 7)}${today.slice(8, 10)}|${supplierCode}|NNNN`;

const batchKeys = {
  basis: (itemId: number) => ['material-lot-batch', 'item-lot-basis', itemId] as const,
};

interface ItemLotBasis {
  storage: ItemStorageUnit | null;
  lotDefault: ItemLotDefault | null;
  storageIsBase: boolean;
}

const useItemLotBasis = <T>(itemId: number | null, select: (basis: ItemLotBasis | null) => T) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey:
      itemId === null ? ['material-lot-batch', 'item-lot-basis', 'none'] : batchKeys.basis(itemId),
    enabled: itemId !== null,
    select,
    queryFn: async ({ signal }): Promise<ItemLotBasis | null> => {
      if (itemId === null) return null;
      const data = await runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId } }, signal }),
      );
      const storageUomId = data.item.defaultLotStorageUomId ?? null;
      const baseUomId = data.item.baseUomId;

      if (storageUomId === null || storageUomId === baseUomId) {
        return {
          storage: null,
          lotDefault: itemLotDefaultOf(data.item, null),
          storageIsBase: storageUomId !== null,
        };
      }

      let qtyPerPackage: number | null = null;

      try {
        const conversions = await runRequest(() =>
          client.GET('/mdm/items/{itemId}/uom-conversions', {
            params: { path: { itemId } },
            signal,
          }),
        );
        const today = plantToday();
        const live = conversions.items.filter(
          (row) =>
            row.effectiveFrom <= today &&
            (row.effectiveTo === null || row.effectiveTo === undefined || row.effectiveTo >= today),
        );
        const forward = live.find(
          (row) => row.fromUomId === storageUomId && row.toUomId === baseUomId,
        );
        const backward = live.find(
          (row) => row.fromUomId === baseUomId && row.toUomId === storageUomId,
        );

        qtyPerPackage =
          forward !== undefined
            ? forward.conversionRate
            : backward !== undefined && backward.conversionRate > 0
              ? Math.round((1 / backward.conversionRate) * 1e6) / 1e6
              : null;
      } catch {}

      return {
        storage: { uomId: storageUomId, qtyPerPackage },
        lotDefault: itemLotDefaultOf(data.item, qtyPerPackage),
        storageIsBase: false,
      };
    },
  });
};

const selectStorage = (basis: ItemLotBasis | null): ItemStorageUnit | null =>
  basis?.storage ?? null;
const selectLotDefault = (basis: ItemLotBasis | null): ItemLotDefault | null =>
  basis?.lotDefault ?? null;

export const useItemStorageUnit = (itemId: number | null) => useItemLotBasis(itemId, selectStorage);

const selectStorageIsBase = (basis: ItemLotBasis | null): boolean => basis?.storageIsBase ?? false;

export const useItemStorageIsBase = (itemId: number | null) =>
  useItemLotBasis(itemId, selectStorageIsBase);

export const useItemLotDefault = (itemId: number | null) =>
  useItemLotBasis(itemId, selectLotDefault);

export interface UomOption {
  uomId: number;
  uomCode: string;
  uomName: string;
  decimalScale: number;
}

export const useUomOptions = () => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['material-lot-batch', 'uoms'],
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }): Promise<UomOption[]> => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() => client.GET('/mdm/uoms', { params: { query: { page, size } }, signal })),
      );

      return data.items.map((row) => ({
        uomId: row.uomId,
        uomCode: row.uomCode,
        uomName: row.uomName,
        decimalScale: row.decimalScale,
      }));
    },
  });
};

export const isIntegerUom = (uoms: readonly UomOption[] | undefined, uomCode: string): boolean => {
  const found = uoms?.find((row) => row.uomCode === uomCode);

  return found === undefined ? uomCode === 'EA' : found.decimalScale === 0;
};
