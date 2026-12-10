import { AlertBanner, Breadcrumb, Button, EmptyState } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useReducer, useState, type RefObject } from 'react';

import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { PAGE_SIZES } from '../../patterns/page-nav';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { toWorkOrderPageView } from '../work-order/pagination';
import type { BatchCloseTarget } from './batch-close';
import { WorkOrderBatchCloseDialog } from './batch-close-dialog';
import { WorkOrderBatchSelectionPane } from './batch-selection-pane';
import {
  type WorkOrderCloseCandidateRow,
  WorkOrderCloseCandidateListPane,
} from './candidate-list-pane';
import {
  createWorkOrderCloseCandidateScreenState,
  reduceWorkOrderCloseCandidateScreen,
  toWorkOrderCloseCandidateFilters,
  toWorkOrderCloseCandidateRows,
  type WorkOrderCloseCandidateSnapshot,
} from './candidate-screen-model';
import {
  resolveWorkOrderCloseUomReference,
  useWorkOrderCloseItemNames,
  useWorkOrderCloseUomLookup,
} from './candidate-references';
import {
  WORK_ORDER_CLOSE_CODE_GROUPS,
  toWorkOrderCloseCodeLabel,
  toWorkOrderCloseCodeOptions,
  toWorkOrderCloseProductionOrderOptions,
} from './code-options';
import { WorkOrderCloseFilterBar } from './filter-bar';
import {
  isMixedStatusView,
  splitStatusFilter,
  STATUS_CHECK_CODES,
  toWorkOrderCloseFilterInitialization,
} from './filter-initialization';
import type { WorkOrderCloseConfirmDetail } from './close-confirm-dialog';
import { WorkOrderCloseExecution } from './close-execution';
import {
  EMPTY_WORK_ORDER_CLOSE_INPUT_DRAFT,
  setWorkOrderCloseRemainderDisposition,
  setWorkOrderCloseRemarks,
  setWorkOrderCloseVarianceReasonCode,
  workOrderCloseReadinessInputFrom,
  type WorkOrderCloseInputDraft,
} from './close-input-draft';
import {
  CLOSABLE_WORK_ORDER_STATUSES,
  workOrderCloseBlockers,
  type WorkOrderCloseBlocker,
  type WorkOrderCloseCompletionJudgment,
} from './close-readiness';
import { toWorkOrderCloseRequest } from './close-request';
import {
  countWorkOrderCloseTodos,
  WorkOrderCloseTodoPane,
  type WorkOrderCloseTodoState,
} from './close-todo-pane';
import {
  WorkOrderCloseDetailSummaryPane,
  type WorkOrderCloseDetailSummaryState,
} from './detail-summary-pane';
import {
  toWorkOrderCloseDailyLoadCause,
  WorkOrderCloseDailyResultsPane,
} from './daily-results-pane';
import { WorkOrderCloseResultPane } from './close-result-pane';
import {
  CONSUMPTION_MISMATCH_STATUS_FILTER,
  isClosedStatusView,
  NOT_FINALIZED_STATUS_FILTER,
} from './final-close-model';
import { WorkOrderFinalClosePane } from './final-close-pane';
import { SessionForceEndDialog } from './session-force-end-dialog';
import {
  useCanFinalizeWorkOrder,
  useWorkOrderCloseCandidates,
  useWorkOrderCloseCodeValues,
  useWorkOrderCloseDailyResults,
  useWorkOrderCloseDetail,
  useWorkOrderCloseOpenLots,
  useWorkOrderCloseOpenSession,
  useWorkOrderCloseProductionOrders,
  type WorkOrderCloseDetailFact,
  type WorkOrderCloseOpenLots,
  type WorkOrderCloseOpenSessionView,
} from './queries';
import { useProductionLineLookup } from '../work-order-progress/lookups';
import './detail-sheet.css';

/** P/O 목록을 다 받지 못했으면(받는 중 · 실패 · 일부만) P/O 칸을 잠근다 — 칸 아래 안내문은 두지 않는다. */
const isProductionOrderLookupIncomplete = (
  query: ReturnType<typeof useWorkOrderCloseProductionOrders>,
): boolean => query.isError || query.isPending || query.data?.truncated === true;

interface CandidateQuerySnapshotSource {
  enabled: boolean;
  isFetching: boolean;
  isError: boolean;
  candidateIds: readonly number[] | undefined;
}

export const toWorkOrderCloseCandidateSnapshot = ({
  enabled,
  isFetching,
  isError,
  candidateIds,
}: CandidateQuerySnapshotSource): WorkOrderCloseCandidateSnapshot => {
  if (!enabled) return { kind: 'ABSENT' };
  if (isFetching) return { kind: 'PENDING' };
  if (isError) return { kind: 'FAILED' };
  if (candidateIds === undefined) return { kind: 'ABSENT' };
  return { kind: 'SETTLED', candidateIds };
};

