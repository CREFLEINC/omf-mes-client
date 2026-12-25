import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { isCountUom, parseQtyInput } from '../../patterns/package-qty';
import type { ProductLotSplit, SplitLookupLocation } from './queries';

const words = () => messages.productLotSplit;

export const SPLIT_BLOCK_CODES = [
  'SEMI_FINISHED_LOT',
  'NOT_PRODUCTION_LOT',
  'SPLIT_SERIAL_LOT',
  'INVALID_STATE',
  'LOT_SPLIT_UNCONFIRMED',
  'LOT_ALREADY_RESERVED',
  'PUTAWAY_PENDING',
  'NOT_PRODUCT_WAREHOUSE',
  'MIXED_STOCK_STATUS',
] as const;

export type SplitBlockCode = (typeof SPLIT_BLOCK_CODES)[number];

export const isSplitBlockCode = (code: string | undefined): code is SplitBlockCode =>
  code !== undefined && (SPLIT_BLOCK_CODES as readonly string[]).includes(code);

export interface BlockView {
  title: string;
  body: string;
}

export const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

export const blockViewOf = (code: string | undefined, detail: string | null = null): BlockView => {
  const t = words();

  switch (code) {
    case 'INVALID_STATE': {
      const state = detail === null ? '' : (t.blocked.states[detail] ?? detail);
      return {
        title:
          state === ''
            ? t.blocked.INVALID_STATE.titleNoState
            : t.blocked.INVALID_STATE.title(state),
        body: t.blocked.INVALID_STATE.body,
      };
    }
    case 'LOT_SPLIT_UNCONFIRMED':
      return {
        title: t.blocked.LOT_SPLIT_UNCONFIRMED.title,
        body:
          detail === null
            ? t.blocked.LOT_SPLIT_UNCONFIRMED.bodyNoTime
            : t.blocked.LOT_SPLIT_UNCONFIRMED.body(shortAt(detail)),
      };
    case 'LOT_ALREADY_RESERVED':
      return {
        title: t.blocked.LOT_ALREADY_RESERVED.title,
        body:
          detail === null
            ? t.blocked.LOT_ALREADY_RESERVED.bodyNoRequest
            : t.blocked.LOT_ALREADY_RESERVED.body(detail),
      };
    case 'SEMI_FINISHED_LOT':
    case 'NOT_PRODUCTION_LOT':
    case 'SPLIT_SERIAL_LOT':
    case 'PUTAWAY_PENDING':
    case 'NOT_PRODUCT_WAREHOUSE':
    case 'MIXED_STOCK_STATUS':
      return t.blocked[code];
    default:
      return t.blocked.unknown;
  }
};

export const conflictCodeOf = (error: ApiError): string | undefined =>
  error.kind === 'conflict' || error.kind === 'http' ? error.code : undefined;

export const conflictDetailOf = (error: ApiError): string | null =>
  (error.kind === 'conflict' || error.kind === 'http') && error.detail !== undefined
    ? error.detail
    : null;

export const isRangeRejection = (error: ApiError): boolean =>
  error.kind === 'validation' && error.errors.some((item) => item.code === 'RANGE');

export type QtyProblem = 'range' | 'integer';

export const qtyProblemOf = (
  text: string,
  location: SplitLookupLocation | null,
  uomCode: string | null,
): QtyProblem | null => {
  const qty = parseQtyInput(text);
  if (qty === null || location === null) return null;
  if (isCountUom(uomCode) && !Number.isInteger(qty)) return 'integer';
  if (!(qty > 0) || !(qty < location.onHandQty)) return 'range';

  return null;
};

export const selectableLocations = (
  locations: readonly SplitLookupLocation[],
): SplitLookupLocation[] => locations.filter((location) => location.selectable);

export const initialLocationId = (locations: readonly SplitLookupLocation[]): number | null => {
  const selectable = selectableLocations(locations);

  return selectable.length === 1 ? (selectable[0]?.locationId ?? null) : null;
};

export const locationNameOf = (
  location: Pick<SplitLookupLocation, 'locationId' | 'locationCode' | 'systemRoleCode'>,
  nameOf: (locationId: number, locationCode: string) => string,
): string =>
  location.systemRoleCode === 'PUTAWAY_STAGING' || location.systemRoleCode === 'WAREHOUSE_WHOLE'
    ? messages.warehouseLocation.values.systemRoles[location.systemRoleCode]
    : nameOf(location.locationId, location.locationCode);

export const subtractQty = (total: number, part: number): number =>
  Math.round((total - part) * 1_000_000) / 1_000_000;

export const failedLabelOf = ({ parent, child }: ProductLotSplit['lastPrint']): string | null => {
  const t = words();

  if (parent === 'FAILED' && child === 'FAILED') return t.queue.failedLabel(t.result.whichBoth);
  if (parent === 'FAILED') return t.queue.failedLabel(t.result.whichParent);

  return child === 'FAILED' ? t.queue.failedLabel(t.result.whichChild) : null;
};
