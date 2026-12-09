import { Breadcrumb } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { SHIPMENT_STATUS_CANCELLED } from './codes';
import { ConfirmDialog } from './confirm-dialog';
import {
  LIST_PAGE_SIZES,
  readFilters,
  readPage,
  readPageSize,
  readSelection,
  toAppliedSearchParams,
  toListQuery,
  withSelection,
  type SearchFilters,
  type Selection,
} from './filters';
import {
  activeLines,
  addLineSource,
  hasLineInput,
  removeLine,
  setLineQty,
  toLineDrafts,
  totalQty,
  validateLines,
  type LineDraft,
} from './line-draft';
import { LoadErrorBanner } from './load-error';
import { toCheck } from './lock';
import {
  useCustomerOptions,
  useItemNames,
  useLocations,
  useReasonOptions,
  useShipmentStatusLookup,
  useUomLookup,
  useWarehouses,
} from './lookups';
import type { Outcome } from './outcome-pane';
import { toPageView } from './pagination';
import { EMPTY_RECEIPT_DRAFT, toGoodsReceiptBody, type ReceiptDraft } from './receipt-body';
import { ReceiptForm } from './receipt-form';
import {
  returnReceiptKeys,
  useFindLot,
  useReturnReceiptPost,
  useShipmentDetail,
  useShipmentList,
} from './queries';
import { SearchPane } from './search-pane';
import { ShipmentList } from './shipment-list';
import {
  formatQty,
  toLotLineSource,
  toReturnLineSources,
  toShipmentHead,
  type ShipmentRow,
} from './types';
import { BoardFrame } from '../../patterns/board-frame';
import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { ProductStockShortcut } from '../../patterns/product-stock-shortcut';
import { ScreenHeader } from '../../patterns/screen-header';

const selectionKeyOf = (selection: Selection): string =>
  selection.kind === 'shipment' ? `shipment:${String(selection.shipmentId)}` : selection.kind;

