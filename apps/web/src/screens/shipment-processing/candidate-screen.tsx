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

  useEffect(() => {
    setOwnedLineDrafts({ shipmentRequestId: state.selectedShipmentRequestId, drafts: [] });
    setOwnedLoadingInfo({
      shipmentRequestId: state.selectedShipmentRequestId,
      draft: { ...EMPTY_LOADING_INFO_DRAFT },
    });
  }, [state.selectedShipmentRequestId]);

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
