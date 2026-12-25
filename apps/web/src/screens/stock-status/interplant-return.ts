import type { components } from '@omf-mes/api-client';

import { plantToday } from '../../patterns/plant-time';
import { SYSTEM_LOCATION_ROLE } from '../../patterns/system-location';
import { INTERPLANT_RETURN } from '../disposition-decision/disposition-codes';

type Schemas = components['schemas'];
type Balance = Pick<
  Schemas['InventoryBalance'],
  'lotId' | 'itemId' | 'warehouseId' | 'locationId' | 'onHandQty' | 'uomId'
>;
export type ReturnWarehouse = Pick<
  Schemas['Warehouse'],
  | 'warehouseId'
  | 'warehouseCode'
  | 'warehouseName'
  | 'plantId'
  | 'businessUnitId'
  | 'isDefect'
  | 'isActive'
>;
export type ReturnLocation = Pick<
  Schemas['Location'],
  'locationId' | 'isActive' | 'systemRoleCode'
>;

export interface ReturnLotLine {
  lotId: number;
  lotNo: string;
  itemId: number;
  uomId: number;
  qty: number;
  warehouseId: number;
  locationId: number;
}

export type ReturnLots =
  | { kind: 'ready'; warehouseId: number; lines: ReturnLotLine[] }
  | { kind: 'noStock' }
  | { kind: 'scattered' };

export const collectReturnLots = (
  lots: readonly { lotId: number; lotNo?: string }[],
  balances: readonly Balance[],
): ReturnLots => {
  const lines = lots.flatMap((lot) =>
    balances.flatMap((row): ReturnLotLine[] =>
      row.lotId === lot.lotId &&
      row.onHandQty > 0 &&
      row.warehouseId != null &&
      row.locationId != null
        ? [
            {
              lotId: lot.lotId,
              lotNo: lot.lotNo ?? String(lot.lotId),
              itemId: row.itemId,
              uomId: row.uomId,
              qty: row.onHandQty,
              warehouseId: row.warehouseId,
              locationId: row.locationId,
            },
          ]
        : [],
    ),
  );
  const [first] = lines;
  if (first === undefined) return { kind: 'noStock' };
  const isScattered =
    new Set(lines.map((line) => line.lotId)).size < lines.length ||
    lines.some((line) => line.warehouseId !== first.warehouseId);
  return isScattered
    ? { kind: 'scattered' }
    : { kind: 'ready', warehouseId: first.warehouseId, lines };
};

export const returnDestinationsOf = (
  warehouses: readonly ReturnWarehouse[],
  sentFromWarehouseId: number,
): ReturnWarehouse[] => {
  const plantId = warehouses.find((row) => row.warehouseId === sentFromWarehouseId)?.plantId;
  return plantId === undefined
    ? []
    : warehouses.filter((row) => row.plantId === plantId && row.isDefect && row.isActive);
};

export const arrivalLocationOf = (locations: readonly ReturnLocation[]): number | null => {
  const active = locations.filter((location) => location.isActive);
  const found =
    active.find((location) => location.systemRoleCode === SYSTEM_LOCATION_ROLE.warehouseWhole) ??
    active.find((location) => location.systemRoleCode === SYSTEM_LOCATION_ROLE.putawayStaging);
  return found?.locationId ?? null;
};

export const toInterplantReturnBody = (input: {
  decisionId: number;
  from: ReturnWarehouse;
  to: ReturnWarehouse;
  toLocationId: number;
  lines: readonly ReturnLotLine[];
  now: Date;
}): Schemas['StockTransferCreate'] => ({
  transferTypeCode: INTERPLANT_RETURN,
  returnDecisionId: input.decisionId,
  fromBusinessUnitId: input.from.businessUnitId,
  toBusinessUnitId: input.to.businessUnitId,
  fromWarehouseId: input.from.warehouseId,
  toWarehouseId: input.to.warehouseId,
  businessDate: plantToday(input.now),
  occurredAt: input.now.toISOString(),
  lines: input.lines.map((line) => ({
    itemId: line.itemId,
    lotId: line.lotId,
    requestedQty: line.qty,
    uomId: line.uomId,
    fromLocationId: line.locationId,
    toLocationId: input.toLocationId,
  })),
});
