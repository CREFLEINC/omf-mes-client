import { IconButton, AlertBanner, Select } from '@crefle/web-ui';
import type { ManagedWarehouse } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { playErrorTone } from '../../patterns/error-tone';
import { ListLoading } from '../../patterns/list-loading';
import { useResetAfterSend } from '../../patterns/reset-after-send';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { ChoiceRow } from '../../patterns/choice-row';
import { Button } from '../../patterns/button';
import { RejectedNotice } from '../../patterns/rejected-notice';
import { shipTargetOf, useZones } from '../../patterns/locations';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { useBackStep } from '../../patterns/back-step';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useTerminalWarehouse } from '../../patterns/terminal-warehouse';
import { SwitchWarehouseDialog, useWarehouseChoice } from '../../patterns/warehouse-choice';
import { receivesTransfersWithIssues } from '../../patterns/warehouse-types';
import {
  waitingNotice,
  WorkResult,
  useWorkResult,
  workedItemsText,
} from '../../patterns/work-result';
import { CardProblem, CardReason, QtyField, steppedQty, WorkCard } from '../../patterns/work-card';
import { useWorkerSession } from '../../patterns/worker-session';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { rowNumberStyle } from '../../patterns/row-number';
import { TransferArrival } from './arrival';
import { DispatchCancelPanel } from './dispatch-cancel-panel';
import {
  useArrivalWarehouseId,
  useLotBalances,
  unfinishedTransfersKey,
  useUnfinishedTransfers,
  useWarehouses,
  transferWithLot,
  type UnfinishedTransfer,
} from './queries';
import { useSendTransfer } from './send';
import { TransferSheet } from './transfer-sheet';
import { qtyFieldId, TransferTally } from './transfer-tally';
import {
  DEFECT_RETURN,
  MOVE_LABEL,
  NORMAL,
  ARRIVE_LABEL,
  SHIP_LABEL,
  byDestinationOrder,
  canShip,
  heldLines,
  isInterPlant,
  notYetArrived,
  isSameWarehouse,
  mixedSourceWarehouses,
  partLotLines,
  queuedShipsFor,
  sourceEndOf,
  sourcePickOf,
  toShipDraft,
  type DraftLine,
  type TransferType,
  qtyProblemOf,
} from './transfer';
import '../../patterns/scan-result.css';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.stockTransfer;
const wr = messages.workResult;

const TYPES: { value: TransferType; label: string }[] = [
  { value: NORMAL, label: t.type.normal },
  { value: DEFECT_RETURN, label: t.type.defect },
];

