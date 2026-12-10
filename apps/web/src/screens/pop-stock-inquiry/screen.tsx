import { messages } from '@omf-mes/i18n';
import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { usePopIdentity } from '../../patterns/pop-identity';
import { PopSelect } from '../../patterns/pop-select';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuEmpty,
  PuIcon,
  PuPager,
  PuScanField,
  PuScreen,
  PuSection,
  PuSeg,
  puCx,
  puToast,
  useClientPage,
  useFitTableRows,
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
import {
  resolveScan,
  useDetailBalances,
  useItemBalances,
  useLocations,
  useQualityNames,
  useUomCodes,
  useWarehouses,
  type Balance,
  type BalanceSummary,
  type DetailQuery,
} from './queries';
import { canReprintBalance, useStockReprint, type StockLabelLot } from './reprint';
import './uniform.css';

const t = messages.popStockInquiry;
const history = messages.popWorkHistory;

const NO_PICKS: ReadonlySet<number> = new Set();

type View = 'item' | 'location';

/** 스캔으로 건 조건. 품목 · LOT 은 품목별 보기를, 위치는 위치별 보기를 좁힌다. */
type Filter =
  | { kind: 'item'; itemId: number; label: string }
  | { kind: 'lot'; itemId: number; lotId: number; label: string }
  | { kind: 'location'; locationCode: string; label: string };

const qty = (value: number): string => value.toLocaleString('ko-KR');

/**
 * LOT 번호 — `|` 뒤마다 줄바꿈 자리(`<wbr>`)를 둔다(자재 관리 LOT 라벨 표와 같다). 넓은 화면은 한 줄, 1024 의
 * 좁은 오른쪽 칸에서는 마디 단위로 접혀 끝까지 읽힌다. 마디 안(`AD0303-00037`의 `-` 뒤 등)에서는 끊지 않는다.
 */
const LotNoText = ({ lotNo }: { lotNo: string }) => (
  <>
    {lotNo.split('|').map((part, index) => (
      <Fragment key={index}>
        {index === 0 ? null : (
          <>
            |<wbr />
          </>
        )}
        <span className="psi-lotseg">{part}</span>
      </Fragment>
    ))}
  </>
);

/** 품질 상태 칩 색(규칙 10) — 정상 초록 · 검사 대기 회색 · 불량 · 폐기 빨강. */
const qualityTone = (code: string | null | undefined): PuChipTone =>
  code === 'NORMAL' ? 'ok' : code === 'DEFECTIVE' || code === 'SCRAPPED' ? 'bad' : 'idle';

/**
 * P-06-02 재고 조회 — 창고 POP 단말의 조회 전용 화면(사용자 결정 2026-12-02, 시안 안 B).
 *
 * 위: 창고 선택 칸(단말에 지정된 창고가 처음 값) + 스캔 칸. 왼쪽: [품목별 | 위치별] 표. 오른쪽: 고른 품목의 LOT 과 위치,
 * 또는 고른 위치의 품목과 LOT. 아래 작업 줄은 오른쪽 표에서 고른 LOT 의 [라벨 재출력](사용자 결정 2026-12-10, 시안 안 A).
 * ⭐ 스캔 한 번으로 LOT · 위치 · 품목 중 맞는 것을 찾아 그 보기로 옮기고 그 줄을 연다. LOT 을 스캔하면 그 LOT 이 골라진다.
 * 서버는 창고가 지정된 POP 단말에만 이 화면을 준다.
 */