interface DetailQuerySnapshotSource {
  selectedWorkOrderId: number | null;
  isFetching: boolean;
  isError: boolean;
  detail: WorkOrderCloseDetailFact | undefined;
  unitLabel: string | null;
}

export type WorkOrderCloseDetailScreenState =
  | { kind: 'NOT_SELECTED' }
  | { kind: 'CHECKING' }
  | { kind: 'UNAVAILABLE' }
  | { kind: 'RESOLVED'; detail: WorkOrderCloseDetailFact; unitLabel: string | null };

export const toWorkOrderCloseDetailScreenState = ({
  selectedWorkOrderId,
  isFetching,
  isError,
  detail,
  unitLabel,
}: DetailQuerySnapshotSource): WorkOrderCloseDetailScreenState => {
  if (selectedWorkOrderId === null) return { kind: 'NOT_SELECTED' };
  if (isFetching) return { kind: 'CHECKING' };
  if (isError) return { kind: 'UNAVAILABLE' };
  if (detail === undefined) return { kind: 'UNAVAILABLE' };
  return { kind: 'RESOLVED', detail, unitLabel };
};

interface WorkOrderCloseExecutionRequestSource {
  selectedWorkOrderId: number | null;
  detailState: WorkOrderCloseDetailScreenState;
  judgment: WorkOrderCloseCompletionJudgment | null;
  blockers: readonly WorkOrderCloseBlocker[];
  draft: WorkOrderCloseInputDraft;
}
/**
 * 마감 요청 — 상세가 «고른 W/O의 것»으로 서 있고 판정·차단이 풀려야 만든다.
 *
 * ERP 송신 항목 설정은 관문이 아니다 — 전역 설정의 «읽기 표시»이고 마감 본문에 싣지 않는다
 * (`close-request.ts`). 설정 조회가 실패해도 마감 자체는 막지 않는다.
 */
export const toWorkOrderCloseExecutionRequest = (
  source: WorkOrderCloseExecutionRequestSource,
): components['schemas']['WorkOrderClose'] | null => {
  if (
    source.selectedWorkOrderId === null ||
    source.detailState.kind !== 'RESOLVED' ||
    source.detailState.detail.workOrderId !== source.selectedWorkOrderId ||
    source.judgment === null ||
    source.blockers.length > 0
  )
    return null;
  return toWorkOrderCloseRequest({
    completionJudgmentCode: source.judgment,
    remainderDispositionCode: source.draft.remainderDisposition,
    reasonCode: source.draft.varianceReasonCode,
    remarks: source.draft.remarks,
  });
};
export const toWorkOrderCloseSelectedDraft = (
  owned: { workOrderId: number | null; draft: WorkOrderCloseInputDraft },
  selectedWorkOrderId: number | null,
): WorkOrderCloseInputDraft =>
  owned.workOrderId === selectedWorkOrderId ? owned.draft : EMPTY_WORK_ORDER_CLOSE_INPUT_DRAFT;

const confirmText = messages.workOrderClose.confirm;

/** 확인 창이 되풀이할 값 — 판정과 그 판정이 요구한 입력만 싣는다. */
export const toWorkOrderCloseConfirmDetails = (source: {
  detailState: WorkOrderCloseDetailScreenState;
  judgment: WorkOrderCloseCompletionJudgment | null;
  draft: WorkOrderCloseInputDraft;
  reasonOptions: readonly { value: string; label: string }[];
}): WorkOrderCloseConfirmDetail[] => {
  const { detailState, judgment, draft } = source;
  if (detailState.kind !== 'RESOLVED' || judgment === null) return [];

  const summary = messages.workOrderClose.detailSummary;
  const input = messages.workOrderClose.input;
  const details: WorkOrderCloseConfirmDetail[] = [
    { label: confirmText.fields.judgment, value: summary.judgments[judgment], judgment },
  ];
  const variance = detailState.detail.progress?.varianceQty;
  const unit = detailState.unitLabel ?? summary.values.unitNotConfirmed;
  if (variance !== undefined && variance !== 0) {
    details.push({
      label: variance > 0 ? summary.fields.shortfallQty : summary.fields.overageQty,
      value: `${String(Math.abs(variance))} ${unit}`,
    });
  }
  if (judgment === 'UNDER' && draft.remainderDisposition !== null) {
    details.push({
      label: confirmText.fields.remainder,
      value: input.remainder[draft.remainderDisposition],
    });
  }
  const reason = source.reasonOptions.find((option) => option.value === draft.varianceReasonCode);
  if (judgment !== 'NORMAL' && reason !== undefined) {
    details.push({ label: confirmText.fields.reason, value: reason.label });
  }
  if (
    judgment === 'UNDER' &&
    draft.remainderDisposition === 'WRITE_OFF' &&
    draft.remarks.trim() !== ''
  ) {
    details.push({ label: confirmText.fields.remarks, value: draft.remarks.trim() });
  }

  return details;
};

