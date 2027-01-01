import { messages } from '@omf-mes/i18n';
import { useMemo, useState, type ReactNode } from 'react';

import { useFitFont } from '../../patterns/fit-line';
import { locationMarkerLabel } from '../../patterns/location-label';
import { useApiClient } from '../../patterns/api-context';
import { shortLotNoOf } from '../../patterns/lot-short-no';
import { usePopIdentity } from '../../patterns/pop-identity';
import { useLatestScan } from '../../patterns/pop-latest-scan';
import { scanFailureText } from '../../patterns/pop-scan-timeout';
import { PopSelect } from '../../patterns/pop-select';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuEmpty,
  PuIcon,
  PuLotNo,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuTick,
  PuTickOption,
  puCx,
  puToast,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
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
import { ReprintReasonDialog } from '../pop-work-history/reprint-dialog';
import { LabelPreviewDialog } from './label-preview-dialog';
import { LotHistoryDialog, LotHistoryLink, type LotBalance } from './lot-history';
import {
  balancePlaceOf,
  resolveScan,
  useDetailBalances,
  useItemBalances,
  useLocations,
  useQualityOptions,
  useUomCodes,
  useWarehouses,
  type Balance,
  type BalanceSummary,
  type DetailQuery,
} from './queries';
import { canReprintBalance, useStockReprint, type StockLabelLot } from './reprint';
import './touch.css';

const t = messages.popStockInquiry;
const history = messages.popWorkHistory;

const NO_PICKS: ReadonlySet<number> = new Set();

type View = 'item' | 'location';

type Filter =
  | { kind: 'item'; itemId: number; label: string }
  | { kind: 'lot'; itemId: number; lotId: number; label: string }
  | { kind: 'location'; locationCode: string; label: string }
  | { kind: 'text'; q: string; label: string };

const qty = (value: number): string => value.toLocaleString('ko-KR');

const ItemNameLine = ({ code, name }: { code: ReactNode; name: string }) => {
  const nameRef = useFitFont<HTMLElement>(name);

  return (
    <span className="pu-itemname pst-itemname">
      <span className="code">{code}</span>
      <b ref={nameRef} title={name}>
        {name}
      </b>
    </span>
  );
};

const PlaceCell = ({ name }: { name: string }) => {
  const nameRef = useFitFont<HTMLElement>(name);

  return (
    <b ref={nameRef} className="pst-place" title={name}>
      {name}
    </b>
  );
};

const LotNoText = ({ lotNo }: { lotNo: string }) => {
  const short = shortLotNoOf(lotNo);

  return short === null ? (
    <PuLotNo lotNo={lotNo} />
  ) : (
    <span className="pst-short-lot" title={lotNo}>
      {short}
    </span>
  );
};

const qualityTone = (code: string | null | undefined): PuChipTone =>
  code === 'DEFECTIVE' || code === 'SCRAPPED' ? 'bad' : 'warn';

