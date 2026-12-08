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

/** 005 FR-035 — 입하 LOT 조건 둘(`inboundLotId` · `inboundLotNo`)이 들어 있다. */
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

/** 최종 변경일 기간 — 둘 다 비면 기간 없음(null), 한쪽만 채웠거나 날짜가 틀렸으면 그 까닭. */
export const validateChangedPeriod = (
  filters: Pick<LotFilters, 'changedFrom' | 'changedTo'>,
): ReturnType<typeof validateTransitionPeriod> => {
  const period = { from: filters.changedFrom ?? '', to: filters.changedTo ?? '' };
  return period.from === '' && period.to === '' ? null : validateTransitionPeriod(period);
};

/** 목록과 요약이 같은 모집단을 보도록 공통 필터를 한 자리에서 만든다. 유형이 비면 아직 조회 전이다. */
export const toLotStatusSummaryQuery = (
  filters: LotFilters,
  /** 기간 경계의 시간대 — 브라우저 시간대(분). */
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
  /* 005 FR-035 — 목록 · 요약이 같은 WHERE 로 입하 LOT 을 거른다. */
  const inboundLot = toInboundLotRef(filters.inboundLot ?? '');
  const inboundLotNo = (filters.inboundLotNo ?? '').trim();
  if (inboundLot !== null) query.inboundLotId = inboundLot.inboundLotId;
  if (inboundLotNo !== '') query.inboundLotNo = inboundLotNo;
  /*
   * 피처 018 FR-017 — 「남은 수량 있는 것만」은 LOT 유형 반제품일 때만 싣는다(켬 true · 끔 false). 다른 유형에 실으면 서버가
   * 400 이고, 결과 집합도 배포 전과 같아야 한다(SC-006).
   */
  if (filters.lotType === WIP_LOT_TYPE) query.wipRemainingOnly = isWipRemainingOnly(filters);
  /*
   * 최종 변경일 기간 — 둘 다 채우고 날짜가 맞을 때만 싣는다. 종료일은 다음 날 0시(반열림 · 공유계약 L-3-1)다. 틀린 기간은
   * 조회 줄이 [조회]를 막으므로 여기까지 오지 않지만, 주소로 들어온 틀린 값은 싣지 않는다.
   */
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

/**
 * LOT 한 건의 이력은 LOT 이 생긴 뒤 전부다. 두 이력 API 가 기간을 필수로 받아(L-3) 시작은
 * 운영 이전으로, 끝은 부르는 순간의 다음 날로 둔다.
 */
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
