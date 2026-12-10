import { messages } from '@omf-mes/i18n';

import { formatPlantDateTime } from '../../patterns/plant-time';
import type { WorkOrderCloseCandidateRow } from './candidate-list-pane';
import { CLOSABLE_WORK_ORDER_STATUSES } from './close-readiness';
import {
  describeWorkOrderCloseItemReference,
  resolveWorkOrderCloseUomReference,
  toWorkOrderCloseQuantityLabel,
  type WorkOrderCloseItemReference,
  type WorkOrderCloseUomReferenceSource,
} from './candidate-references';
import type { WorkOrderCloseFilterValues } from './filter-bar';
import { toStatusQuery } from './final-close-model';
import {
  canFilterByJudgment,
  DEFAULT_STATUS_FILTER,
  type WorkOrderCloseFilterInitialization,
} from './filter-initialization';
import {
  WORK_ORDER_CLOSE_PAGE_SIZE,
  type WorkOrderCloseCandidateFact,
  type WorkOrderCloseFilters,
} from './queries';

export interface WorkOrderCloseCandidateScreenState {
  initializationKind: WorkOrderCloseFilterInitialization['kind'];
  appliedFilters: WorkOrderCloseFilterValues;
  page: number;
  /** 한 쪽 건수 — 품질 화면과 같은 10 · 20 · 50(#360). 기본은 서버 기본(50)이라 보내지 않는다. */
  pageSize?: number;
  /** 계획 시작 정렬 — 처음은 오래된순(사용자 결정 2026-12-10). 목록 머리를 누르면 뒤집는다. */
  plannedStartSort?: 'asc' | 'desc';
  selectedWorkOrderId: number | null;
}

export type WorkOrderCloseCandidateSnapshot =
  | { kind: 'PENDING' }
  | { kind: 'FAILED' }
  | { kind: 'ABSENT' }
  | { kind: 'SETTLED'; candidateIds: readonly number[] };

export type WorkOrderCloseCandidateScreenAction =
  | {
      type: 'SYNCHRONIZE_INITIALIZATION';
      initialization: WorkOrderCloseFilterInitialization;
    }
  | { type: 'SEARCH'; filters: WorkOrderCloseFilterValues }
  | { type: 'RESET' }
  | { type: 'CHANGE_PAGE'; page: number }
  | { type: 'CHANGE_PAGE_SIZE'; pageSize: number }
  | { type: 'TOGGLE_PLANNED_START_SORT' }
  | { type: 'SELECT'; workOrderId: number }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'CLEAR_MISSING_SELECTION'; snapshot: WorkOrderCloseCandidateSnapshot };

const initialFilters = (statusCode = ''): WorkOrderCloseFilterValues => ({
  productionOrderId: '',
  itemQ: '',
  plannedStartFrom: '',
  plannedStartTo: '',
  statusCode,
  judgmentCode: '',
});

const stateForInitialization = (
  initialization: WorkOrderCloseFilterInitialization,
  pageSize = WORK_ORDER_CLOSE_PAGE_SIZE,
): WorkOrderCloseCandidateScreenState => ({
  initializationKind: initialization.kind,
  appliedFilters: { ...initialization.initialFilters },
  page: 1,
  pageSize,
  selectedWorkOrderId: null,
});

export const createWorkOrderCloseCandidateScreenState = (
  initialization: WorkOrderCloseFilterInitialization,
): WorkOrderCloseCandidateScreenState => stateForInitialization(initialization);

