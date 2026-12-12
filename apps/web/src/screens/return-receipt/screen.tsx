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

  const selectionKey = selectionKeyOf(selection);
  useEffect(() => {
    setLines([]);
    setLotMessage(undefined);
    setOutcome(null);
    setConfirmOpen(false);
    setDraft((current) => ({ ...current, reasonCode: '', remarks: '' }));
  }, [selectionKey]);

  const detailData = detail.data;
  useEffect(() => {
    if (selectedShipmentId !== null && detailData?.shipmentId === selectedShipmentId) {
      setLines(toLineDrafts(toReturnLineSources(detailData)));
    }
  }, [detailData, selectedShipmentId]);

  const items = useItemNames(lines.map((line) => line.source.itemId));

  const lineErrors = useMemo(() => validateLines(lines), [lines]);
  const active = useMemo(() => activeLines(lines), [lines]);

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
  const needsReason = reasons.options.length > 0 && draft.reasonCode === '';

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

  const checkOutcome = (): void => {
    void queryClient.invalidateQueries({ queryKey: returnReceiptKeys.all });
    write.reset();
  };

  const clear = (): void => {
    setLines((current) => current.map((line) => ({ ...line, qtyText: '' })));
    setDraft((current) => ({ ...current, reasonCode: '', remarks: '' }));
    write.reset();
  };

  const registerAnother = (): void => {
    setOutcome(null);
    if (selectedShipmentId !== null && detailData?.shipmentId === selectedShipmentId) {
      setLines(toLineDrafts(toReturnLineSources(detailData)));
    }
  };

  const hasInput = hasLineInput(lines) || draft.reasonCode !== '' || draft.remarks.trim() !== '';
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
