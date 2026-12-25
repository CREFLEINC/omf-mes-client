import type { MaterialStock } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { formatQty } from '../../patterns/package-qty';
import { usePopIdentity } from '../../patterns/pop-identity';
import { POP_SCAN_ATTR } from '../../patterns/pop-scan-capture';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PuIcon, PuScreen, puCx, puToast } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { toApiError } from '../../patterns/request';
import { reprintResultView } from '../pop-label-history/reprint';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import {
  choosePrinter,
  rememberPrinterName,
  storedPrinterName,
} from '../pop-material-lot-label/printer-choice';
import {
  usePrinters,
  useReissueReasons,
  useShellSelectsPrinter,
} from '../pop-material-lot-label/queries';
import { shownNameOf } from '../pop-location-label/location-search';
import { ReprintReasonDialog } from '../pop-work-history/reprint-dialog';
import { formatTransactionAt } from '../stock-status/as-of';
import { materialStockState } from '../stock-status/material-stock';
import { FinishedItemField } from './finished-item-field';
import { StockGrid, type GridColumn } from './grid';
import {
  popStockKeys,
  resolveScan,
  useDetailBalances,
  useItemBalances,
  useLocations,
  useMaterialStocks,
  useQualityOptions,
  useUomCodes,
  useWarehouses,
  type Balance,
  type DetailQuery,
  type FinishedItem,
  type Location,
  type MaterialStatus,
} from './queries';
import { canReprintBalance, useStockReprint, type StockLabelLot } from './reprint';
import { usePaused } from './use-paused';
import './pc.css';

const t = messages.popStockInquiry;
const history = messages.popWorkHistory;
const material = messages.stockStatus.material;

const NO_PICKS: ReadonlySet<number> = new Set();
const ROW_PAUSE_MS = 120;
const QTY_PATTERN = /^[1-9]\d{0,8}$/;

type View = 'item' | 'location';

type Filter =
  | { kind: 'item'; itemId: number; label: string }
  | { kind: 'lot'; itemId: number; lotId: number; label: string }
  | { kind: 'location'; locationCode: string; label: string }
  | { kind: 'text'; q: string; label: string };

const MATERIAL_STATUSES: readonly (MaterialStatus | null)[] = [
  null,
  'NONE',
  'SHORT',
  'ENOUGH',
  'NOT_REQUIRED',
];

const orNone = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.none : value;

const qtyOrNone = (value: number | null): string => (value === null ? t.none : formatQty(value));

const qtyColumn = <Row,>(
  key: string,
  header: string,
  render: (row: Row) => ReactNode,
  width = 110,
): GridColumn<Row> => ({ key, header, width, align: 'end', render });

const requestQtyColumn = <
  Row extends { unpickedRequestQty?: number | null; availableQty: number },
>(): GridColumn<Row> =>
  qtyColumn('unpickedRequest', t.columns.unpickedRequest, (row) => {
    const requested = row.unpickedRequestQty ?? null;

    return (
      <span className={requested !== null && requested > row.availableQty ? 'psi-bad' : undefined}>
        {qtyOrNone(requested)}
      </span>
    );
  });

const noColumn = <Row,>(): GridColumn<Row> => ({
  key: 'no',
  header: t.columns.no,
  width: 52,
  align: 'center',
  render: (_row, index) => index + 1,
});

const isUnknownBom = (error: unknown): boolean => {
  const reason = toApiError(error);

  return (
    reason.kind === 'validation' && reason.errors.some((each) => each.field === 'finishedItemId')
  );
};