/** 마감과 함께 일어나는 일. 진행 중 LOT 을 모르면 없다고 단정하지 않는다. */
export const toWorkOrderCloseWarnings = (source: {
  detailState: WorkOrderCloseDetailScreenState;
  openLots: WorkOrderCloseOpenLots | 'UNKNOWN' | 'CHECKING' | undefined;
}): string[] => {
  if (source.detailState.kind !== 'RESOLVED') return [];

  const warnings: string[] = [];
  const voided = source.detailState.detail.preIssuedLots?.withoutResultCount ?? 0;
  if (voided > 0) warnings.push(confirmText.voidedSlots(voided));

  const openLots = source.openLots;
  if (openLots === 'UNKNOWN') {
    warnings.push(confirmText.openLotsUnknown);
  } else if (openLots === 'CHECKING') {
    warnings.push(confirmText.openLotsChecking);
  } else if (openLots !== undefined) {
    if (openLots.lotNos.length > 0) {
      warnings.push(confirmText.openLots(openLots.lotNos.length, openLots.lotNos.join(', ')));
    }
    if (openLots.uncheckedCount > 0) {
      warnings.push(confirmText.uncheckedLots(openLots.uncheckedCount));
    }
  }

  return warnings;
};

export const WorkOrderCloseCandidateScreen = () => {
  const status = useWorkOrderCloseCodeValues(WORK_ORDER_CLOSE_CODE_GROUPS.status);
  const productionOrders = useWorkOrderCloseProductionOrders();
  const reasons = useWorkOrderCloseCodeValues(WORK_ORDER_CLOSE_CODE_GROUPS.varianceReason);
  /* 머리 표 생산라인 칸 — W/O 진행현황과 같은 이름표(「코드 · 이름」). */
  const lines = useProductionLineLookup();
  const initialization = useMemo(
    () =>
      toWorkOrderCloseFilterInitialization({
        data: status.data,
        isError: status.isError,
        isPending: status.isPending,
      }),
    [status.data, status.isError, status.isPending],
  );
  const [state, dispatch] = useReducer(
    reduceWorkOrderCloseCandidateScreen,
    initialization,
    createWorkOrderCloseCandidateScreenState,
  );
  const [ownedDraft, setOwnedDraft] = useState(() => ({
    workOrderId: state.selectedWorkOrderId,
    draft: { ...EMPTY_WORK_ORDER_CLOSE_INPUT_DRAFT },
  }));
  const draft = toWorkOrderCloseSelectedDraft(ownedDraft, state.selectedWorkOrderId);
  /* 고른 줄을 다시 눌러 풀 때 적던 잔량 처리·차이 사유·비고가 사라지는가 — 있으면 먼저 묻는다(#360). */
  const deselectConfirm = useDeselectConfirm();
  const hasDraftInput =
    draft.remainderDisposition !== null || draft.varianceReasonCode !== '' || draft.remarks !== '';
  useEffect(() => {
    dispatch({ type: 'SYNCHRONIZE_INITIALIZATION', initialization });
  }, [initialization]);
  useEffect(() => {
    setOwnedDraft({
      workOrderId: state.selectedWorkOrderId,
      draft: { ...EMPTY_WORK_ORDER_CLOSE_INPUT_DRAFT },
    });
  }, [state.selectedWorkOrderId]);

  const filters = toWorkOrderCloseCandidateFilters(state, -new Date().getTimezoneOffset());
  /* 「마감」과 「최종 마감 전」(피처 017) 보기는 마감된 W/O 를 본다 — 상세가 마감 결과 · 최종 마감 · 일자별 실적으로 선다. */
  const closedView = isClosedStatusView(state.appliedFilters.statusCode);
  const notFinalizedView = state.appliedFilters.statusCode === NOT_FINALIZED_STATUS_FILTER;
  /* 「최종 마감 대기 · 소모 불일치」 보기(피처 020 FR-018). */
  const mismatchView = state.appliedFilters.statusCode === CONSUMPTION_MISMATCH_STATUS_FILTER;
  const canFinalize = useCanFinalizeWorkOrder();
  /* 마감된 작업지시 상세의 단추 줄 자리 — 자재 정산 구역이 단추를 여기로 보낸다. */
  const [closedActionSlot, setClosedActionSlot] = useState<HTMLDivElement | null>(null);
  /* 마감과 다른 상태를 함께 체크한 보기(사용자 결정 2026-12-10) — 목록에 마감된 줄과 아닌 줄이 섞인다. */
  const mixedView = isMixedStatusView(state.appliedFilters.statusCode);
  /* 진행 · 중단을 체크했을 때만 일괄 마감 체크 칸을 둔다 — 마감 · 취소만 보면 마감할 줄이 없다. */
  const hasClosableStatus = splitStatusFilter(state.appliedFilters.statusCode).codes.some((code) =>
    CLOSABLE_WORK_ORDER_STATUSES.includes(code),
  );
  const candidate = useWorkOrderCloseCandidates(filters);
  const candidates = candidate.data?.items ?? [];
  /*
   * 상세는 고른 줄의 상태를 따른다(사용자 결정 2026-12-10) — 마감된 줄이면 마감 결과 · 자재 정산, 아니면 마감 전 상세.
   * 마감만 본 보기는 늘 마감 상세다.
   */
  const selectedStatusCode = candidates.find(
    (item) => item.workOrderId === state.selectedWorkOrderId,
  )?.statusCode;
  const closedDetail = closedView || selectedStatusCode === 'CLOSED';
  const closeSelectedWorkOrderId = closedDetail ? null : state.selectedWorkOrderId;
  /*
   * 일괄 마감 체크(사용자 결정 2026-12-10 안 B) — 조회 조건이나 쪽이 바뀌면 비운다(보이지 않는 줄을 마감하지 않게).
   */
  const [checked, setChecked] = useState<ReadonlyMap<number, BatchCloseTarget>>(() => new Map());
  const [batchOpen, setBatchOpen] = useState(false);
  const filtersKey = JSON.stringify(filters);
  useEffect(() => {
    setChecked(new Map());
  }, [filtersKey]);
  const toBatchTarget = (row: WorkOrderCloseCandidateRow): BatchCloseTarget | null =>
    row.judgmentCode === undefined || row.judgmentCode === null
      ? null
      : {
          workOrderId: row.workOrderId,
          workOrderNo: row.workOrderNo,
          judgment: row.judgmentCode,
          judgmentLabel: row.judgmentLabel,
          achievementLabel: row.achievementLabel,
        };
  const setChecks = (rows: readonly WorkOrderCloseCandidateRow[], on: boolean): void =>
    setChecked((current) => {
      const next = new Map(current);
      for (const row of rows) {
        const target = toBatchTarget(row);
        if (on && target !== null) next.set(row.workOrderId, target);
        else next.delete(row.workOrderId);
      }
      return next;
    });
  const checkedTargets = [...checked.values()];
  const itemNames = useWorkOrderCloseItemNames(candidates.map((item) => item.itemId));
  const uoms = useWorkOrderCloseUomLookup();
  const detail = useWorkOrderCloseDetail(state.selectedWorkOrderId);
  const dailyResults = useWorkOrderCloseDailyResults(state.selectedWorkOrderId);
  const openSession = useWorkOrderCloseOpenSession(closeSelectedWorkOrderId);
  const openLots = useWorkOrderCloseOpenLots(closeSelectedWorkOrderId);
  const [forceEndTarget, setForceEndTarget] = useState<WorkOrderCloseOpenSessionView | null>(null);
  const statusLabel = (code: string): string => {
    const value = status.data?.items.find((item) => item.code === code);
    return value === undefined ? code : toWorkOrderCloseCodeLabel(value);
  };
  const listSplit = usePaneSplit('omf-mes:work-order-close:list', 0.4);
  /* 목록 | 상세 공용 분할 — [좌우 | 상하] 배치 단추와 상하일 때 목록 높이 막대(입고 관리와 같은 짜임 · #360). */
  const { splitRef, aboveRef } = useFitToViewport();
  const layout = useSplitOrientation('omf-mes:work-order-close:split-orientation');
  const isStacked = layout.orientation === 'column';
  const snapshot = useMemo(
    () =>
      toWorkOrderCloseCandidateSnapshot({
        enabled: filters.statusCode !== null,
        isFetching: candidate.isFetching,
        isError: candidate.isError,
        candidateIds: candidate.data?.items.map((item) => item.workOrderId),
      }),
    [candidate.data, candidate.isError, candidate.isFetching, filters.statusCode],
  );
  useEffect(() => {
    dispatch({ type: 'CLEAR_MISSING_SELECTION', snapshot });
  }, [snapshot]);

  const page = toWorkOrderPageView(
    candidate.data?.page ?? { page: state.page, size: 20, total: 0 },
    candidates.length,
  );
  const loadError = candidate.isError ? (
    <LoadErrorAlert error={candidate.error} onRetry={() => void candidate.refetch()} />
  ) : initialization.kind === 'UNAVAILABLE' ? (
    <AlertBanner variant="warning">{initialization.statusUnavailableReason}</AlertBanner>
  ) : null;
  const selectedItemId = candidates.find(
    (item) => item.workOrderId === state.selectedWorkOrderId,
  )?.itemId;
  const selectedItemReference = itemNames.items.find((item) => item.itemId === selectedItemId);
  const selectedItemLabel =
    selectedItemReference?.status === 'named' ? selectedItemReference.label : null;
  const detailUom =
    detail.data === undefined ? null : resolveWorkOrderCloseUomReference(uoms, detail.data.uomId);
  const detailState = toWorkOrderCloseDetailScreenState({
    selectedWorkOrderId: closeSelectedWorkOrderId,
    isFetching: detail.isFetching,
    isError: detail.isError,
    detail: detail.data,
    unitLabel: detailUom?.kind === 'named' ? detailUom.label : null,
  });
  const detailPaneState: WorkOrderCloseDetailSummaryState =
    detailState.kind === 'NOT_SELECTED'
      ? {
          kind: 'UNAVAILABLE',
          content: (
            <EmptyState
              size="sm"
              title={messages.workOrderClose.detailSummary.selection.title}
              description={messages.workOrderClose.detailSummary.selection.description}
            />
          ),
        }
      : detailState.kind === 'UNAVAILABLE'
        ? {
            kind: 'UNAVAILABLE',
            content: <LoadErrorAlert error={detail.error} onRetry={() => void detail.refetch()} />,
          }
        : detailState;
  const reasonOptions = useMemo(
    () =>
      (reasons.data?.items ?? [])
        .filter((reason) => reason.isActive && reason.codeName.trim() !== '')
        .slice()
        .sort((left, right) => left.displayOrder - right.displayOrder)
        .map((reason) => ({ value: reason.code, label: toWorkOrderCloseCodeLabel(reason) })),
    [reasons.data],
  );
  let judgment: WorkOrderCloseCompletionJudgment | null = null;
  let hasOpenSession = false;
  let checking = false;
  let unavailable: [message: string, retry: () => unknown] | null = null;
  if (detailState.kind === 'RESOLVED') {
    const progress = detailState.detail.progress;
    const completionJudgment = progress?.completionJudgmentCode;
    if (completionJudgment === undefined) {
      unavailable = [messages.workOrderClose.readState.progressUnavailable, detail.refetch];
    } else if (openSession.isFetching) checking = true;
    else if (openSession.isError || openSession.data === undefined) {
      unavailable = [messages.workOrderClose.readState.openSessionFailed, openSession.refetch];
    } else if (completionJudgment === 'NORMAL') {
      judgment = completionJudgment;
      hasOpenSession = openSession.data.hasOpenSession;
    } else if (reasons.isFetching) checking = true;
    else if (reasons.isError || reasons.data === undefined) {
      unavailable = [messages.workOrderClose.readState.reasonFailed, reasons.refetch];
    } else if (reasons.data.truncated) {
      unavailable = [messages.workOrderClose.readState.reasonTruncated, reasons.refetch];
    } else if (reasonOptions.length === 0) {
      unavailable = [messages.workOrderClose.input.reason.empty, reasons.refetch];
    } else {
      judgment = completionJudgment;
      hasOpenSession = openSession.data.hasOpenSession;
    }
  }
  /* LOT 을 미달로 마감할 때 고른 사유가 W/O 에 실려 있다 — 같은 것을 다시 고르게 하지 않는다. */
  const savedReasonCode =
    detailState.kind === 'RESOLVED' ? detailState.detail.completionVarianceReasonCode : null;
  const isReasonPrefilled =
    judgment !== null &&
    judgment !== 'NORMAL' &&
    draft.varianceReasonCode === '' &&
    savedReasonCode !== null &&
    reasonOptions.some((option) => option.value === savedReasonCode);
  const seededDraft =
    isReasonPrefilled && savedReasonCode !== null
      ? setWorkOrderCloseVarianceReasonCode(draft, savedReasonCode)
      : draft;
  const inputDraft =
    judgment === 'NORMAL' ||
    seededDraft.varianceReasonCode === '' ||
    reasonOptions.some((option) => option.value === seededDraft.varianceReasonCode)
      ? seededDraft
      : setWorkOrderCloseVarianceReasonCode(seededDraft, '');
  const unavailableState = unavailable;
  const readinessInput = workOrderCloseReadinessInputFrom;
  const blockers =
    judgment === null
      ? []
      : workOrderCloseBlockers(
          readinessInput(
            inputDraft,
            judgment,
            hasOpenSession,
            detailState.kind === 'RESOLVED' &&
              CLOSABLE_WORK_ORDER_STATUSES.includes(detailState.detail.statusCode),
          ),
        );
  let readinessState: WorkOrderCloseTodoState | null = null;
  if (checking) readinessState = { kind: 'CHECKING' };
  else if (unavailableState !== null)
    readinessState = {
      kind: 'UNAVAILABLE',
      content: (
        <AlertBanner
          variant="error"
          action={
            <Button onClick={() => void unavailableState[1]()}>{messages.common.retry}</Button>
          }
        >
          {unavailableState[0]}
        </AlertBanner>
      ),
    };
  else if (judgment !== null)
    readinessState = {
      kind: 'RESOLVED',
      blockers,
    };
  /* 그대로 남는 LOT 을 알리기 전에는 마감을 열지 않는다 — 확인 창이 그 사실을 빼고 묻게 된다. */
  const isCheckingOpenLots = closeSelectedWorkOrderId !== null && openLots.isPending;
  const executionCandidate = toWorkOrderCloseExecutionRequest({
    selectedWorkOrderId: state.selectedWorkOrderId,
    detailState,
    judgment,
    blockers,
    draft: inputDraft,
  });
  const executionRequest = isCheckingOpenLots ? null : executionCandidate;
  const confirmDetails = toWorkOrderCloseConfirmDetails({
    detailState,
    judgment,
    draft: inputDraft,
    reasonOptions,
  });
  const openLotsSource = openLots.isError
    ? 'UNKNOWN'
    : openLots.isPending
      ? 'CHECKING'
      : openLots.data;
  /* 확인 팝업은 남는 LOT 번호를 안내 문장에서 떼어 줄마다 보인다 — 나머지 안내는 화면 배너와 같다. */
  const isOpenLotsKnown = detailState.kind === 'RESOLVED' && typeof openLotsSource === 'object';
  const confirmOpenLotNos = isOpenLotsKnown ? openLotsSource.lotNos : [];
  const confirmWarnings = toWorkOrderCloseWarnings({
    detailState,
    openLots: isOpenLotsKnown ? { ...openLotsSource, lotNos: [] } : openLotsSource,
  });
  /* 일자별 실적 — 마감 판단과 무관한 읽기 구획이라 고른 W/O 마다 따로 둔다(펼침 상태도 함께 초기화). */
  const dailyUom =
    dailyResults.data === undefined
      ? null
      : resolveWorkOrderCloseUomReference(uoms, dailyResults.data.uomId);
  const dailyRetry = (): void => void dailyResults.refetch();
  const dailyResultsPane =
    state.selectedWorkOrderId === null ? null : (
      <WorkOrderCloseDailyResultsPane
        /* 마감 실행 부품도 W/O 번호를 키로 쓴다 — 같은 부모 안에서 키가 겹치지 않게 앞말을 붙인다. */
        key={`daily-${String(state.selectedWorkOrderId)}`}
        unitLabel={dailyUom?.kind === 'named' ? dailyUom.label : null}
        hideOrderFacts={!closedDetail}
        state={
          dailyResults.data !== undefined
            ? {
                kind: 'RESOLVED',
                data: dailyResults.data,
                refetchFailed: dailyResults.isError,
                onRetry: dailyRetry,
              }
            : dailyResults.isError
              ? {
                  kind: 'UNAVAILABLE',
                  cause: toWorkOrderCloseDailyLoadCause(dailyResults.error),
                  onRetry: dailyRetry,
                }
              : { kind: 'CHECKING' }
        }
      />
    );
  const updateDraft = (
    update: (current: WorkOrderCloseInputDraft) => WorkOrderCloseInputDraft,
  ): void =>
    setOwnedDraft((current) => ({
      workOrderId: state.selectedWorkOrderId,
      draft: update(toWorkOrderCloseSelectedDraft(current, state.selectedWorkOrderId)),
    }));

  /*
   * 목록 접기(#350) — 제목 줄 「목록 접기」 · 가운데 막대의 접기 단추. 접으면 목록 자리에 「목록 N건」 탭이 선다
   * (공용 분할 `po-board-split` · #360).
   */
  const listCollapse = {
    collapsed: listSplit.collapsed,
    onToggle: listSplit.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    count: candidate.data?.page.total,
    detail: listSplit.detail,
    layout: layout.control,
  };
  return (
    <div className="work-order-close-workspace">
      {/* 탐색 경로 — W/O 진행현황 조회와 같이 맨 위에(사용자 지시 2026-12-05). */}
      <Breadcrumb
        className="page-crumb"
        aria-label={messages.common.shell.breadcrumb}
        items={[
          { label: messages.workOrderClose.breadcrumbRoot },
          { label: messages.workOrderClose.title },
        ]}
      />
      <div ref={aboveRef as RefObject<HTMLDivElement>}>
        <WorkOrderCloseFilterBar
          appliedFilters={state.appliedFilters}
          initialFilters={initialization.initialFilters}
          productionOrderOptions={toWorkOrderCloseProductionOrderOptions(
            productionOrders.data?.items ?? [],
          )}
          /*
           * 마감 상태 체크 박스(사용자 결정 2026-12-10) — 진행 · 중단 · 마감 · 취소. 「자재 정산 전」 · 「정산 대기」 합성
           * 보기(피처 017 · 020)는 「조건 더보기」의 자재 정산 칸으로 옮겼다.
           */
          statusOptions={toWorkOrderCloseCodeOptions(status.data?.items ?? []).filter((option) =>
            STATUS_CHECK_CODES.includes(option.value),
          )}
          productionOrderDisabled={isProductionOrderLookupIncomplete(productionOrders)}
          statusDisabled={initialization.statusUnavailableReason !== null}
          onSearch={(next) => dispatch({ type: 'SEARCH', filters: next })}
          onReset={() => dispatch({ type: 'RESET' })}
        />
      </div>
      <div
        ref={splitRef}
        className={`po-board-split work-order-close-split${isStacked ? ' is-stacked' : ''}`}
        style={{ ...listSplit.style, ...layout.style }}
        data-left-collapsed={listCollapse.collapsed ? 'true' : undefined}
      >
        <WorkOrderCloseCandidateListPane
          head={
            <PaneListHead
              title={
                mismatchView
                  ? messages.workOrderClose.consumptionMismatchCandidateList.pane
                  : notFinalizedView
                    ? messages.workOrderClose.notFinalizedCandidateList.pane
                    : closedView
                      ? messages.workOrderClose.closedCandidateList.pane
                      : mixedView
                        ? messages.workOrderClose.candidateList.mixedPane
                        : messages.workOrderClose.candidateList.pane
              }
              collapse={listCollapse}
            />
          }
          rows={toWorkOrderCloseCandidateRows(candidates, itemNames.items, uoms, statusLabel)}
          selectedWorkOrderId={state.selectedWorkOrderId}
          isLoading={initialization.kind === 'CHECKING' || candidate.isFetching}
          loadError={loadError}
          page={page}
          variant={
            mismatchView
              ? 'consumptionMismatch'
              : notFinalizedView
                ? 'notFinalized'
                : closedView
                  ? 'closed'
                  : 'close'
          }
          onSelect={(workOrderId) => {
            /* 고른 줄을 한 번 더 누르면 고르기를 푼다(사용자 지시 2026-11-24) — 적던 것이 있으면 먼저 묻는다(#360). */
            if (workOrderId === state.selectedWorkOrderId) {
              deselectConfirm.request(hasDraftInput, () => dispatch({ type: 'CLEAR_SELECTION' }));
              return;
            }
            dispatch({ type: 'SELECT', workOrderId });
          }}
          onChangePage={(nextPage) => dispatch({ type: 'CHANGE_PAGE', page: nextPage })}
          pageSizes={PAGE_SIZES}
          onChangePageSize={(pageSize) => dispatch({ type: 'CHANGE_PAGE_SIZE', pageSize })}
          plannedStartSort={{
            direction: filters.plannedStartSort ?? 'asc',
            onToggle: () => dispatch({ type: 'TOGGLE_PLANNED_START_SORT' }),
          }}
          check={
            closedView || !hasClosableStatus
              ? undefined
              : {
                  checkedIds: new Set(checked.keys()),
                  onToggle: (row, on) => setChecks([row], on),
                  onToggleAll: setChecks,
                }
          }
        />
        <PaneSplitter
          label={messages.common.inspectionHub.splitter}
          ratio={listSplit.ratio}
          onChange={listSplit.commit}
          onReset={listSplit.reset}
          collapse={listCollapse}
        />
        {isStacked && (
          <PaneHeightSplitter
            label={messages.common.inspectionHub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}
        {closedDetail ? (
          /*
           * 마감된 작업지시 상세도 마감 전 상세와 같은 한 칸(사용자 지시 2026-12-10 「다른 화면이랑 톤앤매너」) — 마감 결과 격자 표 →
           * 자재 정산 → 일자별 실적을 쌓고, 자재 정산 단추 줄은 칸 바닥에 붙는다.
           */
          <section
            aria-label={messages.workOrderClose.detailSummary.closedPane}
            className="pane po-board-pane work-order-close-sheet"
          >
            {state.selectedWorkOrderId === null ? (
              <EmptyState
                size="sm"
                title={messages.workOrderClose.detailSummary.selection.closedTitle}
                description={messages.workOrderClose.detailSummary.selection.closedDescription}
              />
            ) : (
              <WorkOrderCloseResultPane
                state={
                  detail.isPending
                    ? { kind: 'CHECKING' }
                    : detail.isError || detail.data === undefined
                      ? { kind: 'UNAVAILABLE', onRetry: () => void detail.refetch() }
                      : {
                          kind: 'RESOLVED',
                          detail: detail.data,
                          reasonLabel: (code) => {
                            const reason = reasons.data?.items.find((item) => item.code === code);
                            return reason === undefined ? code : toWorkOrderCloseCodeLabel(reason);
                          },
                        }
                }
              />
            )}
            {/* 「마감 결과」 바로 아래, 「실적 목록」 위(피처 017 · screens/W-02-05 노트). */}
            {detail.data === undefined ||
            detail.data.workOrderId !== state.selectedWorkOrderId ||
            detail.data.statusCode !== 'CLOSED' ? null : (
              <WorkOrderFinalClosePane
                key={`final-${String(detail.data.workOrderId)}`}
                detail={detail.data}
                canFinalize={canFinalize}
                actionSlot={closedActionSlot}
              />
            )}
            {dailyResultsPane}
            <div ref={setClosedActionSlot} className="work-order-close-actions" />
          </section>
        ) : checkedTargets.length > 0 ? (
          /* 체크한 줄이 있으면 상세 자리에 선택 요약(사용자 결정 2026-12-10 안 B). 체크를 풀면 상세로 돌아온다. */
          <WorkOrderBatchSelectionPane
            targets={checkedTargets}
            onClear={() => setChecked(new Map())}
            onClose={() => setBatchOpen(true)}
          />
        ) : (
          /*
           * 마감 상세(사용자 결정 2026-12-08 안 A) — 머리 표 → 마감 전 할 일 → 일자별 실적을 한 칸 안에 쌓고, 단추 줄은 칸 아래에
           * 붙어 늘 보인다. 예전의 ERP 송신 항목(전역 설정 읽기 표시)은 이 W/O 에서 바꿀 수 없는 값이라 뺐다.
           */
          <section
            aria-label={messages.workOrderClose.detailSummary.pane}
            className="pane po-board-pane work-order-close-sheet"
          >
            <WorkOrderCloseDetailSummaryPane
              state={detailPaneState}
              statusLabel={statusLabel}
              lineLabel={(lineId) => lines.labelOf(lineId)}
              itemLabel={selectedItemLabel}
            />
            {readinessState === null ? null : (
              <WorkOrderCloseTodoPane
                state={readinessState}
                completionJudgment={judgment}
                draft={inputDraft}
                reasonOptions={reasonOptions}
                isReasonPrefilled={isReasonPrefilled}
                openSessions={openSession.data?.sessions ?? []}
                onRecheckSessions={() => void openSession.refetch()}
                onForceEnd={setForceEndTarget}
                onRemainderDispositionChange={(value) =>
                  updateDraft((current) => setWorkOrderCloseRemainderDisposition(current, value))
                }
                onVarianceReasonCodeChange={(value) =>
                  updateDraft((current) => setWorkOrderCloseVarianceReasonCode(current, value))
                }
                onRemarksChange={(value) =>
                  updateDraft((current) => setWorkOrderCloseRemarks(current, value))
                }
              />
            )}
            {dailyResultsPane}
            {state.selectedWorkOrderId === null ? null : (
              <WorkOrderCloseExecution
                key={state.selectedWorkOrderId}
                workOrderId={state.selectedWorkOrderId}
                workOrderNo={detailState.kind === 'RESOLVED' ? detailState.detail.workOrderNo : ''}
                request={executionRequest}
                details={confirmDetails}
                remainingCount={judgment === null ? null : countWorkOrderCloseTodos(blockers)}
                isChecking={detailState.kind === 'CHECKING' || checking || isCheckingOpenLots}
                openLotNos={confirmOpenLotNos}
                confirmWarnings={confirmWarnings}
                onClearSelection={() => dispatch({ type: 'CLEAR_SELECTION' })}
                onReloadCandidates={candidate.refetch}
                onReloadDetail={detail.refetch}
                onReloadSessions={openSession.refetch}
              />
            )}
          </section>
        )}
      </div>
      {forceEndTarget === null ? null : (
        <SessionForceEndDialog
          key={forceEndTarget.workSessionId}
          session={forceEndTarget}
          onClose={() => setForceEndTarget(null)}
        />
      )}
      {batchOpen && (
        <WorkOrderBatchCloseDialog
          targets={checkedTargets}
          reasonOptions={reasonOptions}
          onClose={(failedIds) => {
            setBatchOpen(false);
            if (failedIds === null) return;
            /* 마감한 줄은 목록에서 빠지고, 마감하지 못한 줄만 체크된 채 남는다. */
            setChecked(
              (current) =>
                new Map([...current].filter(([workOrderId]) => failedIds.includes(workOrderId))),
            );
          }}
        />
      )}
      {deselectConfirm.dialog}
    </div>
  );
};
