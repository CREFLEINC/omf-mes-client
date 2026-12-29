import './lot-unit.css';

import {
  isInboundMaterialNo,
  isMaterialItemType,
  materialUnitOf,
  type MaterialUnit,
} from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

export interface UnitLot {
  lotNo: string;
  itemId: number;
}

export type LotUnitOf = (lot: UnitLot) => MaterialUnit | null;

export const useLotUnits = (lots: readonly UnitLot[]): LotUnitOf => {
  const { client } = useApiClient();
  const itemIds = [
    ...new Set(lots.filter((lot) => !isInboundMaterialNo(lot.lotNo)).map((lot) => lot.itemId)),
  ];
  const materials = useQueries({
    queries: itemIds.map((itemId) => ({
      queryKey: ['lot-unit', 'item-type', itemId] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        runRequest(() =>
          client.GET('/mdm/items/{itemId}', { params: { path: { itemId } }, signal }),
        ).then((response) => response.item.itemTypeCode),
    })),
    combine: (results) =>
      new Set(itemIds.filter((_, index) => isMaterialItemType(results[index]?.data))),
  });

  return ({ lotNo, itemId }) => materialUnitOf(lotNo, materials.has(itemId));
};

export const issuedLotUnitOf = (lot: { lotNo: string; lotTypeCode?: string }) =>
  materialUnitOf(lot.lotNo, lot.lotTypeCode === 'MATERIAL');

export const withLotUnit = (text: string, unit: MaterialUnit | null): string =>
  unit === null ? text : `${text} ${messages.materialUnit[unit]}`;

export const LotUnit = ({ unit }: { unit: MaterialUnit | null }) =>
  unit === null ? null : <span className="lot-unit">{messages.materialUnit[unit]}</span>;