export const reduceWorkOrderCloseCandidateScreen = (
  state: WorkOrderCloseCandidateScreenState,
  action: WorkOrderCloseCandidateScreenAction,
): WorkOrderCloseCandidateScreenState => {
  switch (action.type) {
    case 'SYNCHRONIZE_INITIALIZATION':
      if (action.initialization.kind === 'READY' && state.initializationKind === 'READY') {
        return state;
      }
      return stateForInitialization(action.initialization, state.pageSize);
    case 'SEARCH':
      if (state.initializationKind !== 'READY') return state;
      return {
        ...state,
        appliedFilters: { ...action.filters },
        page: 1,
        selectedWorkOrderId: null,
      };
    case 'RESET':
      return {
        ...state,
        appliedFilters: initialFilters(
          state.initializationKind === 'READY' ? DEFAULT_STATUS_FILTER : '',
        ),
        page: 1,
        selectedWorkOrderId: null,
      };
    case 'CHANGE_PAGE':
      if (state.initializationKind !== 'READY') return state;
      return { ...state, page: action.page, selectedWorkOrderId: null };
    case 'CHANGE_PAGE_SIZE':
      if (state.initializationKind !== 'READY') return state;
      return { ...state, pageSize: action.pageSize, page: 1, selectedWorkOrderId: null };
    case 'TOGGLE_PLANNED_START_SORT':
      if (state.initializationKind !== 'READY') return state;
      /* 고른 줄은 둔다 — 새 쪽에 없으면 CLEAR_MISSING_SELECTION 이 지운다. */
      return {
        ...state,
        plannedStartSort: (state.plannedStartSort ?? 'asc') === 'asc' ? 'desc' : 'asc',
        page: 1,
      };
    case 'SELECT':
      if (state.initializationKind !== 'READY') return state;
      return { ...state, selectedWorkOrderId: action.workOrderId };
    case 'CLEAR_SELECTION':
      return state.selectedWorkOrderId === null ? state : { ...state, selectedWorkOrderId: null };
    case 'CLEAR_MISSING_SELECTION':
      if (
        action.snapshot.kind !== 'SETTLED' ||
        state.selectedWorkOrderId === null ||
        action.snapshot.candidateIds.includes(state.selectedWorkOrderId)
      ) {
        return state;
      }
      return { ...state, selectedWorkOrderId: null };
  }
};

const optionalFilter = (value: string): string | null => (value === '' ? null : value);

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

/** 고정 오프셋(분)을 `+07:00` 꼴로. 대상 지역(한국·베트남)에 서머타임이 없어 하나로 충분하다. */
const zoneOf = (offsetMinutes: number): string => {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 날짜 칸 값(`YYYY-MM-DD`)을 서버 계약의 `date-time` 경계로 바꾼다 — 서버는 날짜만 오면 400 을 낸다.
 *
 * 끝 경계는 **반열림**이다(서버가 `lt` 로 묻는다). 「그날까지」를 **익일 00:00:00** 으로 보낸다 —
 * 진행현황 조회(`work-order-progress/period.ts`)와 같은 규약(L-3-1).
 * 형식이 아니면 그대로 넘겨 서버가 칸 이름으로 사유를 돌려주게 한다.
 */
const toPlannedStartBound = (
  value: string,
  edge: 'from' | 'to',
  offsetMinutes: number,
): string | null => {
  if (value === '') return null;
  const match = DATE_PATTERN.exec(value);
  if (match === null) return value;
  const day = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + (edge === 'to' ? 1 : 0)),
  );
  const date = `${pad(day.getUTCFullYear(), 4)}-${pad(day.getUTCMonth() + 1, 2)}-${pad(day.getUTCDate(), 2)}`;
  return `${date}T00:00:00${zoneOf(offsetMinutes)}`;
};

/**
 * @param offsetMinutes 브라우저 시간대의 UTC 오프셋(분, 동쪽이 양수) — 호출부가 `-new Date().getTimezoneOffset()`
 *   로 준다. 이 함수 안에서 «지금»을 읽지 않아 결과가 실행 환경에 따라 바뀌지 않는다.
 */
