import { AlertBanner, Button, EmptyState, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useReducer, useState, type RefObject } from 'react';

import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { SaveErrorBanner } from '../../patterns/master';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { shipmentGateBlockers, type ShipmentGateBlocker } from './candidate-gate';
import { ShipmentProcessingCandidateListPane } from './candidate-list-pane';
import {
  createShipmentProcessingCandidateScreenState,
  reduceShipmentProcessingCandidateScreen,
  toShipmentProcessingCandidateFilters,
  type ShipmentProcessingCandidateSnapshot,
} from './candidate-screen-model';
import { ShipmentProcessingFilterBar } from './filter-bar';
import {
  createLineAllocationDrafts,
  lineAllocationIssues,
  addAllocation,
  removeAllocation,
  setAllocationLot,
  setAllocationQty,
  setShippedQty,
  type LineAllocationDraft,
} from './line-allocation-draft';
import {
  EMPTY_LOADING_INFO_DRAFT,
  LoadingInfoPane,
  resolveWarehouse,
  resolvedWarehouseId,
  toWarehouseOptions,
  useActiveWarehouses,
  type LoadingInfoDraft,
} from './loading-info-pane';
import { lookupLabel, usePartnerLookup, useWorkerLookup } from './lookups';
import { useLotCandidatesByItem } from './lot-candidates';
import { toPageView } from './pagination';
import { useShipmentRequestCandidates, useShipmentRequestDetail } from './queries';
import { useShipmentProcessingMutation } from './mutations';
import { OutcomePane } from './outcome-pane';
import { ShipmentLinesPane } from './shipment-lines-pane';
import { toShipmentCreatePayload } from './shipment-request-payload';
import { SubmitConfirmDialog } from './submit-confirm-dialog';
import type { PickedLot, ShipmentRequestCandidate } from './types';
import { LoadErrorAlert } from '../../patterns/load-error-banner';

const t = messages.shipmentProcessing;

/** 후보 목록 조회 스냅샷 — `CLEAR_MISSING_SELECTION`이 선택이 결과에 남아 있는지 판정한다. */
export const toShipmentProcessingCandidateSnapshot = (source: {
  enabled: boolean;
  isFetching: boolean;
  isError: boolean;
  candidateIds: readonly number[] | undefined;
}): ShipmentProcessingCandidateSnapshot => {
  if (!source.enabled) return { kind: 'ABSENT' };
  if (source.isFetching) return { kind: 'PENDING' };
  if (source.isError) return { kind: 'FAILED' };
  if (source.candidateIds === undefined) return { kind: 'ABSENT' };
  return { kind: 'SETTLED', candidateIds: source.candidateIds };
};

export type ShipmentDetailScreenState =
  | { kind: 'NOT_SELECTED' }
  | { kind: 'CHECKING' }
  | { kind: 'UNAVAILABLE' }
  | { kind: 'RESOLVED'; detail: ShipmentRequestCandidate };

export const toShipmentDetailScreenState = (source: {
  selectedShipmentRequestId: number | null;
  isFetching: boolean;
  isError: boolean;
  detail: ShipmentRequestCandidate | undefined;
}): ShipmentDetailScreenState => {
  if (source.selectedShipmentRequestId === null) return { kind: 'NOT_SELECTED' };
  if (source.isFetching) return { kind: 'CHECKING' };
  if (source.isError || source.detail === undefined) return { kind: 'UNAVAILABLE' };
  return { kind: 'RESOLVED', detail: source.detail };
};

export type ShipmentSubmitBlocker =
  ShipmentGateBlocker | 'ALLOCATION_UNBALANCED' | 'WAREHOUSE_UNRESOLVED';

export interface SubmitBlockersInput {
  gateBlockers: readonly ShipmentGateBlocker[];
  lineDrafts: readonly LineAllocationDraft[];
  warehouseId: number | null;
}

