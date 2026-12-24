import { messages } from '@omf-mes/i18n';
import { formatQty } from './process-model';

const SCALE = 1_000_000;

export type LotSize = number | null | undefined;

const lotUnits = (lotSize: LotSize): number =>
  lotSize === null || lotSize === undefined || !Number.isFinite(lotSize) || lotSize <= 0
    ? 0
    : Math.round(lotSize * SCALE);

export const lotStep = (lotSize: LotSize, decimalScale = 6): number => {
  const lot = lotUnits(lotSize);
  return lot % 10 ** (6 - decimalScale) === 0 ? lot : 0;
};

export const floorToLot = (units: number, lot: number): number =>
  lot <= 0 || units < lot ? units : units - (units % lot);

export const splitByLot = (units: number, count: number, lot: number): number[] => {
  const lots = Math.floor(units / lot);
  const base = Math.floor(lots / count);
  const extra = lots % count;
  const restAt = Math.min(lots, count - 1);
  return Array.from(
    { length: count },
    (_, index) =>
      (base + (index < extra ? 1 : 0)) * lot + (index === restAt ? units - lots * lot : 0),
  );
};

export const fillableQty = (
  remaining: number,
  max: number,
  lotSize: LotSize,
  decimalScale?: number,
): number =>
  remaining <= max
    ? remaining
    : floorToLot(Math.round(max * SCALE), lotStep(lotSize, decimalScale)) / SCALE;

export const nearLotMultiples = (quantity: number, lotSize: LotSize, limit: number): number[] => {
  const lot = lotUnits(lotSize);
  const units = Math.round(quantity * SCALE);
  if (lot === 0 || !Number.isFinite(units) || units <= 0 || units % lot === 0) return [];
  const lower = units - (units % lot);
  return [lower, lower + lot]
    .filter((value) => value > 0 && value <= Math.round(limit * SCALE))
    .map((value) => value / SCALE);
};

export const lotNotice = (quantity: number, lotSize: LotSize, limit: number): string | null => {
  const choices = nearLotMultiples(quantity, lotSize, limit);
  return choices.length === 0
    ? null
    : messages.erpWoPlanning.lot.notMultiple(formatQty(lotSize!), choices.map(formatQty));
};