export const toWorkOrderCloseCandidateFilters = (
  state: WorkOrderCloseCandidateScreenState,
  offsetMinutes: number,
): WorkOrderCloseFilters => {
  const productionOrderText = state.appliedFilters.productionOrderId.trim();
  const productionOrderId = productionOrderText === '' ? null : Number(productionOrderText);
  const isValidProductionOrder =
    productionOrderId === null ||
    (/^[1-9]\d*$/.test(productionOrderText) &&
      Number.isSafeInteger(productionOrderId) &&
      productionOrderId > 0);
  const isValidPage = Number.isSafeInteger(state.page) && state.page > 0;
  const canLoadCandidates =
    state.initializationKind === 'READY' &&
    state.appliedFilters.statusCode.trim() !== '' &&
    isValidProductionOrder &&
    isValidPage;

  /* 「최종 마감 전」은 합성 보기다 — 상태는 마감, 최종 마감 조건은 false(피처 017). */
  const statusQuery = toStatusQuery(state.appliedFilters.statusCode);

  return {
    statusCode: canLoadCandidates ? statusQuery.statusCode : null,
    ...(statusQuery.finalized === undefined ? {} : { finalized: statusQuery.finalized }),
    ...(statusQuery.consumptionMismatch === undefined
      ? {}
      : { consumptionMismatch: statusQuery.consumptionMismatch }),
    plannedStartSort: state.plannedStartSort ?? 'asc',
    completionJudgmentCode: canFilterByJudgment(state.appliedFilters.statusCode)
      ? optionalFilter(state.appliedFilters.judgmentCode)
      : null,
    productionOrderId: canLoadCandidates ? productionOrderId : null,
    itemQ: optionalFilter(state.appliedFilters.itemQ.trim()),
    plannedStartFrom: toPlannedStartBound(
      state.appliedFilters.plannedStartFrom,
      'from',
      offsetMinutes,
    ),
    plannedStartTo: toPlannedStartBound(state.appliedFilters.plannedStartTo, 'to', offsetMinutes),
    page: isValidPage ? state.page : 1,
    size: state.pageSize,
  };
};

const listText = messages.workOrderClose.candidateList;

const achievementLabel = (rate: number): string => `${String(Math.round(rate * 100))}%`;

export const toWorkOrderCloseCandidateRows = (
  candidates: readonly WorkOrderCloseCandidateFact[],
  itemReferences: readonly WorkOrderCloseItemReference[],
  uomSource: WorkOrderCloseUomReferenceSource,
  statusLabel: (statusCode: string) => string = (statusCode) => statusCode,
): WorkOrderCloseCandidateRow[] =>
  candidates.map((candidate) => {
    const itemReference = itemReferences.find((reference) => reference.itemId === candidate.itemId);
    const itemLabel = describeWorkOrderCloseItemReference(
      itemReference ?? { itemId: candidate.itemId, status: 'unknown', label: null },
    );
    const uom = resolveWorkOrderCloseUomReference(uomSource, candidate.uomId);

    /*
     * 마감된 줄만 최종 마감 칩(피처 017). 서버는 값 없는 키를 생략하므로 `finalizedAt` 이 없으면 최종 마감 전이다
     * (실제 앱 확인 F2).
     */
    const finalized = candidate.finalizedAt !== undefined && candidate.finalizedAt !== null;

    return {
      workOrderId: candidate.workOrderId,
      workOrderNo: candidate.workOrderNo,
      plannedStartLabel: formatPlantDateTime(candidate.plannedStartAt) ?? '',
      itemLabel,
      statusLabel: statusLabel(candidate.statusCode),
      ...(candidate.statusCode !== 'CLOSED'
        ? {}
        : { finalizeChip: finalized ? ('FINALIZED' as const) : ('NOT_FINALIZED' as const) }),
      /* 소모 까닭 칩(피처 020 시안 ①) — 서버가 까닭을 실은 최종 마감 전 줄만. */
      ...(candidate.statusCode !== 'CLOSED' ||
      finalized ||
      candidate.consumptionBlockCode === undefined ||
      candidate.consumptionBlockCode === null
        ? {}
        : { consumptionChip: candidate.consumptionBlockCode }),
      quantityLabel: toWorkOrderCloseQuantityLabel(candidate.orderQty, uom),
      goodQtyLabel:
        candidate.progress === null
          ? listText.values.unknown
          : toWorkOrderCloseQuantityLabel(candidate.progress.goodQty, uom),
      achievementLabel:
        candidate.progress === null
          ? listText.values.unknown
          : achievementLabel(candidate.progress.achievementRate),
      /* 일괄 마감 체크는 마감할 수 있는 줄만 — 마감 · 취소 줄이 섞인 목록에서도 체크되지 않게(사용자 결정 2026-12-10). */
      judgmentCode: CLOSABLE_WORK_ORDER_STATUSES.includes(candidate.statusCode)
        ? (candidate.progress?.completionJudgmentCode ?? null)
        : null,
      judgmentLabel:
        candidate.progress === null
          ? listText.values.unknown
          : messages.workOrderClose.detailSummary.judgments[
              candidate.progress.completionJudgmentCode
            ],
    };
  });
