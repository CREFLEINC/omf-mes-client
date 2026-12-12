import type {
  MaterialLotLifecycleCode,
  MaterialLotPair,
  MaterialLotTabRow,
} from '@omf-mes/api-client';

import { toPlantDateTimeParts } from '../../patterns/plant-time';

export type Pair = MaterialLotPair;
export type Lot = MaterialLotTabRow;
export type Lifecycle = MaterialLotLifecycleCode;

export interface Group {
  supplierId: number;
  supplierCode: string;
  supplierName: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
}

export const groupOf = (pair: Pair): Group => ({
  supplierId: pair.supplier.supplierId,
  supplierCode: pair.supplier.code,
  supplierName: pair.supplier.name,
  itemId: pair.item.itemId,
  itemCode: pair.item.code,
  itemName: pair.item.name,
  uomCode: pair.item.baseUomCode,
});

export const groupKey = (group: Pick<Group, 'supplierId' | 'itemId'>): string =>
  `${String(group.supplierId)}-${String(group.itemId)}`;

export const pairKey = (pair: Pair): string =>
  groupKey({ supplierId: pair.supplier.supplierId, itemId: pair.item.itemId });

export const parseGroupKey = (
  value: string | null,
): { supplierId: number; itemId: number } | null => {
  if (value === null) return null;
  const matched = /^(\d+)-(\d+)$/.exec(value);
  if (matched === null) return null;
  return { supplierId: Number(matched[1]), itemId: Number(matched[2]) };
};

export const formatAt = (value: string | null | undefined): string | null => {
  const parts = toPlantDateTimeParts(value);
  if (parts === null) return null;
  return `${parts.date.slice(5)} ${parts.time.slice(0, 5)}`;
};
