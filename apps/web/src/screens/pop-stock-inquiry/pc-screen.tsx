import type { MaterialStock } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';

import { locationMarkerLabel } from '../../patterns/location-label';
import { useApiClient } from '../../patterns/api-context';
import { formatQty } from '../../patterns/package-qty';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  PcGrid,
  PcPageNav,
  PcSection,
  PcSelect,
  pcMidColumn,
  pcTextColumn,
  usePaused,
  rowsBefore,
  usePcPage,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
  type PcSort,
  PcSplit,
} from '../../patterns/pop-pc';
import { useLatestScan } from '../../patterns/pop-latest-scan';
import { scanFailureText } from '../../patterns/pop-scan-timeout';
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
import { WHOLE_WAREHOUSE, ZoneTree } from '../pop-location-label/zone-tree';
import { ReprintReasonDialog } from '../pop-work-history/reprint-dialog';
import { formatTransactionAt } from '../stock-status/as-of';
import type { StockStatusChoice } from '../stock-status/filters';
import {
  afterRequestQty,
  inStockCount,
  materialStockState,
  requestShortageQty,
} from '../stock-status/material-stock';
import { ItemField } from './item-field';
import { LabelPreviewDialog } from './label-preview-dialog';
import { LotHistoryDialog, LotHistoryLink, type LotBalance } from './lot-history';
import { PcStockMovement } from './movement-screen';
import { StockViewChoices, WarehouseField, type StockView } from './pc-parts';
import {
  balancePlaceOf,
  popStockKeys,
  resolveScan,
  useDetailBalancePage,
  useItemBalancePage,
  useMaterialStocks,
  useQualityOptions,
  useUomCodes,
  useWarehouses,
  type Balance,
  type BalanceSortField,
  type DetailQuery,
  type ItemOption,
  type MaterialSortField,
} from './queries';
import { canReprintBalance, useStockReprint, type StockLabelLot } from './reprint';
import type { UnitPeriod } from '../pop-work-history/period';
import { LOCATION_STOCKS, useStockLocations, type LocationStockRow } from './use-stock-locations';
import { PeriodField } from '../pop-work-history/period-field';

const tp = messages.popWorkHistory.period;

const t = messages.popStockInquiry;
const history = messages.popWorkHistory;
const material = messages.stockStatus.material;
const place = messages.popLocationLabel;

const balanceKeyOf = (row: Balance): string =>
  `${String(row.itemId)}-${String(row.lotId)}-${String(row.locationId)}-${row.ownershipTypeCode}-${String(row.qualityStatusCode)}-${String(row.inventoryStatusCode)}`;

const NO_PICKS: ReadonlyMap<number, StockLabelLot> = new Map();
const ROW_PAUSE_MS = 120;

type Filter =
  | { kind: 'item'; itemId: number; label: string }
  | { kind: 'lot'; itemId: number; lotId: number; label: string }
  | { kind: 'location'; locationCode: string; label: string }
  | { kind: 'text'; q: string; label: string };

const MATERIAL_STATUSES: readonly (StockStatusChoice | null)[] = [
  null,
  'ENOUGH',
  'NONE',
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
): PcColumn<Row> => ({ key, header, width, align: 'end', render });

const sortable = <Row, Field extends string>(
  column: PcColumn<Row>,
  field: Field,
  first: PcSort<Field>['direction'] = 'desc',
): PcColumn<Row, Field> => ({ ...column, sort: { field, first } });

const sortParam = <Field extends string>(sort: PcSort<Field> | null) =>
  sort === null ? null : (`${sort.field},${sort.direction}` as const);

const requestQtyColumn = <
  Row extends { unpickedRequestQty?: number | null; availableQty: number },
>(): PcColumn<Row> =>
  qtyColumn('unpickedRequest', t.columns.unpickedRequest, (row) =>
    qtyOrNone(row.unpickedRequestQty ?? null),
  );

const afterRequestColumn = <
  Row extends { unpickedRequestQty?: number | null; availableQty: number },
>(): PcColumn<Row> =>
  qtyColumn('afterRequest', material.table.afterRequestQty, (row) =>
    qtyOrNone(afterRequestQty(row)),
  );

const requestShortageColumn = <
  Row extends { unpickedRequestQty?: number | null; availableQty: number },
