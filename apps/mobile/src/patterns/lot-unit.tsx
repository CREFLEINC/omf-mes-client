import './lot-unit.css';

import {
  isInboundMaterialNo,
  isMaterialItemType,
  materialUnitOf,
  type MaterialUnit,
} from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';

import { useItemLabels } from './masters';

export interface UnitLot {
  lotNo: string;
  itemId: number;
}

export type LotUnitOf = (lot: UnitLot) => MaterialUnit | null;

export const useLotUnits = (lots: readonly UnitLot[]): LotUnitOf => {
  const items = useItemLabels(
    lots
      .filter((lot) => lot.itemId > 0 && !isInboundMaterialNo(lot.lotNo))
      .map((lot) => lot.itemId),
  );

  return ({ lotNo, itemId }) =>
    materialUnitOf(lotNo, isMaterialItemType(items.get(itemId)?.itemTypeCode));
};

export const withLotUnit = (text: string, unit: MaterialUnit | null): string =>
  unit === null ? text : `${text} ${messages.materialUnit[unit]}`;

export const LotUnit = ({ unit, after = false }: { unit: MaterialUnit | null; after?: boolean }) =>
  unit === null ? null : (
    <span className={after ? 'lot-unit lot-unit--after' : 'lot-unit'}>
      {messages.materialUnit[unit]}
    </span>
  );
