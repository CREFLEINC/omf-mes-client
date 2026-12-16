import type { components } from '@omf-mes/api-client';

import { locationOptionLabel } from '../../patterns/location-label';
import { messages } from '@omf-mes/i18n';

const t = messages.stockStatus.adjust;

type InventoryBalance = components['schemas']['InventoryBalance'];
type InventoryAdjustmentCreate = components['schemas']['InventoryAdjustmentCreate'];

export interface AdjustRow {
  key: string;
  warehouseId: number | null;
  warehouseName: string | null;
  locationId: number;
  locationLabel: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  lotId: number | null;
  lotNo: string | null;
  uomId: number;
  onHand: number | null;
  reserved: number;
  picked: number;
  blocked: number;
  isAmbiguous: boolean;
  countLineId: number | null;
}

export const adjustRowKey = (locationId: number, itemId: number, lotId: number | null): string =>
  `${String(locationId)}:${String(itemId)}:${lotId === null ? '-' : String(lotId)}`;

export const toAdjustRows = (balances: readonly InventoryBalance[]): AdjustRow[] => {
  const rows = new Map<string, AdjustRow>();

  for (const balance of balances) {
    if (balance.locationId === null || balance.locationId === undefined) continue;

    const lotId = balance.lotId ?? null;
    const key = adjustRowKey(balance.locationId, balance.itemId, lotId);
    const seen = rows.get(key);

    if (seen !== undefined) {
      rows.set(key, {
        ...seen,
        onHand: (seen.onHand ?? 0) + balance.onHandQty,
        reserved: seen.reserved + balance.reservedQty,
        picked: seen.picked + balance.pickedQty,
        blocked: seen.blocked + balance.blockedQty,
        isAmbiguous: true,
      });
      continue;
    }

    rows.set(key, {
      key,
      warehouseId: balance.warehouseId ?? null,
      warehouseName: balance.warehouseName ?? null,
      locationId: balance.locationId,
      locationLabel:
        balance.locationCode === null || balance.locationCode === undefined
          ? (balance.locationName ?? String(balance.locationId))
          : locationOptionLabel({
              locationCode: balance.locationCode,
              aliasName: balance.locationAliasName,
            }),
      itemId: balance.itemId,
      itemCode: balance.itemCode ?? '',
      itemName: balance.itemName ?? '',
      lotId,
      lotNo: balance.lotNo ?? null,
      uomId: balance.uomId,
      onHand: balance.onHandQty,
      reserved: balance.reservedQty,
      picked: balance.pickedQty,
      blocked: balance.blockedQty,
      isAmbiguous: balance.inventoryBalanceId === null || balance.inventoryBalanceId === undefined,
      countLineId: null,
    });
  }

  return [...rows.values()];
};

export const pinFirst = (rows: readonly AdjustRow[], isPinned: (row: AdjustRow) => boolean) => [
  ...rows.filter(isPinned),
  ...rows.filter((row) => !isPinned(row)),
];

export type QtyInput = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'qty'; value: number };

export const readAdjustQty = (raw: string): QtyInput => {
  const text = raw.trim();

  if (text === '') return { kind: 'empty' };

  const value = Number(text);

  return Number.isFinite(value) ? { kind: 'qty', value } : { kind: 'invalid' };
};

export const stepAdjustQty = (raw: string, delta: 1 | -1): string => {
  const input = readAdjustQty(raw);
  const base = input.kind === 'qty' ? input.value : 0;
  const next = Math.round((base + delta) * 1e6) / 1e6;

  if (next === 0) return '';

  return next > 0 ? `+${String(next)}` : String(next);
};

export const protectedQtyOf = (row: AdjustRow): number =>
  row.reserved + row.picked + (row.countLineId === null ? row.blocked : 0);

export interface RowCheck {
  qty: number | null;
  after: number | null;
  error: string | null;
}

export const checkRow = (
  row: AdjustRow,
  raw: string,
  negativeAllowed: boolean | null,
): RowCheck => {
  const input = readAdjustQty(raw);

  if (input.kind === 'empty') return { qty: null, after: null, error: null };
  if (input.kind === 'invalid') return { qty: null, after: null, error: t.errors.notNumber };
  if (input.value === 0) return { qty: null, after: row.onHand, error: null };

  if (row.onHand === null) return { qty: input.value, after: null, error: null };

  const after = row.onHand + input.value;
  const protectedQty = protectedQtyOf(row);

  if (after >= 0) {
    return {
      qty: input.value,
      after,
      error: after < protectedQty ? t.errors.belowProtected : null,
    };
  }

  if (negativeAllowed === false) {
    return { qty: input.value, after, error: t.errors.negativeNotAllowed };
  }
  if (protectedQty > 0) return { qty: input.value, after, error: t.errors.negativeWithProtected };

  return { qty: input.value, after, error: null };
};

export interface AdjustSummary {
  includedCount: number;
  minus: number;
  plus: number;
  errorCount: number;
}

export const summarize = (checks: readonly RowCheck[]): AdjustSummary =>
  checks.reduce<AdjustSummary>(
    (sum, check) => ({
      includedCount: sum.includedCount + (check.qty === null ? 0 : 1),
      minus: sum.minus + (check.qty !== null && check.qty < 0 ? -check.qty : 0),
      plus: sum.plus + (check.qty !== null && check.qty > 0 ? check.qty : 0),
      errorCount: sum.errorCount + (check.error === null ? 0 : 1),
    }),
    { includedCount: 0, minus: 0, plus: 0, errorCount: 0 },
  );

export interface AdjustBodyInput {
  reasonCode: string;
  sendToErp: boolean;
  inventoryCountId: number | null;
  rows: readonly AdjustRow[];
  checks: readonly RowCheck[];
}

export const toAdjustBody = (input: AdjustBodyInput): InventoryAdjustmentCreate | null => {
  const reasonCode = input.reasonCode.trim();

  if (reasonCode === '') return null;

  const lines = input.rows.flatMap((row, index) => {
    const qty = input.checks[index]?.qty ?? null;

    if (qty === null) return [];

    return [
      {
        locationId: row.locationId,
        itemId: row.itemId,
        uomId: row.uomId,
        adjustmentQty: qty,
        ...(row.lotId === null ? {} : { lotId: row.lotId }),
        ...(row.countLineId === null ? {} : { inventoryCountLineId: row.countLineId }),
      },
    ];
  });

  if (lines.length === 0) return null;

  return {
    reasonCode,
    sendToErp: input.sendToErp,
    ...(input.inventoryCountId === null ? {} : { inventoryCountId: input.inventoryCountId }),
    lines,
  };
};
