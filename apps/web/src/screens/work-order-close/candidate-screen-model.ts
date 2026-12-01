import { messages } from '@omf-mes/i18n';

import type { WorkOrderCloseCandidateRow } from './candidate-list-pane';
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
  | { type: 'SELECT'; workOrderId: number }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'CLEAR_MISSING_SELECTION'; snapshot: WorkOrderCloseCandidateSnapshot };

const initialFilters = (statusCode = ''): WorkOrderCloseFilterValues => ({
  productionOrderId: '',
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

export const toWorkOrderCloseCandidateFilters = (
  state: WorkOrderCloseCandidateScreenState,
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
    completionJudgmentCode: canFilterByJudgment(state.appliedFilters.statusCode)
      ? optionalFilter(state.appliedFilters.judgmentCode)
      : null,
    productionOrderId: canLoadCandidates ? productionOrderId : null,
    plannedStartFrom: optionalFilter(state.appliedFilters.plannedStartFrom),
    plannedStartTo: optionalFilter(state.appliedFilters.plannedStartTo),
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
      judgmentLabel:
        candidate.progress === null
          ? listText.values.unknown
          : messages.workOrderClose.detailSummary.judgments[
              candidate.progress.completionJudgmentCode
            ],
    };
  });