export const ReturnReceiptScreen = () => {
  const t = messages.returnReceipt;
  const [searchParams, setSearchParams] = useSearchParams();
  const today = useMemo(() => new Date(), []);
  const filters = useMemo(() => readFilters(searchParams, today), [searchParams, today]);
  /* 처음 값 — 주소에 조건이 없을 때 읽히는 값(최근 한 달). 「초기화」가 이 값으로 되돌린다. */
  const initialFilters = useMemo(() => readFilters(new URLSearchParams(), today), [today]);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);
  const selection = useMemo(() => readSelection(searchParams), [searchParams]);
  const listQuery = useMemo(() => toListQuery(filters, page, pageSize), [filters, page, pageSize]);
  const selectedShipmentId = selection.kind === 'shipment' ? selection.shipmentId : null;

  const list = useShipmentList(listQuery);
  const detail = useShipmentDetail(selectedShipmentId);
  const customers = useCustomerOptions();
  const reasons = useReasonOptions();
  const statusLookup = useShipmentStatusLookup();
  const uoms = useUomLookup();

  const warehouses = useWarehouses();

  const [draft, setDraft] = useState<ReceiptDraft>(EMPTY_RECEIPT_DRAFT);
  const [lines, setLines] = useState<LineDraft[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [lotMessage, setLotMessage] = useState<string | undefined>(undefined);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const warehouseId = draft.warehouseId === '' ? null : Number(draft.warehouseId);
  const locations = useLocations(warehouseId);
  const findLot = useFindLot();
  const queryClient = useQueryClient();

  const rows = list.data?.items ?? [];
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  /* 대상이 바뀌면 라인·오류·결과를 비운다 — 다른 출하의 수량이 따라오지 않게. 창고·위치는 남긴다. */
  const selectionKey = selectionKeyOf(selection);
  useEffect(() => {
    setLines([]);
    setLotMessage(undefined);
    setOutcome(null);
    setConfirmOpen(false);
    setDraft((current) => ({ ...current, reasonCode: '', remarks: '' }));
  }, [selectionKey]);

  /* 원 출하의 배분이 오면 라인이 선다 — 수량은 비운 채다(무엇이 돌아왔는지는 사용자가 안다). */
  const detailData = detail.data;
  useEffect(() => {
    if (selectedShipmentId !== null && detailData?.shipmentId === selectedShipmentId) {
      setLines(toLineDrafts(toReturnLineSources(detailData)));
    }
  }, [detailData, selectedShipmentId]);

  /*
   * 품목 이름은 **줄에 선 번호마다** 묻는다 — 목록 한 쪽으로 풀면 그 밖의 품목이
   * 「알 수 없음」으로 선다(`lookups.ts`의 ⛔ 첫째).
   */
  const items = useItemNames(lines.map((line) => line.source.itemId));

  const lineErrors = useMemo(() => validateLines(lines), [lines]);
  const active = useMemo(() => activeLines(lines), [lines]);

  /* 고른 원 출하의 머리 — 상세가 그 출하의 것일 때만. 다른 출하의 머리가 잠깐 비치지 않게 한다. */
  const head = useMemo(
    () =>
      selectedShipmentId !== null && detailData?.shipmentId === selectedShipmentId
        ? toShipmentHead(detailData)
        : null,
    [detailData, selectedShipmentId],
  );
  const sourceWarehouse =
    head?.sourceWarehouseId == null
      ? null
      : (warehouses.items.find((each) => each.warehouseId === head.sourceWarehouseId) ?? null);

  /*
   * 입고 창고는 **원 출하와 같은 공장**의 것만 고른다(사용자 결정 2026-12-09) — 원 출하 없이 등록은 첫 LOT 의 공장이다.
   * 공장을 모르면(원 출하를 아직 못 읽었다 · LOT 을 아직 안 넣었다 · 출고 창고가 목록에 없다) 좁히지 않는다.
   */
  const plantId =
    selection.kind === 'shipment'
      ? (sourceWarehouse?.plantId ?? null)
      : selection.kind === 'direct'
        ? (lines[0]?.source.plantId ?? null)
        : null;
  const warehouseOptions = useMemo(
    () =>
      plantId === null
        ? warehouses.items
        : warehouses.items.filter((each) => each.plantId === plantId),
    [plantId, warehouses.items],
  );
  /*
   * 입고 창고 기본값 — 그 공장의 불량창고(§4-A 「불량창고 우선 입고」). 그 공장에 불량창고가 없으면 비워 두고 고르게 한다 —
   * 다른 공장의 불량창고를 기본으로 넣지 않는다. 이미 고른 창고가 그 공장의 것이면 그대로 둔다.
   */
  useEffect(() => {
    if (warehouses.isLoading) return;
    setDraft((current) => {
      if (warehouseOptions.some((each) => String(each.warehouseId) === current.warehouseId)) {
        return current;
      }
      const defect = plantId === null ? undefined : warehouseOptions.find((each) => each.isDefect);
      const next = defect === undefined ? '' : String(defect.warehouseId);

      return current.warehouseId === next
        ? current
        : { ...current, warehouseId: next, locationId: '' };
    });
  }, [plantId, warehouseOptions, warehouses.isLoading]);

  const warehouse =
    warehouseOptions.find((each) => String(each.warehouseId) === draft.warehouseId) ?? null;
  const location =
    locations.items.find((each) => String(each.locationId) === draft.locationId) ?? null;
  const total = totalQty(active);
  const totalText =
    total === null
      ? null
      : `${formatQty(total.qty)} ${lookupDisplayLabel(uoms, total.uomId)}`.trim();
  /* 반품 사유는 고르게 한다(사용자 결정 2026-12-09) — 코드 묶음이 빈 환경에서는 고를 것이 없어 묻지 않는다. */
  const needsReason = reasons.options.length > 0 && draft.reasonCode === '';

  /* 등록됨은 바닥 초록 줄이 말한다 — 같은 일을 토스트로 한 번 더 알리지 않는다. */
  const write = useReturnReceiptPost((created) => {
    if (warehouse !== null && location !== null) {
      setOutcome({
        receiptNo: created.goodsReceipt.goodsReceiptNo,
        lines: active,
        warehouse,
        locationCode: location.locationCode,
        totalText,
      });
    }
    setLines([]);
    setDraft((current) => ({ ...current, reasonCode: '', remarks: '' }));
  });

  const check = toCheck({
    isDirect: selection.kind === 'direct',
    isCancelled: head?.statusCode === SHIPMENT_STATUS_CANCELLED,
    lineCount: lines.length,
    activeLineCount: active.length,
    totalText,
    lineErrors: lines.flatMap((line, index) => {
      const reason = lineErrors[line.source.key];
      return reason === undefined ? [] : [{ lineNo: index + 1, reason }];
    }),
    warehouse:
      warehouse === null ? null : { code: warehouse.warehouseCode, isDefect: warehouse.isDefect },
    locationCode: location?.locationCode ?? null,
    needsReason,
    isSaving: write.isSaving,
    writeError: write.error,
  });

  const apply = (next: SearchFilters, nextPage = 1): void => {
    setSearchParams((current) => toAppliedSearchParams(current, next, nextPage));
  };

  const select = (next: Selection): void => {
    setSearchParams((current) => withSelection(current, next));
  };

  const deselectConfirm = useDeselectConfirm();

  const onSelectRow = (row: ShipmentRow): void => {
    select({ kind: 'shipment', shipmentId: row.shipmentId });
  };

  const onFindLot = (lotNo: string): void => {
    findLot.mutate(lotNo, {
      onSuccess: (lot) => {
        if (lot === null) {
          setLotMessage(t.lot.notFound(lotNo));
          return;
        }
        const added = addLineSource(lines, toLotLineSource(lot));
        if (added.duplicate !== null) {
          setLotMessage(t.lot.alreadyAdded(lot.lotNo));
          return;
        }
        setLines(added.drafts);
        setLotMessage(undefined);
      },
      onError: () => setLotMessage(t.lot.searchFailed),
    });
  };

  /* [반품 입고 등록] — 되돌릴 수 없는 쓰기라 확인 창이 한 번 묻는다. */
  const askSubmit = (): void => {
    if (check.canSubmit) setConfirmOpen(true);
  };

  const submit = (): void => {
    setConfirmOpen(false);
    if (!check.canSubmit || warehouse === null || location === null) return;
    if (active.length === 0) return;
    write.write(
      toGoodsReceiptBody({
        shipmentId: selectedShipmentId,
        warehouse,
        locationId: location.locationId,
        lines: active,
        draft,
        now: new Date(),
      }),
    );
  };

  /** 적용 여부를 모르는 저장에서 빠져나가는 길 — 다시 읽고 오류 표시를 지운다. 멱등 키는 훅이 지킨다. */
  const checkOutcome = (): void => {
    void queryClient.invalidateQueries({ queryKey: returnReceiptKeys.all });
    write.reset();
  };

  /** [입력 지우기] — 적은 수량 · 사유 · 비고를 비운다. 창고 · 위치는 다음 반품에도 같아 남긴다. */
  const clear = (): void => {
    setLines((current) => current.map((line) => ({ ...line, qtyText: '' })));
    setDraft((current) => ({ ...current, reasonCode: '', remarks: '' }));
    write.reset();
  };

  /** [이어서 등록] — 같은 원 출하(또는 원 출하 없이)로 한 번 더. 나눠 돌아오는 반품이다. */
  const registerAnother = (): void => {
    setOutcome(null);
    if (selectedShipmentId !== null && detailData?.shipmentId === selectedShipmentId) {
      setLines(toLineDrafts(toReturnLineSources(detailData)));
    }
  };

  const hasInput = hasLineInput(lines) || draft.reasonCode !== '' || draft.remarks.trim() !== '';
  /* 고른 출하를 풀거나 다른 길로 바꾸면 LOT 줄 수량 · 사유 · 비고가 비워진다 — 적은 값이 있으면 먼저 묻는다(#360). */
  const unselect = (): void => {
    deselectConfirm.request(hasInput, () => select({ kind: 'none' }));
  };

  return (
    <>
      <ProductStockShortcut />
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />
      {/*
       * 입고 관리와 같은 짜임(사용자 결정 2026-12-09 안 A) — 위 조회 상자, 왼쪽 원 출하 목록, 오른쪽 반품 입고.
       * 가운데 막대로 폭을 바꾸고, 제목 줄 단추로 배치([좌우 | 상하]) · 접기를 바꾼다.
       */}
      <BoardFrame
        splitKey="omf-mes:return-receipt:split"
        initialRatio={0.5}
        splitter={{
          label: t.board.splitter,
          collapseLabel: t.board.listCollapse,
          expandLabel: t.board.listExpand,
        }}
        above={{
          label: t.panes.filters,
          content: (
            <SearchPane
              applied={filters}
              defaults={initialFilters}
              customers={customers}
              isDirect={selection.kind === 'direct'}
              onApply={(next) => apply(next)}
              onReset={() =>
                setSearchParams((current) => toAppliedSearchParams(current, initialFilters, 1))
              }
              onDirect={() => {
                if (selection.kind === 'direct') unselect();
                else deselectConfirm.request(hasInput, () => select({ kind: 'direct' }));
              }}
            />
          ),
        }}
        list={{
          label: t.panes.list,
          count: list.data?.page.total,
          content: (
            <ShipmentList
              rows={rows}
              isLoading={list.isPending && listQuery !== null}
              error={
                list.isError ? (
                  <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
                ) : null
              }
              page={pageView}
              selectedShipmentId={selectedShipmentId}
              statusLookup={statusLookup}
              onSelect={onSelectRow}
              onUnselect={unselect}
              onChangePage={(nextPage) => apply(filters, nextPage)}
              pageSizes={LIST_PAGE_SIZES}
              /* 쪽 이동과 같다 — 첫 쪽부터 그 크기로 다시 받는다. */
              onChangePageSize={(nextSize) =>
                setSearchParams((current) => toAppliedSearchParams(current, filters, 1, nextSize))
              }
            />
          ),
        }}
        detail={{
          label: t.panes.receipt,
          scroll: false,
          openKey: selection.kind === 'none' ? null : selectionKey,
          content: (
            <ReceiptForm
              target={{
                selection,
                head,
                sourceWarehouse,
                isDetailPending: selectedShipmentId !== null && detail.isPending,
                detailError: detail.isError ? detail.error : null,
                onRetryDetail: () => void detail.refetch(),
              }}
              lotFind={{
                isSearching: findLot.isPending,
                message: lotMessage,
                onFind: onFindLot,
              }}
              lines={lines}
              lineErrors={lineErrors}
              draft={draft}
              fieldErrors={write.fieldErrors}
              reasons={reasons}
              warehouseOptions={warehouseOptions}
              warehouses={warehouses}
              locations={locations}
              uoms={uoms}
              statusLookup={statusLookup}
              items={items}
              check={check}
              writeError={write.error}
              isSaving={write.isSaving}
              canClear={hasInput}
              outcome={outcome}
              onChangeQty={(key, qtyText) =>
                setLines((current) => setLineQty(current, key, qtyText))
              }
              onRemoveLine={(key) => setLines((current) => removeLine(current, key))}
              onChangeDraft={(next) => {
                if (next.locationId !== draft.locationId)
                  write.clearFieldError('destinationLocationId');
                if (next.warehouseId !== draft.warehouseId) write.clearFieldError('warehouseId');
                if (next.reasonCode !== draft.reasonCode) write.clearFieldError('reasonCode');
                setDraft(next);
              }}
              onSubmit={askSubmit}
              onClear={clear}
              onCheckOutcome={checkOutcome}
              onAnother={registerAnother}
            />
          ),
        }}
      />
      {confirmOpen && check.canSubmit && warehouse !== null && location !== null && (
        <ConfirmDialog
          summary={{
            shipmentNo: selection.kind === 'shipment' ? (head?.shipmentNo ?? null) : null,
            lines: t.outcome.lines(active.length),
            total: totalText,
            destination: `${warehouse.warehouseCode} › ${location.locationCode}`,
            reason:
              reasons.options.find((option) => option.value === draft.reasonCode)?.label ?? null,
          }}
          onConfirm={submit}
          onClose={() => setConfirmOpen(false)}
        />
      )}
      {deselectConfirm.dialog}
    </>
  );
};