/** 관문 3종(계획서) — 피킹완료·검사완료(`candidate-gate.ts`) + LOT 배분 합계(`line-allocation-draft.ts`) + 창고 확정. */
export const toSubmitBlockers = ({
  gateBlockers,
  lineDrafts,
  warehouseId,
}: SubmitBlockersInput): ShipmentSubmitBlocker[] => {
  const blockers: ShipmentSubmitBlocker[] = [...gateBlockers];

  if (lineDrafts.length === 0 || lineDrafts.some((line) => lineAllocationIssues(line).length > 0)) {
    blockers.push('ALLOCATION_UNBALANCED');
  }
  if (warehouseId === null) blockers.push('WAREHOUSE_UNRESOLVED');

  return blockers;
};

interface OwnedLineDrafts {
  shipmentRequestId: number | null;
  drafts: LineAllocationDraft[];
}

interface OwnedLoadingInfo {
  shipmentRequestId: number | null;
  draft: LoadingInfoDraft;
}

const toSelectedLineDrafts = (
  owned: OwnedLineDrafts,
  selectedId: number | null,
): LineAllocationDraft[] => (owned.shipmentRequestId === selectedId ? owned.drafts : []);

const toSelectedLoadingInfo = (
  owned: OwnedLoadingInfo,
  selectedId: number | null,
): LoadingInfoDraft =>
  owned.shipmentRequestId === selectedId ? owned.draft : EMPTY_LOADING_INFO_DRAFT;