>(): PcColumn<Row> =>
  qtyColumn('requestShortage', material.table.shortageQty, (row) => {
    const shortage = requestShortageQty(row);

    return (
      <span className={shortage !== null && shortage > 0 ? 'psi-bad' : undefined}>
        {qtyOrNone(shortage)}
      </span>
    );
  });

const noColumn = <Row,>(before = 0): PcColumn<Row> => ({
  key: 'no',
  header: t.columns.no,
  width: 52,
  align: 'center',
  render: (_row, index) => before + index + 1,
});

const isUnknownBom = (error: unknown): boolean => {
  const reason = toApiError(error);

  return (
    reason.kind === 'validation' && reason.errors.some((each) => each.field === 'finishedItemId')
  );
};

export const PcStockInquiry = () => {
  const [view, setView] = useState<StockView>('item');
  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const shared = { chosenWarehouseId, onWarehouse: setChosenWarehouseId, onView: setView };

  return view === 'movement' ? (
    <PcStockMovement {...shared} />
  ) : (
    <PcStockBalances view={view} {...shared} />
  );
};

const PcStockBalances = ({
  view,
  chosenWarehouseId,
  onWarehouse,
  onView: setView,
}: {
  view: Exclude<StockView, 'movement'>;
  chosenWarehouseId: number | null;
  onWarehouse: (id: number | null) => void;
  onView: (view: StockView) => void;
}) => {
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
  const [previewLot, setPreviewLot] = useState<StockLabelLot | null>(null);
  const [historyLot, setHistoryLot] = useState<LotBalance | null>(null);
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
  const shellPrinterName = isPrinterSelectable ? (headPrinter?.printerName ?? null) : null;

  const warehouseId = chosenWarehouseId ?? identity.warehouseId ?? null;
  const plantId =
    warehouses.data?.find((each) => each.warehouseId === warehouseId)?.plantId ??
    identity.plantId ??
    null;
  const [finished, setFinished] = useState<ItemOption | null>(null);
  const [materialStatus, setMaterialStatus] = useState<StockStatusChoice | null>(null);
  const [quality, setQuality] = useState<string | null>(null);
  const [includeZero, setIncludeZero] = useState(false);
  const [dates, setDates] = useState<UnitPeriod | null>(null);
  const [itemSort, setItemSort] = useState<PcSort<BalanceSortField> | null>(null);
  const [materialSort, setMaterialSort] = useState<PcSort<MaterialSortField> | null>(null);
  const [lotSort, setLotSort] = useState<PcSort<BalanceSortField> | null>(null);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [locationCursor, setLocationCursor] = useState<number | null>(null);
  const [searchText, setSearchText] = useState('');
  const [searchError, setSearchError] = useState<string | null>(null);
  const scanning = useLatestScan();

  const isMaterialMode = finished !== null;
  const itemFilterId = filter?.kind === 'item' || filter?.kind === 'lot' ? filter.itemId : null;
  const q = filter?.kind === 'text' ? filter.q : null;
  const shownQuality = isMaterialMode ? null : quality;

  const itemQuery =
    view === 'item' && !isMaterialMode && warehouseId !== null
      ? {
          warehouseId,
          itemId: itemFilterId,
          q,
          qualityStatusCode: quality,
          includeZero,
          movedIn: dates,
        }
      : null;
  const itemPage = usePcPage([itemQuery, itemSort], () => {
    setSelectedItemId(null);
  });
  const items = useItemBalancePage(itemQuery, sortParam(itemSort), itemPage);
  const itemRows = items.data?.items ?? [];
  const materialQuery =
    finished !== null && warehouseId !== null && plantId !== null
      ? {
          plantId,
          warehouseId,
          finishedItemId: finished.itemId,
          q,
          status: materialStatus,
        }
      : null;
  const materialPage = usePcPage([materialQuery, materialSort], () => {
    setSelectedItemId(null);
  });
  const materials = useMaterialStocks(materialQuery, sortParam(materialSort), materialPage);
  const locations = useStockLocations({
    warehouseId: view === 'location' ? warehouseId : null,
    qualityStatusCode: quality,
    text: filter?.kind === 'location' ? filter.locationCode : null,
    onPageChange: () => {
      setLocationCursor(null);
    },
  });

  const list = isMaterialMode ? materials : items;
  const listPage = isMaterialMode ? materialPage : itemPage;
  const materialRows = materials.data?.items ?? [];
  const rowIds = [
    ...new Set(
      view === 'location'
        ? locations.rows.map((_row, index) => index)
        : (isMaterialMode ? materialRows : itemRows).map((row) => row.itemId),
    ),
  ];
  const isOnlyRow = rowIds.length === 1 && listPage.page === 1;
  const onlyId = filter !== null && isOnlyRow ? (rowIds[0] ?? null) : null;
  const openId = view === 'location' ? locationCursor : (selectedItemId ?? onlyId);
  const settledId = usePaused(openId, ROW_PAUSE_MS);
  const isSettling = settledId !== openId;

  const detailQuery: DetailQuery | null =
    view === 'location' || warehouseId === null || openId === null || isSettling
      ? null
      : { kind: 'item', warehouseId, qualityStatusCode: shownQuality, itemId: openId };
  const detailPage = usePcPage([detailQuery, lotSort]);
  const detail = useDetailBalancePage(detailQuery, sortParam(lotSort), detailPage);
  const highlightLotId = filter?.kind === 'lot' ? filter.lotId : null;

  const detailKey =
    view === 'location'
      ? JSON.stringify([warehouseId, quality, locations.scope, locations.choice, filter?.label])
      : detailQuery === null
        ? ''
        : JSON.stringify(detailQuery);
  const [picks, setPicks] = useState<{
    key: string;
    lots: ReadonlyMap<number, StockLabelLot>;
  } | null>(null);
  const pickableLots = useMemo((): StockLabelLot[] => {
    const lots = new Map<number, StockLabelLot>();

    const rows =
      view === 'location' ? locations.rows.map(({ stock }) => stock) : (detail.data?.items ?? []);

    for (const row of rows) {
      if (row === null || !canReprintBalance(row) || row.lotId === null || row.lotId === undefined)
        continue;
      if (lots.has(row.lotId)) continue;
      lots.set(row.lotId, {
        lotId: row.lotId,
        lotNo: row.lotNo ?? '',
        itemCode: row.itemCode ?? '',
        itemName: row.itemName ?? '',
      });
    }

    return [...lots.values()];
  }, [view, locations.rows, detail.data]);
  const picked: ReadonlyMap<number, StockLabelLot> =
    picks !== null && picks.key === detailKey
      ? picks.lots
      : new Map(
          pickableLots.filter((lot) => lot.lotId === highlightLotId).map((lot) => [lot.lotId, lot]),
        );
  const chosenLots = [...picked.values()];
  const isAllOn = pickableLots.length > 0 && pickableLots.every((lot) => picked.has(lot.lotId));
  const isPickAllOff =
    pickableLots.length === 0 ||
    (view === 'location' && locations.scope === WHOLE_WAREHOUSE && filter === null);
  const isBusy = reprint.isRunning;
  const canReprint = chosenLots.length > 0 && workerNo !== null && !isBusy;

  const setPicked = (lots: ReadonlyMap<number, StockLabelLot>): void => {
    setPicks({ key: detailKey, lots });
  };

  const pickLots = (lots: readonly StockLabelLot[], isOn: boolean): void => {
    const next = new Map(picked);

    for (const lot of lots) {
      if (isOn) next.set(lot.lotId, lot);
      else next.delete(lot.lotId);
    }
    setPicked(next);
  };

  const togglePick = (lotId: number): void => {
    pickLots(
      pickableLots.filter((lot) => lot.lotId === lotId),
      !picked.has(lotId),
    );
  };

  const startReprint = async (reasonCode: string): Promise<void> => {
    const results = await reprint.run(chosenLots, {
      reissueReasonCode: reasonCode,
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName,
    });

    if (results.length === 0) return;
    setPicked(NO_PICKS);

    const resultView = reprintResultView(results);

    puToast(resultView.text, resultView.tone);
  };

  const selectRow = (id: number | null): void => {
    if (view === 'location') setLocationCursor(id);
    else setSelectedItemId(id);
  };

  const resetPick = (): void => {
    setSelectedItemId(null);
    setLocationCursor(null);
  };

  const clearFilter = (): void => {
    setFilter(null);
    setSearchError(null);
    locations.restart();
    resetPick();
  };

  const changeFinished = (item: ItemOption | null): void => {
    setFinished(item);
    setMaterialStatus(null);
    setView('item');
    clearFilter();
  };

  const search = async (raw: string): Promise<void> => {
    const value = raw.trim();
    if (value === '') {
      if (!scanning.isLooking) {
        void queryClient.invalidateQueries({ queryKey: popStockKeys.all });
      }
      return;
    }
    setSearchText('');
    setSearchError(null);
    const result = await scanning.look(async (signal) => {
      const match = await resolveScan(client, value, warehouseId, signal);

      return {
        found: match,
        isLocationText:
          view === 'location' && match.kind === 'none' && (await locations.hasLocation(value)),
      };
    });
    if (result.kind === 'stale') return;
    if (result.kind === 'failed') {
      setSearchError(scanFailureText(result.cause, t.scan.failed));
      return;
    }
    const { found, isLocationText } = result.value;
    resetPick();
    if (isLocationText) {
      locations.restart();
      setFilter({ kind: 'location', locationCode: value, label: t.filter.text(value) });
      return;
    }
    if (found.kind === 'location') {
      locations.restart();
      locations.changeChoice('all');
      setFinished(null);
      setView('location');
      setFilter({
        kind: 'location',
        locationCode: found.locationCode,
        label: t.filter.location(found.name),
      });
      return;
    }
    setView('item');
    if (found.kind !== 'none') setDates(null);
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
  };

  const submit = (): void => {
    void search(searchText);
  };

  const reset = (): void => {
    onWarehouse(null);
    setQuality(null);
    setIncludeZero(false);
    setDates(null);
    setItemSort(null);
    setMaterialSort(null);
    setLotSort(null);
    locations.changeChoice('all');
    setSearchText('');
    changeFinished(null);
    itemPage.onPage(1);
    detailPage.onPage(1);
    locations.page.onPage(1);
  };

  const openReason = (): void => {
    if (canReprint) setReasonOpen(true);
  };

  usePcShortcuts({ F8: submit, F9: openReason });

  usePcRowKeys({
    ids: rowIds,
    current: openId,
    onMove: selectRow,
    ...(view === 'location'
      ? {
          onToggle: (index: number) => {
            pickRow(locations.rows[index]?.stock ?? null);
          },
        }
      : {}),
  });

  const hasPeriod = view === 'item' && !isMaterialMode;

  const conditions = (
    <div className="psi-cond">
      <StockViewChoices
        value={view}
        onChange={(next) => {
          if (next !== 'item') setFinished(null);
          setView(next);
          clearFilter();
        }}
      />
      <WarehouseField
        value={warehouseId}
        warehouses={warehouses}
        onChange={(id) => {
          onWarehouse(id);
          clearFilter();
        }}
      />
      {identity.warehouseId == null ? null : (
        <div className="psi-cell">
          {t.finished.label}
          <ItemField kind="finished" value={finished} plantId={plantId} onChange={changeFinished} />
        </div>
      )}
      {isMaterialMode ? null : (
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
          {view === 'location' ? (
            <PcSelect
              label={t.locationTable.stock}
              value={locations.choice}
              options={LOCATION_STOCKS.map((value) => ({
                value,
                text: t.locationTable.stocks[value],
              }))}
              onChange={(next) => {
                locations.changeChoice(next);
                resetPick();
              }}
            />
          ) : (
            <>
              <label className="psi-cell">
                <input
                  type="checkbox"
                  className="psi-check"
                  checked={includeZero}
                  onChange={(event) => {
                    setIncludeZero(event.target.checked);
                  }}
                />
                {t.includeZero}
              </label>
            </>
          )}
        </>
      )}
      <div className={puCx('psi-cond-row', !hasPeriod && 'is-inline')}>
        {hasPeriod ? (
          <PeriodField
            label={tp.by.moved}
            value={dates}
            onChange={(next) => {
              setDates(next);
              resetPick();
            }}
            onAll={() => {
              setDates(null);
              resetPick();
            }}
          />
        ) : null}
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
            disabled={scanning.isLooking}
            onClick={submit}
          >
            {t.search.submit}
            <kbd>F8</kbd>
          </button>
        </div>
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

  const itemColumns: PcColumn<Balance, BalanceSortField>[] = [
    noColumn(rowsBefore(itemPage)),
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: 190,
      sort: { field: 'itemCode', first: 'asc' },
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
    sortable(
      qtyColumn('available', t.itemTable.available, (row) => formatQty(row.availableQty)),
      'availableQty',
    ),
    requestQtyColumn(),
    afterRequestColumn(),
    requestShortageColumn(),
    sortable(
      qtyColumn('onHand', t.itemTable.onHand, (row) => formatQty(row.onHandQty)),
      'onHandQty',
    ),
    qtyColumn('blocked', t.itemTable.blocked, (row) => (
      <span className={row.blockedQty > 0 ? 'psi-warn' : undefined}>
        {formatQty(row.blockedQty)}
      </span>
    )),
    qtyColumn('inTransit', t.itemTable.inTransit, (row) => formatQty(row.inTransitQty ?? 0)),
    {
      key: 'status',
      header: material.table.status,
      width: 100,
      align: 'center',
      render: (row) => {
        const isEmpty = row.onHandQty === 0 && (row.inTransitQty ?? 0) === 0;

        return (
          <span className={isEmpty ? 'psi-bad' : undefined}>
            {material.status[isEmpty ? 'none' : 'inStock']}
          </span>
        );
      },
    },
    {
      key: 'lastTransactionAt',
      header: t.columns.lastTransactionAt,
      width: 150,
      sort: { field: 'lastTransactionAt', first: 'desc' },
      align: 'center',
      render: (row) => formatTransactionAt(row.lastTransactionAt ?? null) ?? t.none,
    },
  ];

  const materialColumns: PcColumn<MaterialStock, MaterialSortField>[] = [
    noColumn(rowsBefore(materialPage)),
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: 190,
      sort: { field: 'itemCode', first: 'asc' },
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
    sortable(
      qtyColumn('available', t.itemTable.available, (row) => formatQty(row.availableQty)),
      'availableQty',
    ),
    requestQtyColumn(),
    afterRequestColumn(),
    sortable(requestShortageColumn(), 'shortageQty'),
    sortable(
      qtyColumn('onHand', t.itemTable.onHand, (row) => formatQty(row.onHandQty)),
      'onHandQty',
    ),
    qtyColumn('inTransit', t.itemTable.inTransit, (row) => formatQty(row.inTransitQty)),
    sortable(
      qtyColumn('openPurchase', material.table.openPurchaseQty, (row) =>
        qtyOrNone(row.openPurchaseQty),
      ),
      'openPurchaseQty',
    ),
    {
      key: 'status',
      header: material.table.status,
      width: 110,
      render: (row) => {
        const state = materialStockState(row, true);

        return (
          <span className={state === 'none' ? 'psi-bad' : undefined}>{material.status[state]}</span>
        );
      },
    },
    {
      key: 'lastTransactionAt',
      header: t.columns.lastTransactionAt,
      width: 150,
      align: 'center',
      render: (row) => formatTransactionAt(row.lastTransactionAt) ?? t.none,
    },
  ];

  const emptyText =
    warehouseId === null
      ? t.empty.awaitingWarehouse
      : q !== null
        ? t.scan.notFound(q)
        : isMaterialMode
          ? t.empty.materials
          : dates === null
            ? t.empty.items
            : tp.empty;

  const listEmpty: ReactNode = !list.isError
    ? emptyText
    : isMaterialMode && isUnknownBom(list.error)
      ? t.empty.noBom
      : failed(t.loadFailed, () => void list.refetch());

  const isListLoading = warehouseId !== null && list.isPending;
  const listProps = {
    revealKey: openId,
    isLoading: isListLoading,
    empty: listEmpty,
  };

  const listGrid = isMaterialMode ? (
    <PcGrid
      key={`material-${String(warehouseId)}-${String(finished.itemId)}-${String(materialPage.page)}`}
      {...listProps}
      label={t.materialTable}
      storageKey="omf-mes:pop-pc:columns:stock:materials"
      columns={materialColumns}
      sort={materialSort}
      onSort={setMaterialSort}
      rows={materialRows}
      rowKey={(row) => String(row.itemId)}
      isCurrent={(row) => row.itemId === openId}
      onRowClick={(row) => {
        selectRow(row.itemId);
      }}
    />
  ) : (
    <PcGrid
      key={`item-${String(warehouseId)}-${String(itemPage.page)}`}
      {...listProps}
      label={t.itemTable.label}
      storageKey="omf-mes:pop-pc:columns:stock:items"
      columns={itemColumns}
      sort={itemSort ?? { field: 'itemCode', direction: 'asc' }}
      onSort={setItemSort}
      rows={itemRows}
      rowKey={(row) =>
        `${String(row.itemId)}-${row.ownershipTypeCode}-${String(row.ownerPartnerId)}`
      }
      isCurrent={(row) => row.itemId === openId}
      onRowClick={(row) => {
        selectRow(row.itemId);
      }}
    />
  );

  const statusChoice = (status: StockStatusChoice | null) => {
    const counts = materials.data?.counts;

    switch (status) {
      case 'NONE':
        return { label: material.status.none, count: counts?.none ?? 0 };
      case 'ENOUGH':
        return {
          label: material.status.inStock,
          count: inStockCount(counts),
        };
      case 'NOT_REQUIRED':
        return { label: material.status.notRequired, count: counts?.notRequired ?? 0 };
      default:
        return { label: material.status.all, count: counts?.all ?? 0 };
    }
  };

  const filterChip =
    filter === null ? null : (
      <button
        type="button"
        className="psi-filter"
        aria-label={`${filter.label} ${t.filter.clear}`}
        onClick={clearFilter}
      >
        <span>{filter.label}</span>
        <PuIcon name="x" />
      </button>
    );
  const errorNote =
    searchError === null ? null : (
      <span className="psi-note is-error" role="alert">
        {searchError}
      </span>
    );

  const listSection = (
    <section className="psi-section">
      <div className="psi-head">
        <h2>{isMaterialMode ? t.materialTable : t.itemTable.label}</h2>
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
        {filterChip}
        {errorNote}
        {searchError !== null || list.data === undefined ? null : (
          <span className="psi-note">{t.counts.items(list.data.total)}</span>
        )}
        {isMaterialMode && materials.data?.producibleQty != null ? (
          <span className="psi-note">{material.producible(materials.data.producibleQty)}</span>
        ) : null}
        <PcPageNav of={listPage} total={list.data?.total} />
      </div>
      {listGrid}
    </section>
  );

  const lotNoCell = (row: Balance): ReactNode => (
    <LotHistoryLink row={row} onOpen={setHistoryLot} />
  );

  const pickCell = (row: Balance): ReactNode => {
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
  };

  const pickColumn: PcColumn<Balance> = {
    key: 'pick',
    header: (
      <input
        type="checkbox"
        className="psi-check"
        aria-label={t.detail.selectAll}
        checked={isAllOn}
        disabled={isBusy || isPickAllOff}
        onChange={() => {
          pickLots(pickableLots, !isAllOn);
        }}
      />
    ),
    width: 40,
    align: 'center',
    render: pickCell,
  };

  const qualityCell = (row: Balance): ReactNode => {
    const code = row.qualityStatusCode ?? null;
    const shortage =
      (row.shortageQty ?? 0) > 0 ? (
        <span className="psi-bad">{messages.stockShortage.name}</span>
      ) : null;
    if (shortage !== null && (code === null || code === 'NORMAL')) return shortage;
    if (code === null) return t.none;

    const quality = (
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

    return shortage === null ? (
      quality
    ) : (
      <>
        {quality} {shortage}
      </>
    );
  };

  const detailColumns: PcColumn<Balance, BalanceSortField>[] = [
    pickColumn,
    noColumn(rowsBefore(detailPage)),
    {
      key: 'locationName',
      header: t.locationTable.locationName,
      title: balancePlaceOf,
      render: (row) => orNone(balancePlaceOf(row)),
    },
    {
      key: 'lotNo',
      header: t.detail.lotNo,
      width: 370,
      sort: { field: 'lotNo', first: 'asc' },
      title: (row) => row.lotNo,
      render: lotNoCell,
    },
    sortable(
      qtyColumn('available', t.columns.available, (row) => formatQty(row.availableQty)),
      'availableQty',
    ),
    sortable(
      qtyColumn('onHand', t.detail.onHand, (row) => formatQty(row.onHandQty)),
      'onHandQty',
    ),
    qtyColumn('inTransit', t.itemTable.inTransit, (row) => formatQty(row.inTransitQty ?? 0)),
    {
      key: 'uom',
      header: t.columns.uom,
      width: 64,
      align: 'center',
      render: (row) => uomOf(row.uomId),
    },
    {
      key: 'quality',
      header: t.detail.quality,
      width: 120,
      render: qualityCell,
    },
    {
      key: 'lotCreatedAt',
      header: t.detail.lotCreatedAt,
      width: 150,
      sort: { field: 'lotCreatedAt', first: 'asc' },
      align: 'center',
      render: (row) => formatTransactionAt(row.lotCreatedAt ?? null) ?? t.none,
    },
    {
      key: 'lastTransactionAt',
      header: t.columns.lastTransactionAt,
      width: 150,
      sort: { field: 'lastTransactionAt', first: 'desc' },
      align: 'center',
      render: (row) => formatTransactionAt(row.lastTransactionAt ?? null) ?? t.none,
    },
  ];

  const openName = ((): string | null => {
    if (openId === null) return null;
    const row = (isMaterialMode ? materialRows : itemRows).find((each) => each.itemId === openId);

    return row === undefined ? null : `${row.itemCode ?? ''} ${row.itemName ?? ''}`.trim();
  })();

  const detailEmpty: ReactNode = detail.isError
    ? failed(t.loadFailed, () => void detail.refetch())
    : openId === null
      ? t.empty.awaitingItem
      : t.empty.itemDetail;

  const pickRow = (row: Balance | null): void => {
    if (!isBusy && row !== null && canReprintBalance(row) && row.lotId != null) {
      togglePick(row.lotId);
    }
  };

  const reprintTools = (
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
        disabled={chosenLots.length !== 1 || isBusy}
        onClick={() => {
          setPreviewLot(chosenLots[0] ?? null);
        }}
      >
        {messages.popMaterialLotLabel.preview.title}
      </button>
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
  );

  const detailSection = (
    <section className="psi-section">
      <div className="psi-head">
        <h2>{t.detail.label}</h2>
        {openName === null ? null : <span className="psi-note">{openName}</span>}
        {detail.data?.summary === undefined ? null : (
          <span className="psi-note">{t.counts.lots(detail.data.summary.lotCount)}</span>
        )}
        {reprintTools}
        <PcPageNav of={detailPage} total={detail.data?.total} />
      </div>
      <PcGrid
        key={`${detailKey}-${String(detailPage.page)}`}
        label={t.detail.label}
        storageKey="omf-mes:pop-pc:columns:stock:lots"
        columns={detailColumns}
        sort={lotSort ?? { field: 'lotCreatedAt', direction: 'asc' }}
        onSort={setLotSort}
        rows={detail.data?.items ?? []}
        rowKey={balanceKeyOf}
        isCurrent={(row) => highlightLotId !== null && row.lotId === highlightLotId}
        revealKey={highlightLotId}
        rowClass={(row) =>
          !canReprintBalance(row) ? 'is-fixed' : picked.has(row.lotId ?? Number.NaN) && 'is-picked'
        }
        isLoading={openId !== null && (isSettling || detail.isPending)}
        onRowClick={pickRow}
        empty={detailEmpty}
      />
    </section>
  );

  const ofStock =
    (render: (stock: Balance) => ReactNode) =>
    ({ stock }: LocationStockRow): ReactNode =>
      stock === null ? null : render(stock);
  const locationNameOf = ({ location }: LocationStockRow): string => locationMarkerLabel(location);

  const locationColumns: PcColumn<LocationStockRow>[] = [
    {
      key: 'pick',
      header: pickColumn.header,
      width: 40,
      align: 'center',
      render: ofStock(pickCell),
    },
    noColumn(rowsBefore(locations.page)),
    pcTextColumn('rack', place.pc.rack, 110, ({ rack }) =>
      rack === null ? t.none : locationMarkerLabel(rack),
    ),
    {
      key: 'name',
      header: place.pc.name,
      width: 130,
      title: locationNameOf,
      render: (row) => <b>{locationNameOf(row)}</b>,
    },
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: 140,
      title: ({ stock }) => stock?.itemCode,
      render: ofStock((stock) => stock.itemCode),
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      title: ({ stock }) => stock?.itemName,
      render: ofStock((stock) => stock.itemName),
    },
    qtyColumn(
      'available',
      t.columns.available,
      ofStock((stock) => formatQty(stock.availableQty)),
      90,
    ),
    qtyColumn(
      'onHand',
      t.detail.onHand,
      ofStock((stock) => formatQty(stock.onHandQty)),
      90,
    ),
    pcMidColumn(
      'uom',
      t.columns.uom,
      56,
      ofStock((stock) => uomOf(stock.uomId)),
    ),
    { key: 'quality', header: t.detail.quality, width: 90, render: ofStock(qualityCell) },
    {
      key: 'lotNo',
      header: t.detail.lotNo,
      width: 300,
      title: ({ stock }) => stock?.lotNo,
      render: ofStock(lotNoCell),
    },
    pcMidColumn(
      'lotCreatedAt',
      t.detail.lotCreatedAt,
      140,
      ofStock((stock) => formatTransactionAt(stock.lotCreatedAt ?? null) ?? t.none),
    ),
    pcMidColumn('level', place.pc.level, 50, (row) => row.level ?? t.none),
  ];
  const cursorRow = locationCursor === null ? undefined : locations.rows[locationCursor];

  const locationSection = (
    <PcSplit axis="x" name="stock:locations" className="is-locations">
      <PcSection
        title={place.zone.heading}
        head={locations.isZonesError ? failed(t.loadFailed, locations.refetch) : null}
      >
        {locations.isZonesError ? null : (
          <ZoneTree
            zones={locations.zones}
            scope={locations.scope}
            onScope={(key) => {
              locations.changeScope(key);
              resetPick();
            }}
          />
        )}
      </PcSection>
      <section className="psi-section">
        <div className="psi-head">
          <h2>{t.locationTable.stockTitle}</h2>
          {filterChip}
          {errorNote}
          {searchError !== null || locations.summary === undefined ? null : (
            <>
              <span className="psi-note">
                {t.counts.locations(locations.summary.locationCount)}
              </span>
              <span className="psi-note">{t.counts.lots(locations.summary.lotCount)}</span>
            </>
          )}
          {reprintTools}
          <PcPageNav of={locations.page} total={locations.total} />
        </div>
        <PcGrid
          key={`${detailKey}-${String(locations.page.page)}`}
          label={t.locationTable.stockTitle}
          storageKey="omf-mes:pop-pc:columns:stock:rack"
          columns={locationColumns}
          rows={locations.rows}
          rowKey={({ location, stock }) =>
            stock === null
              ? String(location.locationId)
              : `${String(location.locationId)}-${balanceKeyOf(stock)}`
          }
          isCurrent={(row) => row === cursorRow}
          isCursor
          revealKey={locationCursor}
          rowClass={({ stock, isRackStart }) =>
            puCx(
              isRackStart && 'is-rack-start',
              (stock === null || !canReprintBalance(stock)) && 'is-fixed',
              picked.has(stock?.lotId ?? Number.NaN) && 'is-picked',
            )
          }
          isLoading={warehouseId !== null && locations.isPending}
          onRowClick={(row) => {
            setLocationCursor(locations.rows.indexOf(row));
            pickRow(row.stock);
          }}
          empty={
            locations.isError
              ? failed(t.loadFailed, locations.refetch)
              : warehouseId === null
                ? t.empty.awaitingWarehouse
                : t.empty.locations
          }
        />
      </section>
    </PcSplit>
  );

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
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
        {view === 'location' ? (
          locationSection
        ) : (
          <PcSplit axis="y" name="stock:items">
            {listSection}
            {detailSection}
          </PcSplit>
        )}
      </PuScreen>

      {historyLot !== null && warehouseId !== null ? (
        <LotHistoryDialog
          isPc
          lot={historyLot}
          warehouseId={warehouseId}
          onClose={() => {
            setHistoryLot(null);
          }}
        />
      ) : null}
      {previewLot !== null ? (
        <LabelPreviewDialog
          lot={previewLot}
          shellPrinterName={shellPrinterName}
          readLabel={reprint.readLabel}
          onClose={() => {
            setPreviewLot(null);
          }}
        />
      ) : null}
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
