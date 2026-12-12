import type { paths } from '@omf-mes/api-client';

import {
  ALL_LOT_TYPES,
  isWipRemainingOnly,
  toInboundLotRef,
  WIP_LOT_TYPE,
  type LotFilters,
} from './filters';
import {
  toTransitionPeriodBounds,
  validateTransitionPeriod,
} from '../lot-status-transition/period';

export type LotStatusListQuery = NonNullable<
  NonNullable<paths['/quality/lot-statuses']['get']>['parameters']['query']
>;
export type LotStatusSummaryQuery = NonNullable<
  NonNullable<paths['/quality/lot-status-summary']['get']>['parameters']['query']
>;
export type LotHoldEventQuery = NonNullable<
  paths['/quality/lot-hold-events']['get']
>['parameters']['query'];
export type LotStatusEventQuery = NonNullable<
  paths['/trace/lot-status-events']['get']
>['parameters']['query'];
export type LotHoldListQuery = NonNullable<
  NonNullable<paths['/quality/lot-holds']['get']>['parameters']['query']
>;

const POSITIVE_INTEGER = /^\d+$/;

const toPositiveIdentifier = (raw: string): number | undefined => {
  if (!POSITIVE_INTEGER.test(raw)) return undefined;

  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 1 ? value : undefined;
};

const toPage = (page: number): number | undefined =>
  Number.isSafeInteger(page) && page > 1 ? page : undefined;

export const validateChangedPeriod = (
  filters: Pick<LotFilters, 'changedFrom' | 'changedTo'>,
): ReturnType<typeof validateTransitionPeriod> => {
  const period = { from: filters.changedFrom ?? '', to: filters.changedTo ?? '' };
  return period.from === '' && period.to === '' ? null : validateTransitionPeriod(period);
};

export const toLotStatusSummaryQuery = (
  filters: LotFilters,
  offsetMinutes: number = -new Date().getTimezoneOffset(),
): LotStatusSummaryQuery | null => {
  if (filters.lotType === '') return null;

  const query: LotStatusSummaryQuery = {};
  const itemId = toPositiveIdentifier(filters.item);
  const warehouseId = toPositiveIdentifier(filters.warehouse);
  const locationId = toPositiveIdentifier(filters.location);

  if (filters.lotType !== ALL_LOT_TYPES) query.lotTypeCode = filters.lotType;
  if (filters.q !== '') query.q = filters.q;
  if (itemId !== undefined) query.itemId = itemId;
  if (filters.status !== '') query.lotStatusCode = filters.status;
  if (warehouseId !== undefined) query.warehouseId = warehouseId;
  if (locationId !== undefined) query.locationId = locationId;
  const inboundLot = toInboundLotRef(filters.inboundLot ?? '');
  if (inboundLot !== null) query.inboundLotId = inboundLot.inboundLotId;
  if (filters.lotType === WIP_LOT_TYPE) query.wipRemainingOnly = isWipRemainingOnly(filters);
  const period = { from: filters.changedFrom ?? '', to: filters.changedTo ?? '' };
  if (period.from !== '' && validateTransitionPeriod(period) === null)
    Object.assign(query, toTransitionPeriodBounds(period, offsetMinutes));

  return query;
};

export const toLotStatusListQuery = (
  filters: LotFilters,
  page: number,
  size: number,
  offsetMinutes?: number,
): LotStatusListQuery | null => {
  const commonQuery = toLotStatusSummaryQuery(filters, offsetMinutes);
  if (commonQuery === null) return null;

  const query: LotStatusListQuery = {
    ...commonQuery,
    sort: filters.sort,
    size,
  };
  const validPage = toPage(page);

  if (validPage !== undefined) query.page = validPage;

  return query;
};

export const LOT_HISTORY_FROM = '2000-01-01T00:00:00Z';

export const toLotHistoryBounds = (now: Date): { occurredFrom: string; occurredTo: string } => ({
  occurredFrom: LOT_HISTORY_FROM,
  occurredTo: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
});

export const toLotHoldListQuery = (
  lotId: number | null,
  page = 1,
  size?: number,
): LotHoldListQuery | null => {
  if (lotId === null || !Number.isSafeInteger(lotId) || lotId < 1) return null;
  const query: LotHoldListQuery = { lotId, open: false };
  const validPage = toPage(page);
  if (validPage !== undefined) query.page = validPage;
  if (size !== undefined) query.size = size;
  return query;
};