export const TouchStockInquiry = () => {
  const { client } = useApiClient();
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

  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const warehouseId = chosenWarehouseId ?? identity.warehouseId ?? null;
  const [view, setView] = useState<View>('item');
  const [includeZero, setIncludeZero] = useState(false);
  const [blockedOnly, setBlockedOnly] = useState(false);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null);
  const [scanValue, setScanValue] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const scanning = useLatestScan();

  const itemFilterId = filter?.kind === 'item' || filter?.kind === 'lot' ? filter.itemId : null;
  const textFilter = filter?.kind === 'text' ? filter.q : null;
  const items = useItemBalances(
    view === 'item' && warehouseId !== null
      ? {
          warehouseId,
          itemId: itemFilterId,
          q: textFilter,
          qualityStatusCode: null,
          includeZero: includeZero && !blockedOnly,
          blockedOnly,
        }
      : null,
  );
  const locations = useLocations(
    view === 'location' && warehouseId !== null
      ? {
          warehouseId,
          locationCode: filter?.kind === 'location' ? filter.locationCode : null,
        }
      : null,
  );

  const onlyItem =
    (itemFilterId !== null || (textFilter !== null && !items.isPlaceholderData)) &&
    items.data?.items.length === 1
      ? (items.data.items[0]?.itemId ?? null)
      : null;
  const onlyLocation =
    filter?.kind === 'location' && locations.data?.items.length === 1
      ? (locations.data.items[0]?.locationId ?? null)
      : null;
  const openItemId = selectedItemId ?? onlyItem;
  const openLocationId = selectedLocationId ?? onlyLocation;

  const detailQuery: DetailQuery | null =
    warehouseId === null
      ? null
      : view === 'item'
        ? openItemId === null
          ? null
          : { kind: 'item', warehouseId, qualityStatusCode: null, itemId: openItemId, blockedOnly }
        : openLocationId === null
          ? null
          : { kind: 'location', warehouseId, qualityStatusCode: null, locationId: openLocationId };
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

  const setPicked = (ids: ReadonlySet<number>): void => {
    setPicks({ key: detailKey, ids });
  };

  const togglePick = (lotId: number): void => {
    const next = new Set(picked);

    if (next.has(lotId)) next.delete(lotId);
    else next.add(lotId);
    setPicked(next);
  };

  const toggleAll = (): void => {
    setPicked(isAllOn ? NO_PICKS : new Set(pickableLots.map((lot) => lot.lotId)));
  };

  const startReprint = async (reasonCode: string): Promise<void> => {
    const results = await reprint.run(chosenLots, {
      reissueReasonCode: reasonCode,
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName,
    });

    if (results.length === 0) return;
    setPicked(NO_PICKS);

    const view = reprintResultView(results);

    puToast(view.text, view.tone);
  };

  const resetPick = () => {
    setSelectedItemId(null);
    setSelectedLocationId(null);
  };

  const qtyWithUom = (value: number, uomId: number): string =>
    `${qty(value)} ${uomOf(uomId)}`.trimEnd();

  const submitScan = async (raw: string) => {
    const value = raw.trim();
    if (value === '') return;
    setScanError(null);
    const result = await scanning.look((signal) => resolveScan(client, value, warehouseId, signal));
    if (result.kind === 'stale') return;
    if (result.kind === 'failed') {
      setScanError(scanFailureText(result.cause, t.scan.failed));
      return;
    }
    const found = result.value;
    setScanValue((typed) => (typed.trim() === value ? '' : typed));
    resetPick();
    if (found.kind === 'none') {
      if (warehouseId === null || !found.hasSimilarItem) {
        setScanError(warehouseId === null ? t.scan.needsWarehouse : t.scan.notFound(value));
        return;
      }
      setView('item');
      setFilter({ kind: 'text', q: value, label: t.filter.text(value) });
      return;
    }
    if (found.kind === 'location') {
      setView('location');
      setFilter({
        kind: 'location',
        locationCode: found.locationCode,
        label: t.filter.location(found.name),
      });
      setSelectedLocationId(found.locationId);
      return;
    }
    setView('item');
    setBlockedOnly(false);
    setFilter(
      found.kind === 'lot'
        ? {
            kind: 'lot',
            itemId: found.itemId,
            lotId: found.lotId,
            label: t.filter.lot(found.lotNo),
          }
        : { kind: 'item', itemId: found.itemId, label: t.filter.item(found.itemCode) },
    );
    setSelectedItemId(found.itemId);
  };

  const findBar = (
    <div className="pst-findbar">
      <div className="pst-wh">
        <PopSelect
          className="pst-wh-select"
          aria-label={t.warehouse.label}
          placeholder={t.warehouse.placeholder}
          value={warehouseId === null ? null : String(warehouseId)}
          disabled={warehouses.isError}
          options={(warehouses.data ?? []).map((warehouse) => ({
            value: String(warehouse.warehouseId),
            label: `${warehouse.warehouseCode} ${warehouse.warehouseName}`,
          }))}
          onChange={(value) => {
            setChosenWarehouseId(value === null ? null : Number(value));
            setFilter(null);
            setScanError(null);
            resetPick();
          }}
        />
      </div>
      <PuScanField
        bare
        className="pst-scan"
        label={t.scan.label}
        value={scanValue}
        onChange={setScanValue}
        onSubmit={(value) => void submitScan(value)}
        manual={{ label: t.scan.manualLabel }}
        pendingText={scanning.isLooking ? messages.popUniform.scan.checking : undefined}
        error={scanError ?? undefined}
      />
    </div>
  );

  const filterChip =
    filter === null ? null : (
      <button
        type="button"
        className="pst-filter"
        aria-label={`${filter.label} ${t.filter.clear}`}
        onClick={() => {
          setFilter(null);
          resetPick();
        }}
      >
        <span>{filter.label}</span>
        <PuIcon name="x" />
      </button>
    );

  const leftHead = (
    <div className="pst-left-head">
      <PuSeg
        label={t.views.label}
        value={view}
        options={[
          { value: 'item', label: t.views.item },
          { value: 'location', label: t.views.location },
        ]}
        onChange={(next) => {
          setView(next);
          setFilter(null);
          setScanError(null);
          resetPick();
        }}
      />
      {filterChip}
      {view === 'item' ? (
        <div className="pst-ticks">
          <PuTickOption
            checked={blockedOnly}
            onToggle={() => {
              setBlockedOnly((value) => !value);
              resetPick();
            }}
          >
            {t.blockedOnly}
          </PuTickOption>
          <PuTickOption
            checked={includeZero}
            onToggle={() => {
              setIncludeZero((value) => !value);
            }}
          >
            {t.includeZero}
          </PuTickOption>
        </div>
      ) : null}
    </div>
  );

  const loadFailed = (retry: () => void) => (
    <PuEmpty icon="bad" title={t.loadFailed}>
      <PuButton onClick={retry}>{t.retry}</PuButton>
    </PuEmpty>
  );

  const showsInTransit = items.data?.items.some((row) => Boolean(row.inTransitQty)) === true;
  const itemTable = (): ReactNode => {
    if (items.isError) return loadFailed(() => void items.refetch());
    if (items.isPending) return <div className="pst-loading" aria-busy="true" />;
    if (items.data.items.length === 0) {
      return <PuEmpty icon="box" title={blockedOnly ? t.empty.blocked : t.empty.items} />;
    }

    return (
      <PuScrollList
        className="table"
        key={`item-${String(warehouseId)}`}
        label={t.itemTable.label}
        revealKey={openItemId}
        total={items.data.total}
        onNearEnd={() => {
          if (items.hasNextPage && !items.isFetching) void items.fetchNextPage();
        }}
      >
        <table
          className={puCx('pu-table lg pick', showsInTransit && 'pst-items-tight')}
          aria-label={t.itemTable.label}
        >
          <colgroup>
            <col />
            <col className="pst-col-main" />
            <col className="pst-col-qty" />
            <col className="pst-col-qty" />
            {showsInTransit ? <col className="pst-col-qty" /> : null}
          </colgroup>
          <thead>
            <tr>
              <th>{t.itemTable.item}</th>
              <th>{t.itemTable.onHand}</th>
              <th>{t.itemTable.available}</th>
              <th>{t.itemTable.blocked}</th>
              {showsInTransit ? <th>{t.itemTable.inTransit}</th> : null}
            </tr>
          </thead>
          <tbody>
            {items.data.items.map((row) => {
              const isOpen = row.itemId === openItemId;

              return (
                <tr
                  key={`${String(row.itemId)}-${row.ownershipTypeCode}-${String(row.ownerPartnerId)}`}
                  data-scroll-row={row.itemId}
                  className={puCx(
                    isOpen && 'is-open',
                    row.onHandQty === 0 && !row.inTransitQty && 'pst-idle',
                  )}
                  aria-current={isOpen ? 'true' : undefined}
                  onClick={() => {
                    setSelectedItemId(isOpen ? null : row.itemId);
                  }}
                >
                  <td>
                    <ItemNameLine
                      code={
                        <button
                          type="button"
                          className="pst-code"
                          aria-pressed={isOpen}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedItemId(isOpen ? null : row.itemId);
                          }}
                        >
                          {row.itemCode}
                        </button>
                      }
                      name={row.itemName ?? ''}
                    />
                  </td>
                  <td className="num big">{qtyWithUom(row.onHandQty, row.uomId)}</td>
                  <td className="num">{qtyWithUom(row.availableQty, row.uomId)}</td>
                  <td className="num pst-blocked">
                    {row.blockedQty === 0 ? null : qty(row.blockedQty)}
                  </td>
                  {showsInTransit ? (
                    <td className="num">{row.inTransitQty ? qty(row.inTransitQty) : null}</td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </PuScrollList>
    );
  };

  const locationTable = (): ReactNode => {
    if (locations.isError) return loadFailed(() => void locations.refetch());
    if (locations.isPending) return <div className="pst-loading" aria-busy="true" />;
    if (locations.data.items.length === 0) return <PuEmpty icon="box" title={t.empty.locations} />;

    return (
      <PuScrollList
        className="table"
        key={`location-${String(warehouseId)}`}
        label={t.locationTable.label}
        revealKey={openLocationId}
        total={locations.data.total}
        onNearEnd={() => {
          if (locations.hasNextPage && !locations.isFetching) void locations.fetchNextPage();
        }}
      >
        <table className="pu-table lg pick" aria-label={t.locationTable.label}>
          <colgroup>
            <col />
          </colgroup>
          <thead>
            <tr>
              <th>{t.locationTable.locationName}</th>
            </tr>
          </thead>
          <tbody>
            {locations.data.items.map((row) => {
              const isOpen = row.locationId === openLocationId;

              return (
                <tr
                  key={row.locationId}
                  data-scroll-row={row.locationId}
                  className={isOpen ? 'is-open' : undefined}
                  aria-current={isOpen ? 'true' : undefined}
                  onClick={() => {
                    setSelectedLocationId(isOpen ? null : row.locationId);
                  }}
                >
                  <td className="big">
                    <button
                      type="button"
                      className="pst-code"
                      aria-pressed={isOpen}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedLocationId(isOpen ? null : row.locationId);
                      }}
                    >
                      {locationMarkerLabel(row)}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </PuScrollList>
    );
  };

  const leftSection = (
    <PuSection className="pst-left" head={leftHead}>
      {warehouseId === null ? (
        <PuEmpty icon="list" title={t.empty.awaitingWarehouse} />
      ) : view === 'item' ? (
        itemTable()
      ) : (
        locationTable()
      )}
    </PuSection>
  );

  const summaryLine = (summary: BalanceSummary, first: Balance | undefined) => {
    const figure = (label: string, value: number, tone?: string) => (
      <span className={puCx('pst-figure', tone)}>
        <span>{label}</span>
        <b>{first === undefined ? qty(value) : qtyWithUom(value, first.uomId)}</b>
      </span>
    );

    if (view === 'location') {
      return (
        <div className="pst-sum">
          <span className="pst-count">{t.summary.items(summary.itemCount)}</span>
          <span className="pst-count">{t.summary.lots(summary.lotCount)}</span>
        </div>
      );
    }

    return (
      <div className="pst-sum">
        <span className="pst-count">{t.summary.lots(summary.lotCount)}</span>
        {figure(t.summary.onHand, summary.onHandQty)}
        {figure(t.summary.available, summary.availableQty, 'is-available')}
        {summary.blockedQty === 0
          ? null
          : figure(t.summary.blocked, summary.blockedQty, 'is-blocked')}
        {summary.inTransitQty ? figure(t.summary.inTransit, summary.inTransitQty) : null}
      </div>
    );
  };

  const openItemRow = items.data?.items.find((row) => row.itemId === openItemId);
  const openLocationRow = locations.data?.items.find((row) => row.locationId === openLocationId);
  const openName =
    view === 'item'
      ? openItemRow === undefined
        ? null
        : { code: openItemRow.itemCode, name: openItemRow.itemName ?? '' }
      : openLocationRow === undefined
        ? null
        : {
            code: '',
            name: locationMarkerLabel(openLocationRow),
          };
  const showsLotInTransit = detail.data?.items.some((row) => Boolean(row.inTransitQty)) === true;
  const detailTable = (): ReactNode => {
    if (detailQuery === null) {
      return (
        <PuEmpty
          icon="list"
          title={
            warehouseId === null
              ? t.empty.awaitingWarehouse
              : view === 'item'
                ? t.empty.awaitingItem
                : t.empty.awaitingLocation
          }
        />
      );
    }
    if (detail.isError) return loadFailed(() => void detail.refetch());
    if (detail.isPending) return <div className="pst-loading" aria-busy="true" />;
    if (detail.data.items.length === 0) {
      return (
        <PuEmpty
          icon="box"
          title={
            view === 'location'
              ? t.empty.locationDetail
              : blockedOnly
                ? t.empty.blocked
                : t.empty.itemDetail
          }
        />
      );
    }

    return (
      <PuScrollList
        className="table"
        key={detailKey}
        label={t.detail.label}
        revealKey={highlightLotId}
        total={detail.data.total}
        onNearEnd={() => {
          if (detail.hasNextPage && !detail.isFetching) void detail.fetchNextPage();
        }}
      >
        <table
          className={puCx('pu-table lg pick', showsLotInTransit && 'pst-lots-tight')}
          aria-label={t.detail.label}
        >
          <colgroup>
            <col className="pst-col-pick" />
            <col />
            <col className="pst-col-lot" />
            <col className="pst-col-qty" />
            {showsLotInTransit ? <col className="pst-col-transit" /> : null}
            <col className="pst-col-state" />
          </colgroup>
          <thead>
            <tr>
              <th>
                <PuTick
                  checked={isAllOn}
                  label={t.detail.selectAll}
                  disabled={isBusy || pickableLots.length === 0}
                  onToggle={toggleAll}
                />
              </th>
              <th>{view === 'item' ? t.detail.location : t.detail.item}</th>
              <th>{t.detail.lotNo}</th>
              <th>{t.detail.onHand}</th>
              {showsLotInTransit ? <th>{t.itemTable.inTransit}</th> : null}
              <th>{t.detail.quality}</th>
            </tr>
          </thead>
          <tbody>
            {detail.data.items.map((row) => {
              const lotId = row.lotId ?? null;
              const isPickable = canReprintBalance(row) && lotId !== null;
              const isPicked = lotId !== null && picked.has(lotId);
              const quality = row.qualityStatusCode ?? null;
              const isShort = (row.shortageQty ?? 0) > 0;

              return (
                <tr
                  key={`${String(row.itemId)}-${String(row.lotId)}-${String(row.locationId)}-${row.ownershipTypeCode}`}
                  data-scroll-row={lotId ?? undefined}
                  className={puCx(
                    !isPickable && 'pst-fixed',
                    (isPicked ||
                      (!isPickable && highlightLotId !== null && lotId === highlightLotId)) &&
                      'is-on',
                  )}
                  onClick={
                    isPickable && !isBusy
                      ? () => {
                          togglePick(lotId);
                        }
                      : undefined
                  }
                >
                  <td className="mid">
                    {isPickable ? (
                      <PuTick
                        checked={isPicked}
                        label={t.detail.select(row.lotNo ?? '')}
                        disabled={isBusy}
                        onToggle={() => {
                          togglePick(lotId);
                        }}
                      />
                    ) : null}
                  </td>
                  <td>
                    {view === 'item' ? (
                      <PlaceCell name={balancePlaceOf(row) ?? t.none} />
                    ) : (
                      <ItemNameLine code={row.itemCode ?? ''} name={row.itemName ?? ''} />
                    )}
                  </td>
                  <td className="pst-lot">
                    <LotHistoryLink row={row} onOpen={setHistoryLot}>
                      <LotNoText lotNo={row.lotNo ?? ''} />
                    </LotHistoryLink>
                  </td>
                  <td className="num big">{qtyWithUom(row.onHandQty, row.uomId)}</td>
                  {showsLotInTransit ? (
                    <td className="num">{row.inTransitQty ? qty(row.inTransitQty) : null}</td>
                  ) : null}
                  <td className={puCx('mid', isShort && 'pst-short')}>
                    {quality === null ? null : quality !== 'NORMAL' ? (
                      <PuChip tone={qualityTone(quality)}>{qualityOf(quality)}</PuChip>
                    ) : isShort ? null : (
                      qualityOf(quality)
                    )}
                    {isShort ? <PuChip tone="bad">{messages.stockShortage.name}</PuChip> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </PuScrollList>
    );
  };

  const actionBar = (
    <PuActionBar
      label={t.bar.label}
      lead={
        <span className="pu-lead">
          {reprint.progress !== null
            ? history.bar.running(reprint.progress.done + 1, reprint.progress.total)
            : workerNo === null
              ? t.bar.worker
              : chosenLots[0] === undefined
                ? t.bar.awaiting
                : t.bar.picked(
                    chosenLots[0].itemName,
                    new Set(chosenLots.map((lot) => lot.itemCode)).size - 1,
                    chosenLots.length,
                  )}
        </span>
      }
    >
      {chosenLots.length === 0 ? null : (
        <PuButton
          disabled={isBusy}
          onClick={() => {
            setPicked(NO_PICKS);
          }}
        >
          {t.bar.clear}
        </PuButton>
      )}
      <PuButton
        disabled={chosenLots.length !== 1 || isBusy}
        onClick={() => {
          setPreviewLot(chosenLots[0] ?? null);
        }}
      >
        {messages.popMaterialLotLabel.preview.title}
      </PuButton>
      <PuButton
        variant="primary"
        icon="print"
        disabled={chosenLots.length === 0 || workerNo === null || isBusy}
        onClick={() => {
          setReasonOpen(true);
        }}
      >
        {chosenLots.length === 0 ? history.bar.reprint : t.bar.reprint(chosenLots.length)}
      </PuButton>
    </PuActionBar>
  );

  const rightSection = (
    <PuSection className="pst-right" label={t.detail.label}>
      {openName === null && detail.data === undefined ? null : (
        <div className="pst-open">
          {openName === null ? null : <ItemNameLine code={openName.code} name={openName.name} />}
          {detail.data?.summary === undefined || detailQuery === null
            ? null
            : summaryLine(detail.data.summary, detail.data.items[0])}
        </div>
      )}
      {detailTable()}
    </PuSection>
  );

  return (
    <main className="pop-ui pu-wh pst-screen" aria-label={t.title}>
      <h1 className="pst-title">{t.title}</h1>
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

      <PuScreen className="pst-body" actionBar={actionBar}>
        {findBar}
        <div className={puCx('pst-cols', view === 'location' && 'is-location')}>
          {leftSection}
          {rightSection}
        </div>
      </PuScreen>

      {historyLot !== null && warehouseId !== null ? (
        <LotHistoryDialog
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