export const PcStockInquiry = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const identity = usePopIdentity();
  const workerNo = identity.workerNo;
  const warehouses = useWarehouses();
  const uomOf = useUomCodes();
  const qualities = useQualityOptions();
  const qualityOf = (code: string): string =>
    qualities.find((option) => option.code === code)?.name ?? code;
  const reprint = useStockReprint(workerNo, identity.plantId ?? null, (uomId) =>
    uomId === undefined ? null : uomOf(uomId) || null,
  );
  const [isReasonOpen, setReasonOpen] = useState(false);
  const reasons = useReissueReasons(isReasonOpen);

  const printers = usePrinters();
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(storedPrinterName);
  const headPrinter = choosePrinter(
    printers.data ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  ).printer;

  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const warehouseId = chosenWarehouseId ?? identity.warehouseId ?? null;
  const plantId =
    warehouses.data?.find((each) => each.warehouseId === warehouseId)?.plantId ??
    identity.plantId ??
    null;
  const [view, setView] = useState<View>('item');
  const [finished, setFinished] = useState<FinishedItem | null>(null);
  const [qtyText, setQtyText] = useState('1');
  const [productionQty, setProductionQty] = useState(1);
  const [materialStatus, setMaterialStatus] = useState<MaterialStatus | null>(null);
  const [quality, setQuality] = useState<string | null>(null);
  const [includeZero, setIncludeZero] = useState(false);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null);
  const [searchText, setSearchText] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const isMaterialMode = finished !== null;
  const itemFilterId = filter?.kind === 'item' || filter?.kind === 'lot' ? filter.itemId : null;
  const q = filter?.kind === 'text' ? filter.q : null;
  const shownQuality = isMaterialMode ? null : quality;

  const items = useItemBalances(
    view === 'item' && !isMaterialMode && warehouseId !== null
      ? { warehouseId, itemId: itemFilterId, q, qualityStatusCode: quality, includeZero }
      : null,
  );
  const materials = useMaterialStocks(
    finished !== null && warehouseId !== null && plantId !== null
      ? {
          plantId,
          warehouseId,
          finishedItemId: finished.itemId,
          productionQty,
          q,
          status: materialStatus,
        }
      : null,
  );
  const locations = useLocations(
    view === 'location' && warehouseId !== null
      ? { warehouseId, locationCode: filter?.kind === 'location' ? filter.locationCode : null }
      : null,
  );

  const list = view === 'location' ? locations : isMaterialMode ? materials : items;
  const rowIds = useMemo(
    () => [
      ...new Set(
        view === 'location'
          ? (locations.data?.items ?? []).map((row) => row.locationId)
          : ((isMaterialMode ? materials.data?.items : items.data?.items) ?? []).map(
              (row) => row.itemId,
            ),
      ),
    ],
    [view, isMaterialMode, locations.data, materials.data, items.data],
  );
  const onlyId = filter !== null && rowIds.length === 1 ? (rowIds[0] ?? null) : null;
  const openId = (view === 'location' ? selectedLocationId : selectedItemId) ?? onlyId;
  const settledId = usePaused(openId, ROW_PAUSE_MS);
  const isSettling = settledId !== openId;

  const detailQuery: DetailQuery | null =
    warehouseId === null || openId === null || isSettling
      ? null
      : view === 'item'
        ? { kind: 'item', warehouseId, qualityStatusCode: shownQuality, itemId: openId }
        : { kind: 'location', warehouseId, qualityStatusCode: shownQuality, locationId: openId };
  const detail = useDetailBalances(detailQuery);
  const highlightLotId = filter?.kind === 'lot' ? filter.lotId : null;

  const detailKey = detailQuery === null ? '' : JSON.stringify(detailQuery);
  const [picks, setPicks] = useState<{ key: string; ids: ReadonlySet<number> } | null>(null);
  const pickableLots = useMemo((): StockLabelLot[] => {
    const lots = new Map<number, StockLabelLot>();

    for (const row of detail.data?.items ?? []) {
      if (!canReprintBalance(row) || row.lotId === null || row.lotId === undefined) continue;
      if (lots.has(row.lotId)) continue;
      lots.set(row.lotId, {
        lotId: row.lotId,
        lotNo: row.lotNo ?? '',
        itemCode: row.itemCode ?? '',
        itemName: row.itemName ?? '',
      });
    }

    return [...lots.values()];
  }, [detail.data]);
  const picked: ReadonlySet<number> =
    picks !== null && picks.key === detailKey
      ? picks.ids
      : highlightLotId !== null && pickableLots.some((lot) => lot.lotId === highlightLotId)
        ? new Set([highlightLotId])
        : NO_PICKS;
  const chosenLots = pickableLots.filter((lot) => picked.has(lot.lotId));
  const isAllOn = pickableLots.length > 0 && pickableLots.every((lot) => picked.has(lot.lotId));
  const isBusy = reprint.isRunning;
  const canReprint = chosenLots.length > 0 && workerNo !== null && !isBusy;

  const setPicked = (ids: ReadonlySet<number>): void => {
    setPicks({ key: detailKey, ids });
  };

  const togglePick = (lotId: number): void => {
    const next = new Set(picked);

    if (next.has(lotId)) next.delete(lotId);
    else next.add(lotId);
    setPicked(next);
  };

  const startReprint = async (reasonCode: string): Promise<void> => {
    const results = await reprint.run(chosenLots, {
      reissueReasonCode: reasonCode,
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
    });

    if (results.length === 0) return;
    setPicked(NO_PICKS);

    const resultView = reprintResultView(results);

    puToast(resultView.text, resultView.tone);
  };

  const selectRow = (id: number | null): void => {
    if (view === 'location') setSelectedLocationId(id);
    else setSelectedItemId(id);
  };

  const resetPick = (): void => {
    setSelectedItemId(null);
    setSelectedLocationId(null);
  };

  const clearFilter = (): void => {
    setFilter(null);
    setSearchError(null);
    resetPick();
  };

  const changeFinished = (item: FinishedItem | null): void => {
    setFinished(item);
    setMaterialStatus(null);
    setView('item');
    clearFilter();
  };

  const applyQty = (): void => {
    if (QTY_PATTERN.test(qtyText)) setProductionQty(Number(qtyText));
    else setQtyText(String(productionQty));
  };

  const search = async (raw: string): Promise<void> => {
    const value = raw.trim();
    if (value === '') {
      void queryClient.invalidateQueries({ queryKey: popStockKeys.all });
      return;
    }
    setIsSearching(true);
    setSearchError(null);
    try {
      const found = await resolveScan(client, value, warehouseId);
      setSearchText('');
      resetPick();
      if (found.kind === 'location') {
        setFinished(null);
        setView('location');
        setFilter({
          kind: 'location',
          locationCode: found.locationCode,
          label: t.filter.location(found.locationCode),
        });
        setSelectedLocationId(found.locationId);
        return;
      }
      setView('item');
      if (found.kind === 'lot') {
        setFinished(null);
        setQuality(null);
        setFilter({
          kind: 'lot',
          itemId: found.itemId,
          lotId: found.lotId,
          label: t.filter.lot(found.lotNo),
        });
        setSelectedItemId(found.itemId);
        return;
      }
      if (found.kind === 'item' && !isMaterialMode) {
        setFilter({ kind: 'item', itemId: found.itemId, label: t.filter.item(found.itemCode) });
      } else {
        setFilter({ kind: 'text', q: value, label: t.filter.text(value) });
      }
      if (found.kind === 'item') setSelectedItemId(found.itemId);
    } catch {
      setSearchError(t.scan.failed);
    } finally {
      setIsSearching(false);
    }
  };

  const submit = (): void => {
    applyQty();
    if (!isSearching) void search(searchText);
  };

  const reset = (): void => {
    setChosenWarehouseId(null);
    setQtyText('1');
    setProductionQty(1);
    setQuality(null);
    setIncludeZero(false);
    setSearchText('');
    changeFinished(null);
  };

  const openReason = (): void => {
    if (canReprint) setReasonOpen(true);
  };

  const shortcuts = useRef({ submit, openReason });
  shortcuts.current = { submit, openReason };

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'F8' && event.key !== 'F9') return;
      if (event.repeat || document.querySelector('[role="dialog"]') !== null) return;
      event.preventDefault();
      if (event.key === 'F8') shortcuts.current.submit();
      else shortcuts.current.openReason();
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const loadMore = (query: {
    hasNextPage: boolean;
    isFetching: boolean;
    fetchNextPage: () => Promise<unknown>;
  }): void => {
    if (query.hasNextPage && !query.isFetching) void query.fetchNextPage();
  };

  const moveRow = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (event.nativeEvent.isComposing || event.target instanceof HTMLSelectElement) return;
    if (rowIds.length === 0) return;
    event.preventDefault();
    const now = openId === null ? -1 : rowIds.indexOf(openId);
    const next = event.key === 'ArrowDown' ? now + 1 : Math.max(now - 1, 0);

    if (next >= rowIds.length - 5) loadMore(list);
    selectRow(rowIds[Math.min(next, rowIds.length - 1)] ?? null);
  };

  const conditions = (
    <div className="psi-cond">
      <label className="psi-cell">
        {t.warehouse.label}
        <select
          className="psi-input psi-wh"
          value={warehouseId === null ? '' : String(warehouseId)}
          disabled={warehouses.isError}
          onChange={(event) => {
            setChosenWarehouseId(Number(event.target.value));
            clearFilter();
          }}
        >
          {warehouseId === null ? <option value="">{t.warehouse.placeholder}</option> : null}
          {(warehouses.data ?? []).map((warehouse) => (
            <option key={warehouse.warehouseId} value={String(warehouse.warehouseId)}>
              {`${warehouse.warehouseCode} ${warehouse.warehouseName}`}
            </option>
          ))}
        </select>
      </label>
      {identity.warehouseId == null ? null : (
        <div className="psi-cell">
          {t.finished.label}
          <FinishedItemField value={finished} plantId={plantId} onChange={changeFinished} />
        </div>
      )}
      {isMaterialMode ? (
        <label className="psi-cell">
          {t.finished.productionQty}
          <input
            type="text"
            inputMode="numeric"
            className="psi-input psi-qty"
            value={qtyText}
            onChange={(event) => {
              setQtyText(event.target.value.replace(/\D/g, ''));
            }}
            onBlur={applyQty}
            onKeyDown={(event) => {
              if (event.key === 'Enter') applyQty();
            }}
          />
        </label>
      ) : (
        <>
          <label className="psi-cell">
            {t.lotStatus.label}
            <select
              className="psi-input psi-state"
              value={quality ?? ''}
              onChange={(event) => {
                setQuality(event.target.value === '' ? null : event.target.value);
              }}
            >
              <option value="">{t.lotStatus.all}</option>
              {qualities.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
          <label className={puCx('psi-cell', view === 'location' && 'is-off')}>
            <input
              type="checkbox"
              className="psi-check"
              checked={includeZero}
              disabled={view === 'location'}
              onChange={(event) => {
                setIncludeZero(event.target.checked);
              }}
            />
            {t.includeZero}
          </label>
        </>
      )}
      <label className="psi-cell is-search">
        {t.search.label}
        <input
          {...{ [POP_SCAN_ATTR]: '' }}
          type="text"
          className="psi-input"
          autoComplete="off"
          autoFocus
          placeholder={t.search.placeholder}
          value={searchText}
          onChange={(event) => {
            setSearchText(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit();
          }}
        />
      </label>
      <div className="psi-tools">
        <button type="button" className="psi-btn" onClick={reset}>
          {t.search.reset}
        </button>
        <button
          type="button"
          className="psi-btn is-primary"
          aria-keyshortcuts="F8"
          disabled={isSearching}
          onClick={submit}
        >
          {t.search.submit}
          <kbd>F8</kbd>
        </button>
      </div>
    </div>
  );

  const failed = (title: string, retry: () => void): ReactNode => (
    <>
      <span role="alert">{title}</span>
      <button type="button" className="psi-btn" onClick={retry}>
        {t.retry}
      </button>
    </>
  );

  const itemColumns: GridColumn<Balance>[] = [
    noColumn(),
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: 190,
      title: (row) => row.itemCode,
      render: (row) => row.itemCode,
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      title: (row) => row.itemName,
      render: (row) => row.itemName,
    },
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 220,
      title: (row) => row.itemSpec,
      render: (row) => orNone(row.itemSpec),
    },
    {
      key: 'uom',
      header: t.columns.uom,
      width: 64,
      align: 'center',
      render: (row) => uomOf(row.uomId),
    },
    qtyColumn('onHand', t.itemTable.onHand, (row) => formatQty(row.onHandQty)),
    qtyColumn('available', t.itemTable.available, (row) => formatQty(row.availableQty)),
    requestQtyColumn(),
    qtyColumn('blocked', t.itemTable.blocked, (row) => (
      <span className={row.blockedQty > 0 ? 'psi-warn' : undefined}>
        {formatQty(row.blockedQty)}
      </span>
    )),
    qtyColumn('inTransit', t.itemTable.inTransit, (row) => formatQty(row.inTransitQty ?? 0)),
    {
      key: 'lastTransactionAt',
      header: t.columns.lastTransactionAt,
      width: 150,
      align: 'center',
      render: (row) => formatTransactionAt(row.lastTransactionAt ?? null) ?? t.none,
    },
  ];

  const materialColumns: GridColumn<MaterialStock>[] = [
    noColumn(),
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: 190,
      title: (row) => row.itemCode,
      render: (row) => row.itemCode,
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      title: (row) => row.itemName,
      render: (row) => row.itemName,
    },
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 220,
      title: (row) => row.itemSpec,
      render: (row) => orNone(row.itemSpec),
    },
    {
      key: 'uom',
      header: t.columns.uom,
      width: 64,
      align: 'center',
      render: (row) => row.uomCode,
    },
    qtyColumn(
      'unitRequired',
      material.table.unitRequiredQty,
      (row) => qtyOrNone(row.unitRequiredQty),
      150,
    ),
    qtyColumn('required', material.table.requiredQty, (row) => qtyOrNone(row.requiredQty)),
    qtyColumn('onHand', t.itemTable.onHand, (row) => formatQty(row.onHandQty)),
    qtyColumn('available', t.itemTable.available, (row) => formatQty(row.availableQty)),
    requestQtyColumn(),
    qtyColumn('shortage', material.table.shortageQty, (row) => (
      <span className={(row.shortageQty ?? 0) > 0 ? 'psi-bad' : undefined}>
        {qtyOrNone(row.shortageQty)}
      </span>
    )),
    qtyColumn('openPurchase', material.table.openPurchaseQty, (row) =>
      qtyOrNone(row.openPurchaseQty),
    ),
    {
      key: 'status',
      header: material.table.status,
      width: 110,
      render: (row) => {
        const state = materialStockState(row, true);

        return (
          <span
            className={state === 'none' ? 'psi-bad' : state === 'short' ? 'psi-warn' : undefined}
          >
            {material.status[state]}
          </span>
        );
      },
    },
  ];

  const locationColumns: GridColumn<Location>[] = [
    noColumn(),
    {
      key: 'code',
      header: t.locationTable.locationCode,
      width: 420,
      title: (row) => row.locationCode,
      render: (row) => row.locationCode,
    },
    {
      key: 'name',
      header: t.columns.locationAlias,
      title: (row) => shownNameOf(row),
      render: (row) => orNone(shownNameOf(row)),
    },
  ];

  const emptyText =
    warehouseId === null
      ? t.empty.awaitingWarehouse
      : q !== null
        ? t.scan.notFound(q)
        : view === 'location'
          ? t.empty.locations
          : isMaterialMode
            ? t.empty.materials
            : t.empty.items;

  const listEmpty: ReactNode = !list.isError
    ? emptyText
    : isMaterialMode && isUnknownBom(list.error)
      ? t.empty.noBom
      : failed(t.loadFailed, () => void list.refetch());

  const isListLoading = warehouseId !== null && list.isPending;
  const listProps = {
    revealKey: openId,
    isLoading: isListLoading,
    onNearEnd: () => {
      loadMore(list);
    },
    empty: listEmpty,
  };

  const listGrid =
    view === 'location' ? (
      <StockGrid
        key={`location-${String(warehouseId)}`}
        {...listProps}
        label={t.locationTable.label}
        columns={locationColumns}
        rows={locations.data?.items ?? []}
        rowKey={(row) => String(row.locationId)}
        isCurrent={(row) => row.locationId === openId}
        onRowClick={(row) => {
          selectRow(row.locationId);
        }}
      />
    ) : isMaterialMode ? (
      <StockGrid
        key={`material-${String(warehouseId)}-${String(finished.itemId)}`}
        {...listProps}
        label={t.materialTable}
        columns={materialColumns}
        rows={materials.data?.items ?? []}
        rowKey={(row) => String(row.itemId)}
        isCurrent={(row) => row.itemId === openId}
        onRowClick={(row) => {
          selectRow(row.itemId);
        }}
      />
    ) : (
      <StockGrid
        key={`item-${String(warehouseId)}`}
        {...listProps}
        label={t.itemTable.label}
        columns={itemColumns}
        rows={items.data?.items ?? []}
        rowKey={(row) =>
          `${String(row.itemId)}-${row.ownershipTypeCode}-${String(row.ownerPartnerId)}`
        }
        isCurrent={(row) => row.itemId === openId}
        onRowClick={(row) => {
          selectRow(row.itemId);
        }}
      />
    );

  const statusChoice = (status: MaterialStatus | null) => {
    const counts = materials.data?.counts;

    switch (status) {
      case 'NONE':
        return { label: material.status.none, count: counts?.none ?? 0 };
      case 'SHORT':
        return { label: material.status.short, count: counts?.short ?? 0 };
      case 'ENOUGH':
        return { label: material.status.enough, count: counts?.enough ?? 0 };
      case 'NOT_REQUIRED':
        return { label: material.status.notRequired, count: counts?.notRequired ?? 0 };
      default:
        return { label: material.status.all, count: counts?.all ?? 0 };
    }
  };

  const listSection = (
    <section className="psi-section">
      <div className="psi-head">
        <h2>
          {view === 'location'
            ? t.locationTable.label
            : isMaterialMode
              ? t.materialTable
              : t.itemTable.label}
        </h2>
        <div className="psi-choices" role="group" aria-label={t.views.label}>
          {(['item', 'location'] as const).map((each) => (
            <button
              key={each}
              type="button"
              aria-pressed={view === each}
              onClick={() => {
                if (each === 'location') setFinished(null);
                setView(each);
                clearFilter();
              }}
            >
              {t.views[each]}
            </button>
          ))}
        </div>
        {isMaterialMode && materials.data !== undefined ? (
          <div className="psi-choices" role="group" aria-label={material.statusLabel}>
            {MATERIAL_STATUSES.map((status) => {
              const { label, count } = statusChoice(status);
              if (status === 'NOT_REQUIRED' && count === 0 && materialStatus !== status) {
                return null;
              }

              return (
                <button
                  key={status ?? 'ALL'}
                  type="button"
                  aria-pressed={materialStatus === status}
                  onClick={() => {
                    setMaterialStatus(status);
                    resetPick();
                  }}
                >
                  {material.statusCount(label, count)}
                </button>
              );
            })}
          </div>
        ) : null}
        {filter === null ? null : (
          <button
            type="button"
            className="psi-filter"
            aria-label={`${filter.label} ${t.filter.clear}`}
            onClick={clearFilter}
          >
            <span>{filter.label}</span>
            <PuIcon name="x" />
          </button>
        )}
        {searchError !== null ? (
          <span className="psi-note is-error" role="alert">
            {searchError}
          </span>
        ) : list.data === undefined ? null : (
          <span className="psi-note">
            {view === 'location'
              ? t.counts.locations(list.data.total)
              : t.counts.items(list.data.total)}
          </span>
        )}
        {isMaterialMode && materials.data?.producibleQty != null ? (
          <span className="psi-note">{material.producible(materials.data.producibleQty)}</span>
        ) : null}
      </div>
      {listGrid}
    </section>
  );

  const pickColumn: GridColumn<Balance> = {
    key: 'pick',
    header: (
      <input
        type="checkbox"
        className="psi-check"
        aria-label={t.detail.selectAll}
        checked={isAllOn}
        disabled={isBusy || pickableLots.length === 0}
        onChange={() => {
          setPicked(isAllOn ? NO_PICKS : new Set(pickableLots.map((lot) => lot.lotId)));
        }}
      />
    ),
    width: 40,
    align: 'center',
    render: (row) => {
      const lotId = row.lotId ?? null;
      if (lotId === null || !canReprintBalance(row)) return null;

      return (
        <input
          type="checkbox"
          className="psi-check"
          aria-label={t.detail.select(row.lotNo ?? '')}
          checked={picked.has(lotId)}
          disabled={isBusy}
          onClick={(event) => {
            event.stopPropagation();
          }}
          onChange={() => {
            togglePick(lotId);
          }}
        />
      );
    },
  };

  const detailColumns: GridColumn<Balance>[] = [
    pickColumn,
    noColumn(),
    ...(view === 'location'
      ? [itemColumns[1], itemColumns[2]].filter((column) => column !== undefined)
      : []),
    {
      key: 'lotNo',
      header: t.detail.lotNo,
      width: 370,
      title: (row) => row.lotNo,
      render: (row) => row.lotNo ?? t.detail.noLot,
    },
    ...(view === 'item'
      ? [
          {
            key: 'locationCode',
            header: t.locationTable.locationCode,
            width: 220,
            title: (row: Balance) => row.locationCode,
            render: (row: Balance) => orNone(row.locationCode),
          },
          {
            key: 'locationAlias',
            header: t.columns.locationAlias,
            title: (row: Balance) => row.locationAliasName,
            render: (row: Balance) => orNone(row.locationAliasName),
          },
        ]
      : []),
    {
      key: 'uom',
      header: t.columns.uom,
      width: 64,
      align: 'center',
      render: (row) => uomOf(row.uomId),
    },
    qtyColumn('onHand', t.detail.onHand, (row) => formatQty(row.onHandQty)),
    qtyColumn('available', t.columns.available, (row) => formatQty(row.availableQty)),
    {
      key: 'quality',
      header: t.detail.quality,
      width: 120,
      render: (row) => {
        const code = row.qualityStatusCode ?? null;
        if (code === null) return t.none;

        return (
          <span
            className={
              code === 'DEFECTIVE' || code === 'SCRAPPED'
                ? 'psi-bad'
                : code === 'NORMAL'
                  ? undefined
                  : 'psi-warn'
            }
          >
            {qualityOf(code)}
          </span>
        );
      },
    },
    {
      key: 'lotCreatedAt',
      header: t.detail.lotCreatedAt,
      width: 150,
      align: 'center',
      render: (row) => formatTransactionAt(row.lotCreatedAt ?? null) ?? t.none,
    },
    {
      key: 'lastTransactionAt',
      header: t.columns.lastTransactionAt,
      width: 150,
      align: 'center',
      render: (row) => formatTransactionAt(row.lastTransactionAt ?? null) ?? t.none,
    },
  ];

  const openName = ((): string | null => {
    if (openId === null) return null;
    if (view === 'location') {
      const row = locations.data?.items.find((each) => each.locationId === openId);
      const name = row === undefined ? null : shownNameOf(row);

      return row === undefined
        ? null
        : name === null
          ? row.locationCode
          : `${name} (${row.locationCode})`;
    }
    const row = (isMaterialMode ? materials.data?.items : items.data?.items)?.find(
      (each) => each.itemId === openId,
    );

    return row === undefined ? null : `${row.itemCode ?? ''} ${row.itemName ?? ''}`.trim();
  })();

  const detailEmpty: ReactNode = detail.isError
    ? failed(t.loadFailed, () => void detail.refetch())
    : openId === null
      ? view === 'item'
        ? t.empty.awaitingItem
        : t.empty.awaitingLocation
      : view === 'item'
        ? t.empty.itemDetail
        : t.empty.locationDetail;

  const detailSection = (
    <section className="psi-section">
      <div className="psi-head">
        <h2>{t.detail.label}</h2>
        {openName === null ? null : <span className="psi-note">{openName}</span>}
        {detail.data?.summary === undefined ? null : (
          <span className="psi-note">{t.counts.lots(detail.data.summary.lotCount)}</span>
        )}
        <div className="psi-tools">
          <span className="psi-note" role="status">
            {reprint.progress !== null
              ? history.bar.running(reprint.progress.done + 1, reprint.progress.total)
              : workerNo === null
                ? t.bar.worker
                : chosenLots.length === 0
                  ? null
                  : t.counts.picked(chosenLots.length)}
          </span>
          {chosenLots.length === 0 ? null : (
            <button
              type="button"
              className="psi-btn"
              disabled={isBusy}
              onClick={() => {
                setPicked(NO_PICKS);
              }}
            >
              {t.bar.clear}
            </button>
          )}
          <button
            type="button"
            className="psi-btn"
            aria-keyshortcuts="F9"
            disabled={!canReprint}
            onClick={openReason}
          >
            {history.bar.reprint}
            <kbd>F9</kbd>
          </button>
        </div>
      </div>
      <StockGrid
        key={detailKey}
        label={t.detail.label}
        columns={detailColumns}
        rows={detail.data?.items ?? []}
        rowKey={(row) =>
          `${String(row.itemId)}-${String(row.lotId)}-${String(row.locationId)}-${row.ownershipTypeCode}-${String(row.qualityStatusCode)}-${String(row.inventoryStatusCode)}`
        }
        isCurrent={(row) => highlightLotId !== null && row.lotId === highlightLotId}
        revealKey={highlightLotId}
        rowClass={(row) =>
          !canReprintBalance(row) ? 'is-fixed' : picked.has(row.lotId ?? Number.NaN) && 'is-picked'
        }
        isLoading={openId !== null && (isSettling || detail.isPending)}
        onRowClick={(row) => {
          if (!isBusy && canReprintBalance(row) && row.lotId != null) togglePick(row.lotId);
        }}
        onNearEnd={() => {
          loadMore(detail);
        }}
        empty={detailEmpty}
      />
    </section>
  );

  return (
    <main
      className="pop-ui pu-wh psi-screen"
      aria-label={t.title}
      onKeyDown={isReasonOpen ? undefined : moveRow}
    >
      <h1 className="psi-title">{t.title}</h1>
      <PopTopPrinter>
        <PrinterChip
          printers={printers.data}
          selected={headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isBusy}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={(name) => {
            setPickedPrinter(name);
            rememberPrinterName(name);
          }}
        />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="psi-body">
        {conditions}
        {listSection}
        {detailSection}
      </PuScreen>

      {isReasonOpen ? (
        <ReprintReasonDialog
          reasons={reasons}
          target={t.bar.target(chosenLots.length)}
          printerName={headPrinter?.printerName ?? null}
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonOpen(false);
            void startReprint(code);
          }}
        />
      ) : null}
    </main>
  );
};
