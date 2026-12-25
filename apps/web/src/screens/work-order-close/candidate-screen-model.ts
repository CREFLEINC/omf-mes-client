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
import { autoSettleCellOf, canFilterByAutoSettle, toAutoSettleQuery } from './auto-settle-model';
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
  pageSize?: number;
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
  | { type: 'ENTER'; workOrderId: number; filters: WorkOrderCloseFilterValues }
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
  autoSettle: '',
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
    case 'ENTER':
      if (state.initializationKind !== 'READY') return state;
      return {
        ...state,
        appliedFilters: { ...action.filters },
        page: 1,
        selectedWorkOrderId: action.workOrderId,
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

const zoneOf = (offsetMinutes: number): string => {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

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

  const statusQuery = toStatusQuery(state.appliedFilters.statusCode);

  return {
    statusCode: canLoadCandidates ? statusQuery.statusCode : null,
    ...(statusQuery.finalized === undefined ? {} : { finalized: statusQuery.finalized }),
    ...(statusQuery.consumptionMismatch === undefined
      ? {}
      : { consumptionMismatch: statusQuery.consumptionMismatch }),
    ...(canFilterByAutoSettle(state.appliedFilters.statusCode)
      ? toAutoSettleQuery(state.appliedFilters.autoSettle)
      : {}),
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

    const finalized = candidate.finalizedAt !== undefined && candidate.finalizedAt !== null;
    const blockCode = candidate.consumptionBlockCode ?? null;

    return {
      workOrderId: candidate.workOrderId,
      workOrderNo: candidate.workOrderNo,
      plannedStartLabel: formatPlantDateTime(candidate.plannedStartAt) ?? '',
      itemId: candidate.itemId,
      itemLabel,
      statusLabel: statusLabel(candidate.statusCode),
      ...(candidate.statusCode === 'CLOSED' ||
      (candidate.statusCode === 'CANCELLED' &&
        (finalized || blockCode !== null || candidate.autoFinalize !== undefined))
        ? { finalizeChip: finalized ? ('FINALIZED' as const) : ('NOT_FINALIZED' as const) }
        : {}),
      ...(candidate.autoFinalize === undefined
        ? {}
        : { autoSettle: autoSettleCellOf(candidate.autoFinalize) }),
      ...(candidate.autoFinalize === undefined &&
      (candidate.statusCode === 'CLOSED' || candidate.statusCode === 'CANCELLED') &&
      !finalized &&
      blockCode !== null
        ? { consumptionChip: blockCode }
        : {}),
      quantityLabel: toWorkOrderCloseQuantityLabel(candidate.orderQty, uom),
      goodQtyLabel:
        candidate.progress === null
          ? listText.values.unknown
          : toWorkOrderCloseQuantityLabel(candidate.progress.goodQty, uom),
      achievementLabel:
        candidate.progress === null
          ? listText.values.unknown
          : achievementLabel(candidate.progress.achievementRate),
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
