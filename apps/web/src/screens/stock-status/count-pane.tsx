import {
  Button,
  Checkbox,
  Chip,
  type Column,
  EmptyState,
  Icon,
  SkeletonText,
  Tabs,
  useToast,
} from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { SaveErrorBanner } from '../../patterns/master';
import { SelectableTable } from '../../patterns/selectable-table';
import type { StockScope } from '../../patterns/stock-scope';
import { CloseConfirmDialog } from '../stocktaking/close-confirm-dialog';
import { closeBlockReason } from '../stocktaking/close-guard';
import { toCountClose } from '../stocktaking/close-request';
import {
  codeNameOf,
  isVarianceReasonListPending,
  toCodeOptionSets,
  useStocktakingCodeLists,
} from '../stocktaking/code-options';
import { useItemNames, useLotLookup } from '../stocktaking/lookups';
import { useInventoryCountClose } from '../stocktaking/queries';
import { stockAdjustEntryPath } from '../stocktaking/result-pane';
import { describeBlindCount, type CountView } from '../stocktaking/types';
import { CountInputTable, type InputGroupAxis } from './count-input-table';
import { editedLocationIds, inputBlockReason, toInputRows, type CountLine } from './count-lines';
import {
  useCountLineSet,
  useCountLocationSave,
  useCountStatusNames,
  useLockedCountLineIds,
  useUncountedLines,
  useWarehouseCounts,
  type LocationSaveResult,
} from './count-queries';
import { DetailBlock, InfoTable, PickEmpty } from './detail-block';
import { LoadErrorBanner } from './load-error-banner';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { LIST_PAGE_SIZES, type ListPageSize } from './filters';
import type { StockCountState } from './use-stock-count';

const t = messages.stocktaking;
const ts = t.inStatus;

/** ③ 실사 입력이 보이는 대상 — 왼쪽에서 고른 줄(보기마다 다르다) 또는 미실사 위치 목록에서 고른 위치(명세 1-2). */
export type CountTarget =
  | {
      kind: 'location';
      locationId: number;
      /** 위치별 보기에서 고른 행의 품목 · LOT — 접혀 있어도 그 줄은 펴 둔다. */
      focus: { itemId: number; lotId: number | null } | null;
    }
  | { kind: 'item'; itemId: number }
  | { kind: 'lot'; itemId: number; lotId: number | null };

/** ① 실사 목록 조건 — 재고실사 탭과 같이 계획일 시작 · 종료 · 진행만(창고는 위 조회 조건). */
interface CountListFilters {
  from: string;
  to: string;
  inProgressOnly: boolean;
}

const EMPTY_LIST_FILTERS: CountListFilters = { from: '', to: '', inProgressOnly: false };

/** 「실사 이력」 안의 작은 탭(사용자 지시 2026-12-03). */
export type CountSubTab = 'detail' | 'uncounted' | 'input';

export interface CountPaneProps {
  scope: StockScope;
  warehouseId: number | null;
  warehouseLabel: string;
  state: StockCountState;
  target: CountTarget | null;
  /** ③ 제목 줄에 붙일 대상 이름(위치 코드 · 품목 코드 · LOT 번호). */
  targetTitle: string | null;
  /** 미실사 위치 목록에서 고른 위치(③을 그 위치로 연다). */
  pickedLocationId: number | null;
  locationLookup: ReferenceSource;
  /** 잔액 목록이 아는 LOT 번호 — LOT 목록이 한 쪽을 넘을 때도 이름을 푼다. */
  knownLotNames: ReadonlyMap<number, string>;
  /** 저장 안 한 입력이 있으면 버릴지 먼저 묻고 옮긴다(부록 A). */
  guard: (action: () => void) => void;
  subTab: CountSubTab;
  onChangeSubTab: (next: CountSubTab) => void;
  onSelectCount: (inventoryCountId: number) => void;
  onPickLocation: (locationId: number) => void;
}