export const StockTransferScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { loaded, pendingOf } = useOutbox();
  const send = useSendTransfer();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();

  const [type, setType] = useState<TransferType>(NORMAL);
  const [toWarehouseId, setToWarehouseId] = useState<number | null>(null);
  const [scannedLot, setScannedLot] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [duplicateLotId, setDuplicateLotId] = useState<number | null>(null);
  const [addedLotId, setAddedLotId] = useState<number | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const [selection, setSelection] = useState<{ lotId: number; scanKey: number } | null>(null);
  const [viewLotId, setViewLotId] = useState<number | null>(null);
  const [stockGap, setStockGap] = useState<false | 'noStock' | 'inTransit'>(false);
  const [unknownBusinessUnit, setUnknownBusinessUnit] = useState(false);
  const [lifecycleNotice, setLifecycleNotice] = useState<string | null>(null);
  const [arriving, setArriving] = useState<{
    found: UnfinishedTransfer;
    firstLotId: number | null;
  } | null>(null);
  const [rejected, setRejected] = useState(false);
  const [arrivedIds, setArrivedIds] = useState<ReadonlySet<number>>(new Set());
  const workResult = useWorkResult();
  const [saveFailed, setSaveFailed] = useState(false);
  const [lotBlocked, setLotBlocked] = useState<string | null>(null);
  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  const [elsewhere, setElsewhere] = useState<{ to: ManagedWarehouse; lotNo: string } | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const inFlight = useRef(false);
  const linesRef = useRef<DraftLine[]>([]);
  linesRef.current = lines;

  const warehouses = useWarehouses();
  const sendOnly = receivesTransfersWithIssues(useTerminalWarehouse()?.typeCode);
  const arrivalWarehouseId = useArrivalWarehouseId();
  const { managed, change: changeWarehouse } = useWarehouseChoice();
  const unfinished = useUnfinishedTransfers(sendOnly ? undefined : arrivalWarehouseId);
  const waitingArrivals = useMemo(
    () => notYetArrived(unfinished.data ?? [], pendingOf(ARRIVE_LABEL), arrivedIds),
    [unfinished.data, pendingOf, arrivedIds],
  );
  useResetAfterSend(pendingOf(ARRIVE_LABEL).length, unfinishedTransfersKey);
  const arrivals = sendOnly || unfinished.data === undefined ? undefined : waitingArrivals;
  const arrivalsLoading = !sendOnly && unfinished.isLoading;
  const toZones = useZones(toWarehouseId);
  const foundLot = useScannedLot(scannedLot);
  const balances = useLotBalances(foundLot.data?.lotId ?? null);
  const source = sourceEndOf(lines);
  const lotMissing = scannedLot !== null && foundLot.data === null;
  const itemLabels = useItemLabels(lines.map((line) => line.itemId));

  const toWarehouse = (warehouses.data ?? []).find((each) => each.warehouseId === toWarehouseId);
  const shipLocation = shipTargetOf(toZones.data ?? []);
  const noShipLocation = toWarehouse !== undefined && toZones.isSuccess && shipLocation === null;
  const warehouseOf = (warehouseId: number | undefined) =>
    (warehouses.data ?? []).find((each) => each.warehouseId === warehouseId);
  const held = heldLines(lines);

  const queued = loaded
    ? queuedShipsFor(
        [...pendingOf(SHIP_LABEL), ...pendingOf(MOVE_LABEL)],
        lines.map((line) => line.lotId),
      )
    : 1;

  const sameWarehouse =
    source !== null && toWarehouseId !== null && isSameWarehouse(source.warehouseId, toWarehouseId);
  const mixed = mixedSourceWarehouses(lines);

  const partLots =
    source !== null && isInterPlant(warehouseOf(source.warehouseId), toWarehouse)
      ? partLotLines(lines)
      : [];

  const shipReady =
    canShip(lines, worker !== null, queued) &&
    toWarehouse !== undefined &&
    shipLocation !== null &&
    !sameWarehouse &&
    partLots.length === 0;
  useEffect(() => {
    const lot = foundLot.data;
    const rows = balances.data;

    if (lot === undefined || lot === null || arrivalsLoading) {
      return;
    }

    const arrival =
      linesRef.current.length === 0 ? transferWithLot(arrivals ?? [], lot.lotId) : undefined;
    const receive = (found: UnfinishedTransfer) => {
      setScannedLot(null);
      setScanKey((key) => key + 1);
      signal('confirm');
      setArriving({ found, firstLotId: lot.lotId });
    };

    if (arrival !== undefined && (toWarehouseId === null || balances.isError)) {
      receive(arrival);
      return;
    }
    if (rows === undefined) {
      return;
    }

    const pick = sourcePickOf(rows, warehouses.data ?? []);

    if (arrival !== undefined && (pick.kind !== 'row' || pick.warehouseId !== arrivalWarehouseId)) {
      receive(arrival);
      return;
    }

    setScannedLot(null);
    setScanKey((key) => key + 1);
    setAddedLotId(null);
    setDuplicateLotId(null);

    const notice = lifecycleNoticeOf(lot);

    setLifecycleNotice(notice);

    if (notice !== null) {
      setStockGap(false);
      setUnknownBusinessUnit(false);
      playErrorTone();
      return;
    }

    if (pick.kind !== 'row') {
      setStockGap(pick.kind === 'noStock' || pick.kind === 'inTransit' ? pick.kind : false);
      setUnknownBusinessUnit(pick.kind === 'unknownBusinessUnit');
      playErrorTone();
      return;
    }

    const at = pick.row;
    const { locationId: fromLocationId, warehouseId, businessUnitId } = pick;

    setStockGap(false);
    setUnknownBusinessUnit(false);

    if (linesRef.current.some((each) => each.lotId === lot.lotId)) {
      setDuplicateLotId(lot.lotId);
      signal('warn');
      return;
    }

    const to =
      warehouseId === arrivalWarehouseId
        ? undefined
        : managed.find((each) => each.warehouseId === warehouseId);

    if (to !== undefined) {
      setElsewhere({ to, lotNo: lot.lotNo });
      playErrorTone();
      return;
    }

    setAddedLotId(lot.lotId);
    signal('confirm');
    setLines((current) =>
      current.some((each) => each.lotId === lot.lotId)
        ? current
        : [
            ...current,
            {
              lotId: lot.lotId,
              lotNo: lot.lotNo,
              itemId: lot.itemId,
              uomId: at.uomId,
              fromLocationId,
              warehouseId,
              businessUnitId,
              onHandQty: at.onHandQty,
              held: lot.held === true,
              qty: String(at.onHandQty),
            },
          ],
    );
  }, [
    foundLot.data,
    balances.data,
    balances.isError,
    warehouses.data,
    arrivals,
    arrivalsLoading,
    arrivalWarehouseId,
    toWarehouseId,
    managed,
  ]);

  const notFound = lotMissing;

  useEffect(() => {
    if (notFound) {
      setScanKey((key) => key + 1);
      playErrorTone();
    }
  }, [notFound]);

  const sendField = useScanField({
    onScan: (value) => {
      setViewLotId(null);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setStockGap(false);
      setUnknownBusinessUnit(false);
      setLifecycleNotice(null);
      workResult.clear();
      setScannedLot(value.trim());
    },
  });

  const nameOf = (line: DraftLine): string =>
    t.from.name(itemLabels.get(line.itemId)?.itemCode ?? '', line.lotNo);

  const clearLines = () => {
    setLines([]);
    setScannedLot(null);
    setAddedLotId(null);
    setDuplicateLotId(null);
    setStockGap(false);
  };
  const holding = arriving === null && lines.length > 0;
  useBackStep(holding && rejected, clearLines);
  const unsavedGuard = useUnsavedGuard(holding && !rejected, clearLines);
  useBackStep(viewLotId !== null, () => {
    setViewLotId(null);
  });
  useBackStep(cancelling, () => {
    setCancelling(false);
  });

  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  const keypadAt = lines.findIndex((line) => line.lotId === keypadFor);
  const keypad = keypadAt === -1 ? null : { line: lines[keypadAt] as DraftLine };

  const restart = () => {
    setLines([]);
    setScannedLot(null);
    setArriving(null);
    setRejected(false);
    setSaveFailed(false);
    setLotBlocked(null);
    setAddedLotId(null);
    setDuplicateLotId(null);
    setViewLotId(null);
    setStockGap(false);
    setUnknownBusinessUnit(false);
    setLifecycleNotice(null);
    void unfinished.refetch();
  };

  const ship = async () => {
    if (worker === null || toWarehouse === undefined || shipLocation === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);
    setLotBlocked(null);
    workResult.clear();

    try {
      if (source === null) {
        return;
      }

      const draft = toShipDraft(
        type,
        source,
        { warehouseId: toWarehouse.warehouseId, businessUnitId: toWarehouse.businessUnitId },
        shipLocation.locationId,
        lines,
        new Date(),
        worker.workerNo,
        toWarehouse.warehouseName,
      );

      const result = await send(draft);

      if (result.kind === 'notSaved') {
        setSaveFailed(true);
        return;
      }
      if (result.kind === 'lotBlocked') {
        setLotBlocked(result.message);
        return;
      }
      if (result.kind === 'rejected') {
        setRejected(true);
        return;
      }

      const what = workedItemsText(
        lines.map((line) => ({
          itemId: line.itemId,
          itemCode: itemLabels.get(line.itemId)?.itemCode ?? '',
          qty: Number(line.qty),
          uom: uomOf(line.uomId),
        })),
      );

      void unfinished.refetch();
      setLines([]);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setKeypadFor(null);
      workResult.show(
        result.kind === 'held'
          ? waitingNotice(what)
          : { tone: 'done', title: wr.shipped(what), body: toWarehouse.warehouseName },
      );
      sendField.focus({ preventScroll: true });
    } finally {
      inFlight.current = false;
    }
  };

  if (cancelling) {
    return (
      <DispatchCancelPanel
        onLeave={() => {
          setCancelling(false);
        }}
      />
    );
  }

  if (arriving !== null) {
    return (
      <TransferArrival
        key={arriving.found.transfer.stockTransferId}
        found={arriving.found}
        firstLotId={arriving.firstLotId}
        nextLabel={t.another}
        onLeave={restart}
        onDone={(stockTransferId, notice) => {
          setArrivedIds((current) => new Set(current).add(stockTransferId));
          restart();
          workResult.show(notice);
        }}
      />
    );
  }

  if (rejected) {
    return (
      <div className="stock-transfer with-bottom-action-bar">
        <RejectedNotice title={t.rejected.title} />
        <BottomActionBar primary={{ label: t.another, onClick: restart }} />
      </div>
    );
  }

  const itemOf = (line: DraftLine) => ({
    itemCode: itemLabels.get(line.itemId)?.itemCode ?? '',
    itemName: itemLabels.get(line.itemId)?.itemName ?? '',
  });
  const setQty = (lotId: number, value: string) => {
    setLines((current) =>
      current.map((each) => (each.lotId === lotId ? { ...each, qty: value } : each)),
    );
  };
  const warehouseNameOf = (warehouseId: number) =>
    (warehouses.data ?? []).find((each) => each.warehouseId === warehouseId)?.warehouseName ?? null;
  const viewed = lines.find((line) => line.lotId === viewLotId) ?? null;
  const added = lines.find((line) => line.lotId === addedLotId) ?? null;
  const duplicateAt = lines.findIndex((line) => line.lotId === duplicateLotId);

  const rejectOf = (): { title: string; body: string | null; clear: () => void } | null => {
    if (foundLot.isError) {
      return {
        title: failureText(foundLot.error, t.from.loadFailed) ?? t.from.loadFailed,
        body: null,
        clear: () => setScannedLot(null),
      };
    }
    if (notFound && scannedLot !== null) {
      return { title: t.scan.unknown, body: scannedLot, clear: () => setScannedLot(null) };
    }
    if (lifecycleNotice !== null) {
      return { title: lifecycleNotice, body: null, clear: () => setLifecycleNotice(null) };
    }
    if (stockGap === 'inTransit') {
      return {
        title: t.from.inTransit,
        body: sendOnly
          ? t.from.inTransitAtReceipt
          : lines.length > 0
            ? t.from.inTransitWhileSending
            : t.from.inTransitWhy,
        clear: () => setStockGap(false),
      };
    }
    if (stockGap) {
      return { title: t.from.noStock, body: null, clear: () => setStockGap(false) };
    }
    if (unknownBusinessUnit) {
      return {
        title: t.from.unknownBusinessUnit,
        body: t.from.unknownBusinessUnitWhy,
        clear: () => setUnknownBusinessUnit(false),
      };
    }

    return null;
  };
  const reject = rejectOf();

  const selected = lines.find((line) => line.lotId === selection?.lotId) ?? null;
  const picksLine = selection?.scanKey === scanKey && selected !== null;
  const cardLine = picksLine
    ? selected
    : ((duplicateAt >= 0 ? lines[duplicateAt] : added) ?? lines.at(-1) ?? null);
  const cardProblem = cardLine === null ? null : qtyProblemOf(cardLine);
  const checkingScan =
    scannedLot !== null && (foundLot.isPending || (foundLot.data && arrivalsLoading));
  const closeNotice = (onClick: () => void) => (
    <IconButton icon="close" size="md" aria-label={t.scan.close} onClick={onClick} />
  );
  const editQty = (lotId: number) => {
    setSelection({ lotId, scanKey });
    setKeypadFor(lotId);
  };

  const card = checkingScan ? (
    <p role="status">{t.scan.checking}</p>
  ) : reject !== null && !picksLine ? (
    <WorkCard
      label={t.tally.title}
      status={{ tone: 'error', title: reject.title }}
      item={null}
      action={closeNotice(reject.clear)}
    >
      {reject.body === null ? null : <CardReason reason={reject.body} />}
    </WorkCard>
  ) : cardLine === null ? null : (
    <WorkCard
      label={itemOf(cardLine).itemCode}
      status={
        cardLine.lotId === duplicateLotId
          ? { tone: 'warning', title: t.result.duplicate(duplicateAt + 1) }
          : cardLine.lotId === addedLotId
            ? { tone: 'success', title: t.result.added }
            : null
      }
      action={
        cardLine.lotId === duplicateLotId
          ? closeNotice(() => {
              setDuplicateLotId(null);
            })
          : undefined
      }
      item={{
        code: itemOf(cardLine).itemCode,
        name: itemOf(cardLine).itemName,
        lot: <span data-full-lot={cardLine.lotNo}>LOT {cardLine.lotNo}</span>,
      }}
    >
      <QtyField
        field={
          <input
            id={qtyFieldId(cardLine.lotId)}
            aria-label={t.from.qtyLabel(nameOf(cardLine))}
            aria-invalid={cardProblem === null ? undefined : true}
            inputMode="none"
            autoComplete="off"
            value={cardLine.qty}
            onFocus={() => {
              editQty(cardLine.lotId);
            }}
            onClick={() => {
              editQty(cardLine.lotId);
            }}
            onChange={(event) => {
              setQty(cardLine.lotId, event.target.value);
            }}
          />
        }
        unitName={uomOf(cardLine.uomId)}
        canMinus={Number(cardLine.qty) > 1}
        canPlus={(Number(cardLine.qty) || 0) + 1 <= cardLine.onHandQty}
        onStep={(delta) => {
          setSelection({ lotId: cardLine.lotId, scanKey });
          setQty(cardLine.lotId, steppedQty(cardLine.qty, delta));
        }}
      />
      {cardProblem === null ? null : (
        <CardProblem>
          {cardProblem === 'overStock'
            ? t.from.problem.overStock(String(cardLine.onHandQty))
            : t.from.problem[cardProblem]}
        </CardProblem>
      )}
    </WorkCard>
  );

  const toWarehouseOptions = (warehouses.data ?? [])
    .filter((each) => !each.isExternal)
    .filter((each) => source === null || each.warehouseId !== source.warehouseId)
    .sort(byDestinationOrder)
    .map((each) => ({
      value: String(each.warehouseId),
      label: `${each.warehouseCode} ${each.warehouseName}`,
    }));

  const sendPanel = (
    <div className="stock-transfer__send">
      <ChoiceRow label={t.type.legend} options={TYPES} value={type} onChange={setType} />

      <div className="stock-transfer__dest-field">
        <label htmlFor="stock-transfer-to-warehouse">{t.to.warehouseLabel}</label>
        <Select
          id="stock-transfer-to-warehouse"
          size="md"
          placeholder={t.to.warehousePlaceholder}
          value={toWarehouseId === null ? null : String(toWarehouseId)}
          onChange={(value) => {
            setToWarehouseId(Number(value));
          }}
          options={toWarehouseOptions}
        />
      </div>
      {warehouses.isError ? (
        <FailureBanner
          variant="error"
          title={failureText(warehouses.error, t.to.warehouseLoadFailed)}
        />
      ) : null}
      {toZones.isError ? (
        <FailureBanner variant="error" title={failureText(toZones.error, t.to.loadFailed)} />
      ) : null}

      {noShipLocation ? (
        <AlertBanner variant="error" title={t.to.noShipLocation}>
          {t.to.noShipLocationWhy}
        </AlertBanner>
      ) : null}
      {sameWarehouse ? (
        <AlertBanner variant="error" title={t.to.sameWarehouse}>
          {t.to.sameWarehouseWhy}
        </AlertBanner>
      ) : null}
      {mixed ? <AlertBanner variant="error" title={t.from.mixedWarehouse} /> : null}
      {partLots.length > 0 ? (
        <AlertBanner variant="error" title={t.to.wholeLotOnly}>
          {t.to.wholeLotOnlyWhy}
        </AlertBanner>
      ) : null}
      {held.length > 0 ? (
        <AlertBanner variant="warning" title={t.hold.title(held.length)}>
          {t.hold.description}
        </AlertBanner>
      ) : null}

      {lines.length === 0 ? (
        <Button
          variant="outlined"
          size="md"
          className="stock-transfer__cancel-open"
          onClick={() => {
            restart();
            workResult.clear();
            setCancelling(true);
          }}
        >
          {t.dispatchCancel.open}
        </Button>
      ) : (
        <TransferTally
          lines={lines}
          itemOf={itemOf}
          uomOf={uomOf}
          nameOf={nameOf}
          currentLotId={cardLine?.lotId ?? null}
          {...(cardLine === null || (reject !== null && !picksLine)
            ? {}
            : { editingLotId: cardLine.lotId })}
          onSelect={editQty}
          duplicateLotId={duplicateLotId}
          focusKey={scanKey}
          onQty={setQty}
          onKeypad={setKeypadFor}
          onOpen={setViewLotId}
        />
      )}
    </div>
  );

  const arrivalSection = (
    <section className="stock-transfer__arrivals" aria-label={t.unfinished.legend}>
      {(arrivals ?? []).length === 0 ? null : (
        <h2 className="stock-transfer__arrivals-title">{t.unfinished.legend}</h2>
      )}
      {unfinished.isPending ? <ListLoading label={t.unfinished.loading} rows={2} /> : null}
      {unfinished.isError ? (
        <FailureBanner
          variant="warning"
          title={failureText(unfinished.error, t.unfinished.loadFailed)}
        />
      ) : null}
      {!online ? <p className="stock-transfer__note">{t.unfinished.offline}</p> : null}
      {unfinished.isSuccess && waitingArrivals.length === 0 ? (
        <EmptyList text={t.unfinished.none} compact />
      ) : null}
      {waitingArrivals.length === 0 ? null : (
        <div className="list-box">
          <table className="transfer-tally__table" style={rowNumberStyle(waitingArrivals.length)}>
            <colgroup>
              <col className="transfer-tally__col-no" />
              <col />
              <col className="stock-transfer__col-resume" />
            </colgroup>
            <tbody>
              {waitingArrivals.map((each, index) => (
                <tr key={each.transfer.stockTransferId}>
                  <td className="transfer-tally__no">{index + 1}</td>
                  <td className="transfer-tally__item transfer-tally__item--static">
                    <span className="transfer-tally__code">
                      {t.unfinished.item(each.transfer.stockTransferNo, each.lines.length)}
                    </span>
                    <span className="transfer-tally__name">
                      {t.arrive.route(
                        warehouseNameOf(each.transfer.fromWarehouseId) ?? '',
                        warehouseNameOf(each.transfer.toWarehouseId) ?? '',
                      )}
                    </span>
                  </td>
                  <td className="stock-transfer__resume">
                    <Button
                      variant="outlined"
                      size="sm"
                      onClick={() => {
                        workResult.clear();
                        setArriving({ found: each, firstLotId: null });
                      }}
                    >
                      {t.unfinished.resume}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  return (
    <div
      className={
        keypad === null
          ? 'stock-transfer with-bottom-action-bar'
          : 'stock-transfer with-bottom-action-bar docked-pad-open'
      }
    >
      <ScanZone field={sendField} label={t.scan.label} prompt={t.scan.prompt} />
      {card === null ? null : <div className="stock-transfer__card">{card}</div>}
      <WorkResult result={workResult} />
      {saveFailed ? (
        <AlertBanner
          variant="error"
          title={t.saveFailed.title}
          onDismiss={() => setSaveFailed(false)}
          dismissLabel={t.scan.close}
        >
          {t.saveFailed.description}
        </AlertBanner>
      ) : null}
      {lotBlocked !== null ? (
        <AlertBanner
          variant="error"
          title={t.lotBlocked.title}
          onDismiss={() => setLotBlocked(null)}
          dismissLabel={t.scan.close}
        >
          <p>{lotBlocked}</p>
          <p>{t.lotBlocked.description}</p>
        </AlertBanner>
      ) : null}

      {sendPanel}
      {sendOnly || lines.length > 0 ? null : arrivalSection}

      <BottomActionBar
        primary={{
          label: t.submitShip(lines.length),
          disabled: !shipReady,
          onClick: () => void ship(),
        }}
      />

      {viewed === null ? null : (
        <TransferSheet
          line={viewed}
          item={itemOf(viewed)}
          fromWarehouse={warehouseNameOf(viewed.warehouseId)}
          uom={uomOf(viewed.uomId)}
          onRemove={() => {
            setLines((current) => current.filter((each) => each.lotId !== viewed.lotId));
            setViewLotId(null);
            setAddedLotId(null);
            setDuplicateLotId(null);
          }}
          onDismiss={() => {
            setViewLotId(null);
          }}
        />
      )}

      {keypad === null ? null : (
        <DockedNumberPad
          head={nameOf(keypad.line)}
          fieldId={qtyFieldId(keypad.line.lotId)}
          value={keypad.line.qty}
          onChange={(value) => {
            setQty(keypad.line.lotId, value);
          }}
          onClose={() => {
            setKeypadFor(null);
          }}
          allowDecimal
        />
      )}
      {elsewhere === null ? null : (
        <SwitchWarehouseDialog
          to={elsewhere.to}
          scanned="lot"
          losesWork={lines.length > 0}
          onCancel={() => {
            setElsewhere(null);
          }}
          onProceed={() => {
            setElsewhere(null);
            changeWarehouse(elsewhere.to.warehouseId);
            if (toWarehouseId === elsewhere.to.warehouseId) setToWarehouseId(null);
            clearLines();
            setScannedLot(elsewhere.lotNo);
          }}
        />
      )}
      {unsavedGuard}
    </div>
  );
};