export const ShipmentProcessingCandidateScreen = () => {
  const toast = useToast();
  const [state, dispatch] = useReducer(
    reduceShipmentProcessingCandidateScreen,
    undefined,
    createShipmentProcessingCandidateScreenState,
  );
  /* 목록 | 상세 공용 분할 — 폭 비율 · [좌우 | 상하] 배치 단추 · 상하일 때 목록 높이(#360). */
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:shipment-processing:split', 0.4);
  const layout = useSplitOrientation('omf-mes:shipment-processing:split-orientation');
  const isStacked = layout.orientation === 'column';

  const filters = toShipmentProcessingCandidateFilters(state);
  const candidateQuery = useShipmentRequestCandidates(filters);
  const allCandidates = candidateQuery.data?.items ?? [];

  const snapshot = toShipmentProcessingCandidateSnapshot({
    enabled: filters.shipDateFrom !== null,
    isFetching: candidateQuery.isFetching,
    isError: candidateQuery.isError,
    candidateIds: candidateQuery.data?.items.map((item) => item.shipmentRequestId),
  });
  useEffect(() => {
    dispatch({ type: 'CLEAR_MISSING_SELECTION', snapshot });
  }, [snapshot]);

  const partnerLookup = usePartnerLookup();
  const workerLookup = useWorkerLookup();
  const warehouseQuery = useActiveWarehouses();
  /* 출하 창고는 위 줄 사업부의 공장 것만(사용자 지시 2026-12-10). */
  const inCurrentPlant = useCurrentPlantFilter();
  const warehouseOptions =
    warehouseQuery.data === undefined
      ? undefined
      : toWarehouseOptions(
          warehouseQuery.data.items.filter((warehouse) => inCurrentPlant(warehouse.plantId)),
        );
  const warehouseResolution = resolveWarehouse(
    warehouseOptions,
    warehouseQuery.isPending,
    warehouseQuery.isError,
  );

  const detailQuery = useShipmentRequestDetail(state.selectedShipmentRequestId);
  const detailState = toShipmentDetailScreenState({
    selectedShipmentRequestId: state.selectedShipmentRequestId,
    isFetching: detailQuery.isFetching,
    isError: detailQuery.isError,
    detail: detailQuery.data,
  });

  const [ownedLineDrafts, setOwnedLineDrafts] = useState<OwnedLineDrafts>({
    shipmentRequestId: null,
    drafts: [],
  });
  const [ownedLoadingInfo, setOwnedLoadingInfo] = useState<OwnedLoadingInfo>({
    shipmentRequestId: null,
    draft: { ...EMPTY_LOADING_INFO_DRAFT },
  });

  // 선택이 바뀌면 이전 지시서의 초안을 들고 있지 않는다 — 되돌릴 수 없는 쓰기라 잘못 섞이면 안 된다.
  useEffect(() => {
    setOwnedLineDrafts({ shipmentRequestId: state.selectedShipmentRequestId, drafts: [] });
    setOwnedLoadingInfo({
      shipmentRequestId: state.selectedShipmentRequestId,
      draft: { ...EMPTY_LOADING_INFO_DRAFT },
    });
  }, [state.selectedShipmentRequestId]);

  // 상세가 도착하면 라인마다 빈 초안을 세운다. 이미 세워져 있으면(사용자가 입력 중) 덮지 않는다.
  useEffect(() => {
    if (detailState.kind !== 'RESOLVED') return;
    if (detailState.detail.shipmentRequestId !== state.selectedShipmentRequestId) return;
    setOwnedLineDrafts((current) => {
      if (
        current.shipmentRequestId === detailState.detail.shipmentRequestId &&
        current.drafts.length > 0
      ) {
        return current;
      }
      return {
        shipmentRequestId: detailState.detail.shipmentRequestId,
        drafts: createLineAllocationDrafts(detailState.detail.lines ?? []),
      };
    });
  }, [detailState, state.selectedShipmentRequestId]);

  const lineDrafts = toSelectedLineDrafts(ownedLineDrafts, state.selectedShipmentRequestId);
  const loadingInfo = toSelectedLoadingInfo(ownedLoadingInfo, state.selectedShipmentRequestId);
  /* 고른 줄을 다시 눌러 풀 때 적던 출하수량·LOT 배분·적재 정보가 사라지는가 — 있으면 먼저 묻는다(#360). */
  const deselectConfirm = useDeselectConfirm();
  const hasDraftInput =
    Object.values(loadingInfo).some((value) => value !== '') ||
    lineDrafts.some(
      (line) =>
        line.shippedQty !== '' ||
        line.allocations.some((allocation) => allocation.lotId !== null || allocation.qty !== ''),
    );
  const itemIds = [...new Set(lineDrafts.map((line) => line.itemId))];
  const pickedLots: Record<number, PickedLot[]> = {};
  if (detailState.kind === 'RESOLVED') {
    for (const line of detailState.detail.lines ?? []) {
      pickedLots[line.itemId] = [...(pickedLots[line.itemId] ?? []), ...line.pickedLots];
    }
  }
  const lotCandidates = useLotCandidatesByItem(itemIds, pickedLots);

  const updateLineDrafts = (
    update: (drafts: LineAllocationDraft[]) => LineAllocationDraft[],
  ): void => {
    setOwnedLineDrafts((current) => ({
      shipmentRequestId: state.selectedShipmentRequestId,
      drafts: update(toSelectedLineDrafts(current, state.selectedShipmentRequestId)),
    }));
  };
  const updateLine = (
    shipmentRequestLineId: number,
    update: (line: LineAllocationDraft) => LineAllocationDraft,
  ): void => {
    updateLineDrafts((drafts) =>
      drafts.map((line) =>
        line.shipmentRequestLineId === shipmentRequestLineId ? update(line) : line,
      ),
    );
  };

  const warehouseId = resolvedWarehouseId(warehouseResolution, loadingInfo.warehouseId);
  const gateBlockers =
    detailState.kind === 'RESOLVED' ? shipmentGateBlockers(detailState.detail) : [];
  const submitBlockers = toSubmitBlockers({ gateBlockers, lineDrafts, warehouseId });
  const payload =
    detailState.kind === 'RESOLVED'
      ? toShipmentCreatePayload({
          shipmentRequestId: detailState.detail.shipmentRequestId,
          warehouseId,
          loadingInfo,
          lineDrafts,
          /* 확인 대화상자가 여는 순간의 본문을 얼려 쓰므로 렌더마다 새 시각이어도 보내는 값은 하나다. */
          now: new Date(),
        })
      : null;
  const canSubmit =
    detailState.kind === 'RESOLVED' && submitBlockers.length === 0 && payload !== null;

  const [confirmation, setConfirmation] = useState<{
    shipmentRequestNo: string;
    payload: NonNullable<typeof payload>;
  } | null>(null);
  const write = useShipmentProcessingMutation({
    onSuccess: () => {
      setConfirmation(null);
      dispatch({ type: 'CLEAR_SELECTION' });
      toast.show({ variant: 'success', description: t.processedToast });
      void candidateQuery.refetch();
    },
  });
  const closeConfirm = (): void => {
    setConfirmation(null);
    write.reset();
  };
  /*
   * 충돌(409)만 재조회로 풀린다(`SaveErrorBanner`의 규칙) — 다른 사용자·외부 동기화·워커가
   * 먼저 처리해 이 초안이 낡았다는 뜻이므로, 선택을 비우고 후보 목록을 다시 받는다.
   * 비운 상세로 그대로 이어가면 이미 처리됐을 수도 있는 지시서에 다시 쓰기를 시도하게 된다.
   */
  const reloadAfterConflict = (): void => {
    closeConfirm();
    dispatch({ type: 'CLEAR_SELECTION' });
    void candidateQuery.refetch();
  };

  const page = toPageView(
    candidateQuery.data?.page ?? { page: state.page, size: 20, total: 0 },
    allCandidates.length,
  );
  const loadError = candidateQuery.isError ? (
    <LoadErrorAlert error={candidateQuery.error} onRetry={() => void candidateQuery.refetch()} />
  ) : null;

  const rows = allCandidates.map((candidate) => ({
    shipmentRequestId: candidate.shipmentRequestId,
    shipmentRequestNo: candidate.shipmentRequestNo,
    customerLabel: lookupLabel(partnerLookup.entries, candidate.customerId),
    requestedShipDate: candidate.requestedShipDate,
    shipmentProgressCode: candidate.shipmentProgressCode,
    blockers: shipmentGateBlockers(candidate),
  }));

  /* 목록 제목 줄 「이름 · 건수 · [좌우 | 상하] [목록 접기 | 상세 접기]」(사용자 지시 2026-12-04 — 다른 목록 · 상세 화면과 같다). */
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    count: candidateQuery.data?.page.total,
    detail: split.detail,
    layout: layout.control,
  };

  return (
    <>
      <div ref={aboveRef as RefObject<HTMLDivElement>}>
        <ShipmentProcessingFilterBar
          appliedFilters={state.appliedFilters}
          onSearch={(next) => {
            dispatch({ type: 'SEARCH', filters: next });
          }}
          onReset={() => {
            dispatch({ type: 'RESET' });
          }}
        />
      </div>
      {/* 목록 | 상세 공용 분할 — 가운데 막대로 폭, [좌우 | 상하]로 배치, 상하일 때 높이 막대(입고 관리와 같은 짜임 · #360). */}
      <div
        ref={splitRef}
        className={`po-board-split shipment-processing-split${isStacked ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <ShipmentProcessingCandidateListPane
          head={<PaneListHead title={t.list.pane} collapse={listCollapse} />}
          rows={rows}
          selectedShipmentRequestId={state.selectedShipmentRequestId}
          isLoading={candidateQuery.isFetching}
          loadError={loadError}
          page={page}
          onSelect={(shipmentRequestId) => {
            /* 고른 줄을 한 번 더 누르면 고르기를 푼다(사용자 지시 2026-11-24) — 적던 것이 있으면 먼저 묻는다(#360). */
            if (shipmentRequestId === state.selectedShipmentRequestId) {
              deselectConfirm.request(hasDraftInput, () => dispatch({ type: 'CLEAR_SELECTION' }));
              return;
            }
            dispatch({ type: 'SELECT', shipmentRequestId });
          }}
          onChangePage={(nextPage) => {
            dispatch({ type: 'CHANGE_PAGE', page: nextPage });
          }}
          pageSizes={PAGE_SIZES}
          onChangePageSize={(pageSize) => {
            dispatch({ type: 'CHANGE_PAGE_SIZE', pageSize });
          }}
        />

        <PaneSplitter
          label={messages.common.inspectionHub.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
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
        <div className="shipment-processing-detail">
          {detailState.kind === 'NOT_SELECTED' ? (
            <section className="pane" aria-label={t.panes.lines}>
              <EmptyState
                size="sm"
                title={t.detail.selection.title}
                description={t.detail.selection.description}
              />
            </section>
          ) : detailState.kind === 'UNAVAILABLE' ? (
            <section className="pane" aria-label={t.panes.lines}>
              <LoadErrorAlert
                error={detailQuery.error}
                onRetry={() => void detailQuery.refetch()}
              />
            </section>
          ) : (
            <>
              <ShipmentLinesPane
                lines={lineDrafts}
                lotCandidates={lotCandidates}
                onAddAllocation={(lineId) => {
                  updateLine(lineId, addAllocation);
                }}
                onRemoveAllocation={(lineId, draftId) => {
                  updateLine(lineId, (line) => removeAllocation(line, draftId));
                }}
                onSetAllocationLot={(lineId, draftId, lotId) => {
                  updateLine(lineId, (line) => setAllocationLot(line, draftId, lotId));
                }}
                onSetAllocationQty={(lineId, draftId, qty) => {
                  updateLine(lineId, (line) => setAllocationQty(line, draftId, qty));
                }}
                onSetShippedQty={(lineId, qty) => {
                  updateLine(lineId, (line) => setShippedQty(line, qty));
                }}
              />
              <LoadingInfoPane
                draft={loadingInfo}
                onChange={(patch) => {
                  setOwnedLoadingInfo((current) => ({
                    shipmentRequestId: state.selectedShipmentRequestId,
                    draft: {
                      ...toSelectedLoadingInfo(current, state.selectedShipmentRequestId),
                      ...patch,
                    },
                  }));
                }}
                workerLookup={workerLookup}
                carrierLookup={partnerLookup}
                warehouseResolution={warehouseResolution}
              />
              <OutcomePane />

              <section className="pane" aria-label={t.panes.gate}>
                {submitBlockers.length === 0 ? (
                  <p aria-live="polite" role="status">
                    {t.gate.complete}
                  </p>
                ) : (
                  <AlertBanner variant="warning">
                    <ul>
                      {submitBlockers.map((blocker) => (
                        <li key={blocker}>{t.gate.blockers[blocker]}</li>
                      ))}
                    </ul>
                  </AlertBanner>
                )}
                <Button
                  disabled={!canSubmit || write.isSaving}
                  onClick={() => {
                    if (payload === null || detailState.kind !== 'RESOLVED') return;
                    write.reset();
                    setConfirmation({
                      shipmentRequestNo: detailState.detail.shipmentRequestNo,
                      payload,
                    });
                  }}
                >
                  {t.submit}
                </Button>
              </section>

              {confirmation === null ? null : (
                <SubmitConfirmDialog
                  shipmentRequestNo={confirmation.shipmentRequestNo}
                  banner={<SaveErrorBanner error={write.error} onReload={reloadAfterConflict} />}
                  isSubmitting={write.isSaving}
                  onClose={closeConfirm}
                  onConfirm={() => {
                    if (write.isSaving) return;
                    write.write(confirmation.payload);
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
      {deselectConfirm.dialog}
    </>
  );
};