export const PopStockInquiryScreen = () => {
  const { client } = useApiClient();
  const identity = usePopIdentity();
  const workerNo = identity.workerNo;
  const warehouses = useWarehouses();
  const uomOf = useUomCodes();
  const qualityOf = useQualityNames();
  const reprint = useStockReprint(workerNo, identity.plantId ?? null, (uomId) =>
    uomId === undefined ? null : uomOf(uomId) || null,
  );
  const [isReasonOpen, setReasonOpen] = useState(false);
  const reasons = useReissueReasons(isReasonOpen);

  /* 프린터 — 라벨 발행 이력과 같다: 맨 위 줄에서 고르고, 셸이 고를 수 있으면 이 단말이 고른 것을 기억한다. */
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

  /* 고른 창고 — 사람이 고르기 전에는 단말에 지정된 창고. */
  const [chosenWarehouseId, setChosenWarehouseId] = useState<number | null>(null);
  const warehouseId = chosenWarehouseId ?? identity.warehouseId ?? null;
  const [view, setView] = useState<View>('item');
  const [includeZero, setIncludeZero] = useState(false);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [page, setPage] = useState(1);
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null);
  const [scanValue, setScanValue] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  const leftBox = useRef<HTMLDivElement | null>(null);
  const rightBox = useRef<HTMLDivElement | null>(null);
  const leftRows = useFitTableRows(leftBox, {
    fallback: 10,
    resetKey: `${view}-${String(warehouseId)}`,
  });
  const rightRows = useFitTableRows(rightBox, {
    fallback: 10,
    resetKey: `${view}-${String(selectedItemId)}-${String(selectedLocationId)}`,
  });

  const itemFilterId = filter !== null && filter.kind !== 'location' ? filter.itemId : null;
  const items = useItemBalances(
    view === 'item' && warehouseId !== null
      ? { warehouseId, itemId: itemFilterId, includeZero, page, size: leftRows }
      : null,
  );
  const locations = useLocations(
    view === 'location' && warehouseId !== null
      ? {
          warehouseId,
          locationCode: filter?.kind === 'location' ? filter.locationCode : null,
          page,
          size: leftRows,
        }
      : null,
  );

  /* 좁힌 결과가 한 줄이면 그 줄을 연다 — 스캔한 것을 바로 보이려는 것이다. */
  const onlyItem =
    itemFilterId !== null && items.data?.items.length === 1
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
          : { kind: 'item', warehouseId, itemId: openItemId }
        : openLocationId === null
          ? null
          : { kind: 'location', warehouseId, locationId: openLocationId };
  const detail = useDetailBalances(detailQuery);
  const detailPage = useClientPage(detail.data?.items ?? [], rightRows);
  const highlightLotId = filter?.kind === 'lot' ? filter.lotId : null;

  /*
   * 라벨을 다시 찍을 LOT — 고른 것은 오른쪽 표(고른 품목 · 위치)에 매인다. 다른 품목 · 위치를 열면 풀린다.
   * 한 LOT 이 여러 위치 줄에 나뉘어 있어도 한 장만 찍는다(LOT 으로 고른다).
   */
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
  /* 스캔한 LOT 은 처음부터 골라 둔다 — 스캔하고 바로 [라벨 재출력]을 누르게. */
  const picked: ReadonlySet<number> =
    picks !== null && picks.key === detailKey
      ? picks.ids
      : highlightLotId !== null && pickableLots.some((lot) => lot.lotId === highlightLotId)
        ? new Set([highlightLotId])
        : NO_PICKS;
  const chosenLots = pickableLots.filter((lot) => picked.has(lot.lotId));
  const pageLotIds = detailPage.items.flatMap((row) =>
    canReprintBalance(row) && row.lotId !== null && row.lotId !== undefined ? [row.lotId] : [],
  );
  const isPageAllOn = pageLotIds.length > 0 && pageLotIds.every((id) => picked.has(id));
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

  const togglePage = (): void => {
    const next = new Set(picked);

    for (const id of pageLotIds) {
      if (isPageAllOn) next.delete(id);
      else next.add(id);
    }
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

    const view = reprintResultView(results);

    puToast(view.text, view.tone);
  };

  const resetPick = () => {
    setPage(1);
    setSelectedItemId(null);
    setSelectedLocationId(null);
  };

  const submitScan = async (raw: string) => {
    const value = raw.trim();
    if (value === '') return;
    setIsScanning(true);
    setScanError(null);
    try {
      const found = await resolveScan(client, value, warehouseId);
      setScanValue('');
      resetPick();
      if (found.kind === 'none') {
        setScanError(warehouseId === null ? t.scan.needsWarehouse : t.scan.notFound(value));
        return;
      }
      if (found.kind === 'location') {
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
    } catch {
      setScanError(t.scan.failed);
    } finally {
      setIsScanning(false);
    }
  };

  const findBar = (
    <div className="psi-findbar">
      <div className="psi-wh">
        <span className="pu-label" id="psi-wh-label">
          {t.warehouse.label}
        </span>
        <PopSelect
          className="psi-wh-select"
          aria-labelledby="psi-wh-label"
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
        className="psi-scan"
        label={t.scan.label}
        value={scanValue}
        onChange={setScanValue}
        onSubmit={(value) => void submitScan(value)}
        manual={{ label: t.scan.manualLabel }}
        disabled={isScanning}
        error={scanError ?? undefined}
      />
    </div>
  );

  const filterChip =
    filter === null ? null : (
      <button
        type="button"
        className="psi-filter"
        aria-label={`${filter.label} ${t.filter.clear}`}
        onClick={() => {
          setFilter(null);
          resetPick();
        }}
      >
        {filter.label}
        <PuIcon name="x" />
      </button>
    );

  const leftHead = (
    <div className="psi-left-head">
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
        <button
          type="button"
          role="checkbox"
          aria-checked={includeZero}
          className="psi-zero"
          onClick={() => {
            setIncludeZero((value) => !value);
            setPage(1);
          }}
        >
          <span className={puCx('psi-box', includeZero && 'is-on')} aria-hidden="true">
            {includeZero ? <PuIcon name="check" /> : null}
          </span>
          {t.includeZero}
        </button>
      ) : null}
    </div>
  );

  const loadFailed = (retry: () => void) => (
    <PuEmpty icon="bad" title={t.loadFailed}>
      <PuButton onClick={retry}>{t.retry}</PuButton>
    </PuEmpty>
  );

  const itemTable = (): ReactNode => {
    if (items.isError) return loadFailed(() => void items.refetch());
    if (items.isPending) return <div ref={leftBox} className="psi-table" aria-busy="true" />;
    if (items.data.items.length === 0) return <PuEmpty icon="box" title={t.empty.items} />;

    return (
      <div ref={leftBox} className="psi-table" role="group" aria-label={t.itemTable.label}>
        <div className="pu-table-wrap">
          <table className="pu-table">
            <thead>
              <tr>
                <th className="fit">{t.itemTable.itemCode}</th>
                <th>{t.itemTable.itemName}</th>
                <th className="num fit">{t.itemTable.onHand}</th>
                <th className="num fit">{t.itemTable.available}</th>
                <th className="num fit">{t.itemTable.blocked}</th>
                <th className="fit">{t.itemTable.uom}</th>
              </tr>
            </thead>
            <tbody>
              {items.data.items.map((row) => {
                const isOpen = row.itemId === openItemId;

                return (
                  <tr
                    key={`${String(row.itemId)}-${row.ownershipTypeCode}-${String(row.ownerPartnerId)}`}
                    className={puCx(
                      'is-pick',
                      isOpen && 'is-selected',
                      row.onHandQty === 0 && 'psi-idle',
                    )}
                    aria-current={isOpen ? 'true' : undefined}
                    onClick={() => {
                      setSelectedItemId(isOpen ? null : row.itemId);
                    }}
                  >
                    <td className="fit">
                      <button
                        type="button"
                        className="psi-code"
                        aria-pressed={isOpen}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedItemId(isOpen ? null : row.itemId);
                        }}
                      >
                        {row.itemCode}
                      </button>
                    </td>
                    <td className="psi-name" title={row.itemName}>
                      {row.itemName}
                    </td>
                    <td className="num fit">
                      <b>{qty(row.onHandQty)}</b>
                    </td>
                    <td className="num fit">{qty(row.availableQty)}</td>
                    <td className="num fit">
                      {row.blockedQty === 0 ? t.none : qty(row.blockedQty)}
                    </td>
                    <td className="fit">{uomOf(row.uomId)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const locationTable = (): ReactNode => {
    if (locations.isError) return loadFailed(() => void locations.refetch());
    if (locations.isPending) return <div ref={leftBox} className="psi-table" aria-busy="true" />;
    if (locations.data.items.length === 0) return <PuEmpty icon="box" title={t.empty.locations} />;

    return (
      <div ref={leftBox} className="psi-table" role="group" aria-label={t.locationTable.label}>
        <div className="pu-table-wrap">
          <table className="pu-table">
            <thead>
              <tr>
                <th className="fit">{t.locationTable.locationCode}</th>
                <th>{t.locationTable.locationName}</th>
              </tr>
            </thead>
            <tbody>
              {locations.data.items.map((row) => {
                const isOpen = row.locationId === openLocationId;

                return (
                  <tr
                    key={row.locationId}
                    className={puCx('is-pick', isOpen && 'is-selected')}
                    aria-current={isOpen ? 'true' : undefined}
                    onClick={() => {
                      setSelectedLocationId(isOpen ? null : row.locationId);
                    }}
                  >
                    <td className="fit">
                      <button
                        type="button"
                        className="psi-code"
                        aria-pressed={isOpen}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedLocationId(isOpen ? null : row.locationId);
                        }}
                      >
                        {row.locationCode}
                      </button>
                    </td>
                    <td className="psi-name" title={row.locationName}>
                      {row.locationName}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const leftData = view === 'item' ? items.data : locations.data;
  const leftSection = (
    <PuSection className="psi-left" head={leftHead} split>
      {warehouseId === null ? (
        <PuEmpty icon="list" title={t.empty.awaitingWarehouse} />
      ) : view === 'item' ? (
        itemTable()
      ) : (
        locationTable()
      )}
      {warehouseId === null || leftData === undefined ? null : (
        <PuPager
          label={view === 'item' ? t.itemTable.label : t.locationTable.label}
          total={leftData.total}
          page={page}
          pages={Math.max(1, Math.ceil(leftData.total / Math.max(1, leftRows)))}
          onPage={setPage}
        />
      )}
    </PuSection>
  );

  const summaryLine = (summary: BalanceSummary, first: Balance | undefined) => {
    const unit = view === 'item' && first !== undefined ? ` ${uomOf(first.uomId)}` : '';

    return (
      <div className="psi-sum">
        {view === 'item' ? (
          <>
            <span>
              {t.summary.onHand} <b>{qty(summary.onHandQty)}</b>
              {unit}
            </span>
            <span>
              {t.summary.available} <b>{qty(summary.availableQty)}</b>
            </span>
            <span>
              {t.summary.blocked} <b>{qty(summary.blockedQty)}</b>
            </span>
          </>
        ) : (
          <span>{t.summary.items(summary.itemCount)}</span>
        )}
        <span>{t.summary.lots(summary.lotCount)}</span>
      </div>
    );
  };

  const openItemRow = items.data?.items.find((row) => row.itemId === openItemId);
  const openLocationRow = locations.data?.items.find((row) => row.locationId === openLocationId);
  const rightTitle =
    view === 'item' ? (
      openItemRow === undefined ? undefined : (
        <>
          <span className="psi-title-code">{openItemRow.itemCode}</span>
          {openItemRow.itemName}
        </>
      )
    ) : openLocationRow === undefined ? undefined : (
      <>
        <span className="psi-title-code">{openLocationRow.locationCode}</span>
        {openLocationRow.locationName}
      </>
    );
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
    if (detail.isPending) return <div ref={rightBox} className="psi-table" aria-busy="true" />;
    if (detail.data.items.length === 0) {
      return (
        <PuEmpty icon="box" title={view === 'item' ? t.empty.itemDetail : t.empty.locationDetail} />
      );
    }

    return (
      <div ref={rightBox} className="psi-table" role="group" aria-label={t.detail.lotNo}>
        <div className="pu-table-wrap">
          <table className="pu-table">
            <thead>
              <tr>
                <th className="fit mid">
                  <button
                    type="button"
                    role="checkbox"
                    className="psi-pick"
                    aria-checked={isPageAllOn}
                    aria-label={t.detail.selectAll}
                    disabled={isBusy || pageLotIds.length === 0}
                    onClick={togglePage}
                  >
                    {isPageAllOn ? <PuIcon name="check" /> : null}
                  </button>
                </th>
                {view === 'location' ? (
                  <>
                    <th className="fit">{t.detail.itemCode}</th>
                    <th className="psi-col-name">{t.detail.itemName}</th>
                  </>
                ) : null}
                <th className={view === 'item' ? undefined : 'fit'}>{t.detail.lotNo}</th>
                {view === 'item' ? <th className="fit">{t.detail.location}</th> : null}
                <th className="num fit">{t.detail.onHand}</th>
                <th className="num fit">{t.detail.available}</th>
                <th className="fit">{t.detail.quality}</th>
              </tr>
            </thead>
            <tbody>
              {detailPage.items.map((row) => {
                const lotId = row.lotId ?? null;
                const isPickable = canReprintBalance(row) && lotId !== null;
                const isPicked = lotId !== null && picked.has(lotId);

                return (
                  <tr
                    key={`${String(row.itemId)}-${String(row.lotId)}-${String(row.locationId)}-${row.ownershipTypeCode}`}
                    className={puCx(
                      isPickable && 'is-pick',
                      (isPicked ||
                        (!isPickable && highlightLotId !== null && lotId === highlightLotId)) &&
                        'is-selected',
                    )}
                    onClick={
                      isPickable && !isBusy
                        ? () => {
                            togglePick(lotId);
                          }
                        : undefined
                    }
                  >
                    <td className="fit mid">
                      {isPickable ? (
                        <button
                          type="button"
                          role="checkbox"
                          className="psi-pick"
                          aria-checked={isPicked}
                          aria-label={t.detail.select(row.lotNo ?? '')}
                          disabled={isBusy}
                          onClick={(event) => {
                            event.stopPropagation();
                            togglePick(lotId);
                          }}
                        >
                          {isPicked ? <PuIcon name="check" /> : null}
                        </button>
                      ) : null}
                    </td>
                    {view === 'location' ? (
                      <>
                        {/* 1024 에서는 품목명 칸을 접는다 — 이름은 코드 칸에 올려 둔다. */}
                        <td className="fit" title={row.itemName}>
                          {row.itemCode}
                        </td>
                        <td className="psi-name psi-col-name" title={row.itemName}>
                          {row.itemName}
                        </td>
                      </>
                    ) : null}
                    <td className={puCx(view === 'item' ? 'psi-lot' : 'fit psi-lot')}>
                      {row.lotNo === null || row.lotNo === undefined ? (
                        t.detail.noLot
                      ) : (
                        <LotNoText lotNo={row.lotNo} />
                      )}
                    </td>
                    {view === 'item' ? <td className="fit">{row.locationCode ?? t.none}</td> : null}
                    <td className="num fit">
                      {qty(row.onHandQty)}
                      {view === 'location' ? ` ${uomOf(row.uomId)}` : ''}
                    </td>
                    <td className="num fit">{qty(row.availableQty)}</td>
                    <td className="fit">
                      {row.qualityStatusCode === null || row.qualityStatusCode === undefined ? (
                        t.none
                      ) : (
                        <PuChip tone={qualityTone(row.qualityStatusCode)}>
                          {qualityOf(row.qualityStatusCode)}
                        </PuChip>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const actionBar = (
    <PuActionBar
      label={t.bar.label}
      lead={
        reprint.progress !== null ? (
          <span className="psi-picked">
            {history.bar.running(reprint.progress.done + 1, reprint.progress.total)}
          </span>
        ) : pickableLots.length === 0 ? undefined : (
          <span className="psi-picked">
            {t.bar.selected} <b>{chosenLots.length}</b> / {pickableLots.length}
          </span>
        )
      }
    >
      <PuButton
        variant="primary"
        icon="print"
        disabled={chosenLots.length === 0 || workerNo === null || isBusy}
        onClick={() => {
          setReasonOpen(true);
        }}
      >
        {history.bar.reprint}
      </PuButton>
    </PuActionBar>
  );

  const rightSection = (
    <PuSection className="psi-right" title={rightTitle} split>
      {detail.data === undefined || detailQuery === null
        ? null
        : summaryLine(detail.data.summary, detail.data.items[0])}
      {detailTable()}
      {detailQuery === null ||
      detail.data === undefined ||
      detail.data.items.length === 0 ? null : (
        <PuPager
          label={t.detail.lotNo}
          total={detail.data.total}
          page={detailPage.page}
          pages={detailPage.pages}
          onPage={detailPage.setPage}
        />
      )}
    </PuSection>
  );

  return (
    <main className="pop-ui psi-screen" aria-label={t.title}>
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

      <PuScreen className="psi-body" actionBar={actionBar}>
        <div className="psi-cols">
          {findBar}
          {leftSection}
          {rightSection}
        </div>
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