const firstErrorOf = (results: readonly LocationSaveResult[]): ApiError | null =>
  results.find((result) => result.error !== undefined)?.error ?? null;

/**
 * 「실사 이력」 탭(omf-all-around#393) — ① 실사 목록 · ② 실사 상세 · ③ 실사 입력.
 * 재고실사 탭의 조회 · 개시 · 저장 · 마감을 그대로 부르고, 자리만 현황 관리 오른쪽으로 옮겼다(부록 A).
 */
export const CountPane = ({
  scope,
  warehouseId,
  warehouseLabel,
  state,
  target,
  targetTitle,
  pickedLocationId,
  locationLookup,
  knownLotNames,
  guard,
  subTab,
  onChangeSubTab,
  onSelectCount,
  onPickLocation,
}: CountPaneProps) => {
  const toast = useToast();
  const navigate = useNavigate();
  const reasonIdRoot = useId();
  const statusNames = useCountStatusNames();
  const codeLists = useStocktakingCodeLists();
  const codeOptions = toCodeOptionSets(codeLists.values, codeLists.names);

  /* ① 실사 목록 — 조건은 이 탭 안에서만 쓴다(주소에 싣지 않는다). */
  const [draftFilters, setDraftFilters] = useState<CountListFilters>(EMPTY_LIST_FILTERS);
  const [listFilters, setListFilters] = useState<CountListFilters>(EMPTY_LIST_FILTERS);
  const [listPage, setListPage] = useState(1);
  const [listSize, setListSize] = useState<ListPageSize>(10);
  const list = useWarehouseCounts(
    warehouseId === null
      ? null
      : {
          warehouseId,
          ...(listFilters.from === '' ? {} : { plannedDateFrom: listFilters.from }),
          ...(listFilters.to === '' ? {} : { plannedDateTo: listFilters.to }),
          ...(listFilters.inProgressOnly ? { inProgressOnly: true as const } : {}),
          page: listPage,
          size: listSize,
        },
  );
  const listRows = list.data?.items ?? [];
  const listPageView = toPageView(
    list.data?.page ?? { page: listPage, size: listSize, total: 0 },
    listRows.length,
  );

  const listColumns: Column<CountView>[] = [
    { key: 'inventoryCountNo', header: t.table.inventoryCountNo, width: '168px', align: 'center' },
    {
      key: 'countTypeCode',
      header: t.table.countType,
      width: '112px',
      align: 'center',
      render: (row) => codeNameOf(codeLists.names.countType, row.countTypeCode),
    },
    { key: 'plannedDate', header: t.table.plannedDate, width: '120px', align: 'center' },
    {
      key: 'blindCount',
      header: t.table.blindCount,
      width: '96px',
      align: 'center',
      render: (row) => describeBlindCount(row.blindCount),
    },
    {
      key: 'statusCode',
      header: t.table.status,
      width: '112px',
      align: 'center',
      render: (row) => statusNames.get(row.statusCode) ?? row.statusCode,
    },
  ];
  const orderedList = useColumnOrder('omf-mes:stock-status:columns:counts:order', listColumns);
  const resizableList = useColumnWidths('omf-mes:stock-status:columns:counts', orderedList, {
    freeGrow: true,
  });
  const fitList = useFitColumns(resizableList.columns, { scrollX: true });

  const countId = state.selectedCountId;
  const detail = state.detail;
  const isBlind = state.isBlind;

  /* ② 마감 — 재고실사 탭의 확인 창 · 낙관적 잠금 · 영업일을 그대로 쓴다. */
  const [isCloseConfirmVisible, setCloseConfirmVisible] = useState(false);
  const close = useInventoryCountClose({
    inventoryCountId: countId,
    onSuccess: () => {
      if (countId !== null) state.markClosed(countId);
      toast.show({ variant: 'success', description: ts.closedToast });
    },
  });

  /* 마감 실패 · 저장 결과는 그 실사에 매인 사실이다 — 실사가 바뀌면 거둔다. */
  const [saveResults, setSaveResults] = useState<LocationSaveResult[]>([]);

  useEffect(() => {
    setCloseConfirmVisible(false);
    setSaveResults([]);
    if (close.error !== null) close.reset();
  }, [countId]);

  /* ② 미실사 위치 — 미실사 줄만 한 쪽(200줄)씩 읽어 위치를 모은다(명세 10-1). */
  const [uncountedPage, setUncountedPage] = useState(1);

  useEffect(() => {
    setUncountedPage(1);
  }, [countId]);

  const uncounted = useUncountedLines(state.isActive ? countId : null, uncountedPage);
  const uncountedLocationIds = [
    ...new Set((uncounted.data?.items ?? []).map((line) => line.locationId)),
  ];

  /* ③ 실사 입력 — 고른 대상의 실사 줄 전부. */
  const lineFilter =
    target === null
      ? null
      : target.kind === 'location'
        ? { locationId: target.locationId }
        : { itemId: target.itemId };
  const lineSet = useCountLineSet(detail === undefined ? null : countId, lineFilter);
  const targetLines: CountLine[] =
    lineSet.data === undefined
      ? []
      : target?.kind === 'lot'
        ? lineSet.data.items.filter((line) => line.lotId === target.lotId)
        : lineSet.data.items;

  const locked = useLockedCountLineIds(state.isActive ? countId : null);
  const lockedIds = locked.data ?? EMPTY_LOCKED;

  const itemIds = [...new Set(targetLines.map((line) => line.itemId))];
  const itemNames = useItemNames(itemIds, itemIds.length > 0);
  const lots = useLotLookup(itemIds, itemIds.length > 0);

  const inputRows = toInputRows({
    lines: targetLines,
    drafts: state.drafts,
    isBlind,
    lockedLineIds: lockedIds,
  });
  const save = useCountLocationSave(countId);
  const isWorking = save.isSaving || close.isSaving;
  const blockReason =
    lineSet.data !== undefined && !lineSet.data.isComplete
      ? t.actionReasons.saveTruncated
      : inputBlockReason(inputRows, isVarianceReasonListPending(codeOptions));

  const locationLabelOf = (locationId: number): string =>
    describeReference(toReference(locationLookup, locationId));
  const itemLabelOf = (itemId: number): string => describeReference(itemNames.of(itemId));
  const lotLabelOf = (lotId: number | null): string => {
    if (lotId === null) return messages.stockStatus.values.noLot;

    const known = knownLotNames.get(lotId);

    return known ?? describeReference(toReference(lots, lotId));
  };

  const submitSave = async (locationIds: readonly number[]): Promise<void> => {
    if (isWorking || locationIds.length === 0) return;

    setSaveResults([]);

    const outcome = await save.save({ locationIds, drafts: state.drafts, isBlind });

    state.clearDrafts(outcome.savedLineIds);
    setSaveResults(outcome.results);

    if (outcome.results.every((result) => result.ok)) {
      toast.show({ variant: 'success', description: ts.savedToast });
    }
  };

  /* ---------- ① ---------- */
  const listBlock = (
    <DetailBlock title={`${ts.listTitle}${list.data === undefined ? '' : ` ${t.detail.countValue(list.data.page.total)}`}`}>
      {/* 조회 조건 — 다른 조회 줄과 같은 상자 · 차례([조회] → [초기화], 초기화는 조건이 바뀌었을 때만 · 사용자 지시 2026-12-03). */}
      <section
        className="stock-status-count-filter filter-field-surface"
        aria-label={ts.listFilterLabel}
      >
        <div className="filter-bar">
          <DateRangeFields
            clearable
            startLabel={t.fields.plannedDateFrom}
            endLabel={t.fields.plannedDateTo}
            placeholder={messages.common.selectDate}
            from={draftFilters.from}
            to={draftFilters.to}
            onChange={(from, to) => {
              setDraftFilters((prev) => ({ ...prev, from, to }));
            }}
          />
          <div className="field-cell field-cell-unlabeled">
            <div className="check-group">
              <Checkbox
                checked={draftFilters.inProgressOnly}
                onChange={(event) => {
                  setDraftFilters((prev) => ({ ...prev, inProgressOnly: event.target.checked }));
                }}
              >
                {t.fields.inProgressOnly}
              </Checkbox>
            </div>
          </div>
          <div className="field-cell field-cell-unlabeled filter-actions-end">
            <div className="filter-actions">
              <Button
                onClick={() => {
                  setListFilters(draftFilters);
                  setListPage(1);
                }}
              >
                {messages.common.search}
              </Button>
              {hasChangedFilters(EMPTY_LIST_FILTERS, draftFilters, listFilters) && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setDraftFilters(EMPTY_LIST_FILTERS);
                    setListFilters(EMPTY_LIST_FILTERS);
                    setListPage(1);
                  }}
                >
                  {messages.common.reset}
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      {list.isError ? (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : list.isPending ? (
        <div role="status" aria-label={t.loading.counts}>
          <SkeletonText lines={2} />
        </div>
      ) : (
        <>
          <div ref={fitList.ref} className="wide-table" style={resizableList.style}>
            <SelectableTable
              columns={fitList.columns}
              rows={listRows}
              getRowId={(row) => String(row.inventoryCountId)}
              activeId={countId === null ? null : String(countId)}
              rowLabel={(row) => t.actions.selectRow(row.inventoryCountNo)}
              onActivate={(row) => {
                if (row.inventoryCountId === countId || isWorking) return;

                guard(() => {
                  onSelectCount(row.inventoryCountId);
                });
              }}
              empty={
                <EmptyState
                  size="sm"
                  title={
                    listPageView.isBeyondLast ? t.empty.beyondLastTitle : ts.noCountsTitle
                  }
                  description={listPageView.isBeyondLast ? undefined : ts.noCountsDescription}
                />
              }
            />
          </div>
          <PageNav
            view={listPageView}
            onChange={setListPage}
            sizes={LIST_PAGE_SIZES}
            onChangeSize={(size) => {
              setListSize(size);
              setListPage(1);
            }}
          />
        </>
      )}
    </DetailBlock>
  );

  /* ---------- ② ---------- */
  const detailBlock = (): ReactNode => {
    if (state.isNotFound) {
      return (
        <DetailBlock title={ts.detailTitle}>
          <EmptyState size="sm" live title={ts.notFoundTitle} description={ts.notFoundDescription} />
        </DetailBlock>
      );
    }

    if (countId === null) return null;

    if (state.detailQuery.isError) {
      return (
        <DetailBlock title={ts.detailTitle}>
          <LoadErrorBanner
            error={state.detailQuery.error}
            onRetry={() => {
              void state.detailQuery.refetch();
            }}
          />
        </DetailBlock>
      );
    }

    if (detail === undefined) {
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    const { summary } = detail;
    const reasonCode = summary.closeBlockedReasonCode ?? null;
    const canClose =
      state.isActive &&
      (summary.closable ?? closeBlockReason({ summary, hasClosedInSession: false }) === null);
    const canAdjust =
      state.isActive &&
      (reasonCode === 'VARIANCE_UNADJUSTED' ||
        (reasonCode === 'COUNT_REMAINING' && summary.varianceCount > 0));
    const closeReason = state.isClosed
      ? ts.closeReasons.ALREADY_CLOSED
      : canClose
        ? null
        : reasonCode === 'COUNT_REMAINING'
          ? ts.closeReasons.COUNT_REMAINING(summary.uncountedCount)
          : reasonCode === 'VARIANCE_UNADJUSTED'
            ? ts.closeReasons.VARIANCE_UNADJUSTED
            : reasonCode === 'STATE_LOCKED'
              ? ts.closeReasons.STATE_LOCKED
              : reasonCode === 'ALREADY_CLOSED'
                ? ts.closeReasons.ALREADY_CLOSED
                : ts.closeReasons.unknown;
    const closeReasonId = `${reasonIdRoot}-close`;

    return (
      <DetailBlock
        title={ts.detailTitle}
        actions={
          state.isActive ? (
            <div className="filter-actions">
              <Button
                variant="outlined"
                size="sm"
                disabled={!canAdjust || isWorking}
                onClick={() => {
                  guard(() => {
                    void navigate(stockAdjustEntryPath(detail.count.inventoryCountId, scope));
                  });
                }}
              >
                {ts.adjustVariance}
              </Button>
              <Button
                size="sm"
                disabled={!canClose || isWorking}
                loading={close.isSaving}
                aria-describedby={closeReason === null ? undefined : closeReasonId}
                onClick={() => {
                  setCloseConfirmVisible(true);
                }}
              >
                {t.actions.close}
              </Button>
            </div>
          ) : undefined
        }
      >
        <InfoTable
          inline
          label={t.detail.summaryLabel}
          items={[
            {
              key: 'planned',
              label: t.detail.planned,
              value: t.detail.countValue(summary.plannedCount),
            },
            {
              key: 'counted',
              label: t.detail.counted,
              value: t.detail.countValue(summary.countedCount),
            },
            {
              key: 'uncounted',
              label: t.detail.uncounted,
              value: t.detail.countValue(summary.uncountedCount),
            },
            {
              key: 'variance',
              label: t.detail.variance,
              value: t.detail.countValue(summary.varianceCount),
            },
          ]}
        />
        {closeReason !== null && (
          <p id={closeReasonId} className="iqc-inspection-action-note" data-tone="info" role="status">
            <Icon name="info" size={16} aria-hidden />
            {closeReason}
          </p>
        )}
        <SaveErrorBanner
          error={close.error}
          onReload={() => {
            void state.detailQuery.refetch();
          }}
        />
        {close.error?.kind === 'network' && <p className="field-error">{t.notes.closeRecheck}</p>}

      </DetailBlock>
    );
  };


  /* ---------- 미실사 위치 ---------- */
  const uncountedBlock = (): ReactNode => {
    if (detail === undefined) return null;

    if (!state.isActive || detail.summary.uncountedCount === 0) {
      return (
        <DetailBlock title={ts.uncountedTitle}>
          <p className="field-note">{ts.uncountedNone}</p>
        </DetailBlock>
      );
    }

    return (
      <DetailBlock title={ts.uncountedTitle}>
        {uncounted.isError ? (
          <LoadErrorBanner
            error={uncounted.error}
            onRetry={() => {
              void uncounted.refetch();
            }}
          />
        ) : uncounted.isPending ? (
          <SkeletonText lines={1} />
        ) : uncountedLocationIds.length === 0 ? (
          <p className="field-note">{ts.uncountedNone}</p>
        ) : (
          <div className="inspection-hub-counts" role="group" aria-label={ts.uncountedTitle}>
            {uncountedLocationIds.map((locationId) => {
              const label = locationLabelOf(locationId);
              const isPicked = pickedLocationId === locationId;

              return (
                <Chip
                  key={locationId}
                  variant="filter"
                  size="sm"
                  selected={isPicked}
                  aria-pressed={isPicked}
                  aria-label={ts.uncountedOpen(label)}
                  onSelectedChange={() => {
                    if (isPicked || isWorking) return;

                    guard(() => {
                      onPickLocation(locationId);
                    });
                  }}
                >
                  {label}
                </Chip>
              );
            })}
          </div>
        )}
        {uncounted.data !== undefined &&
          uncounted.data.page.total > uncounted.data.page.size && (
            <div className="filter-actions">
              <Button
                variant="text"
                size="sm"
                disabled={uncountedPage <= 1}
                onClick={() => {
                  setUncountedPage((page) => Math.max(1, page - 1));
                }}
              >
                {ts.uncountedPrev}
              </Button>
              <Button
                variant="text"
                size="sm"
                disabled={uncountedPage * uncounted.data.page.size >= uncounted.data.page.total}
                onClick={() => {
                  setUncountedPage((page) => page + 1);
                }}
              >
                {ts.uncountedMore}
              </Button>
            </div>
          )}
      </DetailBlock>
    );
  };

  /* ---------- ③ ---------- */
  const inputBlock = (): ReactNode => {
    if (countId === null || detail === undefined) return null;

    const saveReasonId = `${reasonIdRoot}-save`;
    const isReadOnly = !state.isActive;
    const title = targetTitle === null ? ts.inputTitle : ts.inputTitleOf(targetTitle);

    if (target === null) {
      return (
        <DetailBlock title={ts.inputTitle}>
          <PickEmpty title={ts.pickRowTitle} description={ts.pickRowDescription} />
        </DetailBlock>
      );
    }

    const failed = saveResults.filter((result) => !result.ok);
    const groupAxis: InputGroupAxis = target.kind === 'location' ? 'item' : 'location';
    const focusIds = new Set(
      target.kind === 'location' && target.focus !== null
        ? targetLines
            .filter(
              (line) =>
                target.focus !== null &&
                line.itemId === target.focus.itemId &&
                line.lotId === target.focus.lotId,
            )
            .map((line) => line.inventoryCountLineId)
        : [],
    );
    const isFocusMissing =
      target.kind === 'location' && target.focus !== null && focusIds.size === 0;

    return (
      <DetailBlock
        title={title}
        actions={
          isReadOnly ? undefined : (
            <div className="field-cell">
              <Button
                disabled={blockReason !== null || isWorking}
                loading={save.isSaving}
                aria-describedby={blockReason === null ? undefined : saveReasonId}
                onClick={() => {
                  void submitSave(editedLocationIds(inputRows));
                }}
              >
                {ts.saveCounted}
              </Button>
              {blockReason !== null && (
                <span id={saveReasonId} className="visually-hidden">
                  {blockReason}
                </span>
              )}
            </div>
          )
        }
      >
        <p className="field-note">{isReadOnly ? ts.closedReadOnly : ts.inputNote}</p>

        {lineSet.isError ? (
          <LoadErrorBanner
            error={lineSet.error}
            onRetry={() => {
              void lineSet.refetch();
            }}
          />
        ) : lineSet.data === undefined ? (
          <div role="status" aria-label={t.loading.lines}>
            <SkeletonText lines={3} />
          </div>
        ) : (
          <>
            {targetLines.length === 0 || isFocusMissing ? (
              <p className="iqc-inspection-action-note" data-tone="info" role="status">
                <Icon name="info" size={16} aria-hidden />
                {target.kind === 'location' && targetLines.length === 0
                  ? ts.noLinesAtLocation
                  : ts.arrivedAfterOpen}
              </p>
            ) : null}
            {!lineSet.data.isComplete && (
              <p className="field-error" role="status">
                {t.reasons.linesTruncated}
              </p>
            )}
            {locked.isError && <p className="field-note">{ts.lockedFailed}</p>}
            {targetLines.length > 0 && (
              <CountInputTable
                rows={inputRows}
                groupAxis={groupAxis}
                isSingleLot={target.kind === 'lot'}
                isBlind={isBlind}
                isReadOnly={isReadOnly}
                isLocked={isWorking}
                focusLineIds={focusIds}
                itemLabelOf={itemLabelOf}
                locationLabelOf={locationLabelOf}
                lotLabelOf={lotLabelOf}
                reasonOptions={codeOptions.varianceReason}
                onChangeQty={state.changeQty}
                onChangeReason={state.changeReason}
              />
            )}
          </>
        )}

        {saveResults.length > 0 && (saveResults.length > 1 || failed.length > 0) && (
          <div role="status" aria-label={ts.saveResultTitle} className="inspection-hub-counts">
            {saveResults.map((result) => (
              <Chip
                key={result.locationId}
                variant="status"
                size="sm"
                status={result.ok ? 'success' : 'error'}
              >
                {result.ok
                  ? ts.savedAt(locationLabelOf(result.locationId))
                  : `${ts.failedAt(locationLabelOf(result.locationId))}${result.reason === undefined ? '' : ` — ${result.reason}`}`}
              </Chip>
            ))}
          </div>
        )}
        <SaveErrorBanner
          error={firstErrorOf(saveResults)}
          onReload={() => {
            void lineSet.refetch();
            void state.detailQuery.refetch();
          }}
        />
        {failed.some((result) => result.error?.kind === 'network') && (
          <p className="field-error">{t.notes.saveRecheck}</p>
        )}
        {failed.length > 0 && saveResults.length > 1 && (
          <div className="filter-actions">
            <Button
              variant="outlined"
              size="sm"
              disabled={isWorking}
              onClick={() => {
                void submitSave(failed.map((result) => result.locationId));
              }}
            >
              {ts.retryFailed}
            </Button>
          </div>
        )}
      </DetailBlock>
    );
  };

  if (warehouseId === null) {
    return <PickEmpty title={ts.noWarehouseTitle} description={ts.noCountsDescription} />;
  }

  return (
    <>
      {listBlock}
      {/* 실사 상세 · 미실사 위치 · 실사 입력은 작은 탭으로 나눈다(사용자 지시 2026-12-03). */}
      {(countId !== null || state.isNotFound) && (
        <Tabs
          aria-label={`${ts.subTabs.detail} · ${ts.subTabs.uncounted} · ${ts.subTabs.input}`}
          items={[
            {
              value: 'detail',
              label: ts.subTabs.detail,
              content: subTab === 'detail' ? detailBlock() : null,
            },
            {
              value: 'uncounted',
              label: ts.subTabs.uncounted,
              ...(detail !== undefined && state.isActive && detail.summary.uncountedCount > 0
                ? {
                    badge: (
                      <Chip variant="status" status="info" size="sm">
                        {t.detail.countValue(detail.summary.uncountedCount)}
                      </Chip>
                    ),
                  }
                : {}),
              content: subTab === 'uncounted' ? uncountedBlock() : null,
            },
            {
              value: 'input',
              label: ts.subTabs.input,
              content: subTab === 'input' ? inputBlock() : null,
            },
          ]}
          value={subTab}
          onChange={(next) => {
            const nextTab: CountSubTab =
              next === 'uncounted' ? 'uncounted' : next === 'input' ? 'input' : 'detail';

            if (nextTab === subTab) return;
            /* 실사 입력을 떠날 때 저장하지 않은 입력이 있으면 버릴지 묻는다(부록 A). */
            if (subTab === 'input') guard(() => onChangeSubTab(nextTab));
            else onChangeSubTab(nextTab);
          }}
        />
      )}

      {isCloseConfirmVisible && detail !== undefined && (
        <CloseConfirmDialog
          summary={{
            countNo: detail.count.inventoryCountNo,
            warehouseName: warehouseLabel,
            plannedDate: detail.count.plannedDate,
            summary: detail.summary,
          }}
          onConfirm={() => {
            setCloseConfirmVisible(false);

            if (isWorking || detail.summary.closable === false) return;

            close.write(toCountClose(new Date()));
          }}
          onClose={() => {
            setCloseConfirmVisible(false);
          }}
        />
      )}
    </>
  );
};

const EMPTY_LOCKED: ReadonlySet<number> = new Set();
