import { AlertBanner, Breadcrumb, Button, EmptyState } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useReducer, useState, type RefObject } from 'react';
import { useSearchParams } from 'react-router';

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
import { readWorkOrderCloseEntry, withoutWorkOrderCloseEntry } from './entry';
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
  type WorkOrderCloseReasonPrefill,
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
  isClosedStatusView,
  isConsumptionMismatchView,
  isSettledStatusView,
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
  const deselectConfirm = useDeselectConfirm();
  const hasDraftInput =
    draft.remainderDisposition !== null || draft.varianceReasonCode !== '' || draft.remarks !== '';
  useEffect(() => {
    dispatch({ type: 'SYNCHRONIZE_INITIALIZATION', initialization });
  }, [initialization]);
  const [searchParams, setSearchParams] = useSearchParams();
  const entry = useMemo(() => readWorkOrderCloseEntry(searchParams), [searchParams]);
  const canEnter = state.initializationKind === 'READY';
  useEffect(() => {
    if (entry === null || !canEnter) return;

    dispatch({ type: 'ENTER', workOrderId: entry.workOrderId, filters: entry.filters });
    setSearchParams((current) => withoutWorkOrderCloseEntry(current), { replace: true });
  }, [canEnter, entry, setSearchParams]);
  useEffect(() => {
    setOwnedDraft({
      workOrderId: state.selectedWorkOrderId,
      draft: { ...EMPTY_WORK_ORDER_CLOSE_INPUT_DRAFT },
    });
  }, [state.selectedWorkOrderId]);

  const filters = toWorkOrderCloseCandidateFilters(state, -new Date().getTimezoneOffset());
  const closedView = isClosedStatusView(state.appliedFilters.statusCode);
  const notFinalizedView = state.appliedFilters.statusCode === NOT_FINALIZED_STATUS_FILTER;
  const mismatchView = isConsumptionMismatchView(state.appliedFilters.statusCode);
  const settledView =
    state.appliedFilters.statusCode !== '' && isSettledStatusView(state.appliedFilters.statusCode);
  const canFinalize = useCanFinalizeWorkOrder();
  const [closedActionSlot, setClosedActionSlot] = useState<HTMLDivElement | null>(null);
  const mixedView = isMixedStatusView(state.appliedFilters.statusCode);
  const hasClosableStatus = splitStatusFilter(state.appliedFilters.statusCode).codes.some((code) =>
    CLOSABLE_WORK_ORDER_STATUSES.includes(code),
  );
  const candidate = useWorkOrderCloseCandidates(filters);
  const candidates = candidate.data?.items ?? [];
  const selectedStatusCode = candidates.find(
    (item) => item.workOrderId === state.selectedWorkOrderId,
  )?.statusCode;
  const cancelledDetail = selectedStatusCode === 'CANCELLED';
  const settledDetail = settledView || selectedStatusCode === 'CLOSED' || cancelledDetail;
  const closeSelectedWorkOrderId = settledDetail ? null : state.selectedWorkOrderId;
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
    return value === undefined
      ? code
      : toWorkOrderCloseCodeLabel(value, WORK_ORDER_CLOSE_CODE_GROUPS.status);
  };
  const listSplit = usePaneSplit('omf-mes:work-order-close:list');
  const { splitRef, aboveRef } = useFitToViewport();
  const layout = useSplitOrientation('omf-mes:work-order-close:split-orientation', 'column');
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
  const isEntering = entry !== null;
  useEffect(() => {
    if (isEntering) return;

    dispatch({ type: 'CLEAR_MISSING_SELECTION', snapshot });
  }, [isEntering, snapshot]);

  const page = toWorkOrderPageView(
    candidate.data?.page ?? { page: state.page, size: 100, total: 0 },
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
  const cancelledSummaryState: WorkOrderCloseDetailSummaryState =
    detail.data !== undefined
      ? {
          kind: 'RESOLVED',
          detail: detail.data,
          unitLabel: detailUom?.kind === 'named' ? detailUom.label : null,
        }
      : detail.isError
        ? {
            kind: 'UNAVAILABLE',
            content: <LoadErrorAlert error={detail.error} onRetry={() => void detail.refetch()} />,
          }
        : { kind: 'CHECKING' };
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
  const savedReasonCode =
    detailState.kind === 'RESOLVED' ? detailState.detail.completionVarianceReasonCode : null;
  const suggestedReasonCode =
    detailState.kind === 'RESOLVED'
      ? (detailState.detail.progress?.suggestedVarianceReasonCode ?? null)
      : null;
  const isListedReason = (code: string | null): code is string =>
    code !== null && reasonOptions.some((option) => option.value === code);
  const reasonPrefill: WorkOrderCloseReasonPrefill | null =
    judgment === null || judgment === 'NORMAL' || draft.varianceReasonCode !== ''
      ? null
      : isListedReason(savedReasonCode)
        ? { kind: 'SAVED', code: savedReasonCode }
        : isListedReason(suggestedReasonCode)
          ? { kind: 'SUGGESTED', code: suggestedReasonCode }
          : null;
  const seededDraft =
    reasonPrefill === null ? draft : setWorkOrderCloseVarianceReasonCode(draft, reasonPrefill.code);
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
  const isOpenLotsKnown = detailState.kind === 'RESOLVED' && typeof openLotsSource === 'object';
  const confirmOpenLotNos = isOpenLotsKnown ? openLotsSource.lotNos : [];
  const confirmWarnings = toWorkOrderCloseWarnings({
    detailState,
    openLots: isOpenLotsKnown ? { ...openLotsSource, lotNos: [] } : openLotsSource,
  });
  const dailyUom =
    dailyResults.data === undefined
      ? null
      : resolveWorkOrderCloseUomReference(uoms, dailyResults.data.uomId);
  const dailyRetry = (): void => void dailyResults.refetch();
  const dailyResultsPane =
    state.selectedWorkOrderId === null ? null : (
      <WorkOrderCloseDailyResultsPane
        key={`daily-${String(state.selectedWorkOrderId)}`}
        unitLabel={dailyUom?.kind === 'named' ? dailyUom.label : null}
        hideOrderFacts={!settledDetail || cancelledDetail}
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
        {settledDetail ? (
          <section
            aria-label={
              cancelledDetail
                ? messages.workOrderClose.detailSummary.cancelledPane
                : messages.workOrderClose.detailSummary.closedPane
            }
            className="pane po-board-pane work-order-close-sheet"
          >
            {state.selectedWorkOrderId === null ? (
              <EmptyState
                size="sm"
                title={messages.workOrderClose.detailSummary.selection.closedTitle}
                description={messages.workOrderClose.detailSummary.selection.closedDescription}
              />
            ) : cancelledDetail ? (
              <WorkOrderCloseDetailSummaryPane
                state={cancelledSummaryState}
                statusLabel={statusLabel}
                lineLabel={(lineId) => lines.labelOf(lineId)}
                itemLabel={selectedItemLabel}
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
            {detail.data === undefined ||
            detail.data.workOrderId !== state.selectedWorkOrderId ||
            (detail.data.statusCode !== 'CLOSED' &&
              detail.data.statusCode !== 'CANCELLED') ? null : (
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
          <WorkOrderBatchSelectionPane
            targets={checkedTargets}
            onClear={() => setChecked(new Map())}
            onClose={() => setBatchOpen(true)}
          />
        ) : (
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
                reasonPrefill={reasonPrefill?.kind ?? null}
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
