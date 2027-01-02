import { AlertBanner, Icon, IconButton, Select } from '@crefle/web-ui';
import type { ManagedWarehouse } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { playErrorTone } from '../../patterns/error-tone';
import { useResetAfterSend } from '../../patterns/reset-after-send';
import { signal } from '../../patterns/scan-feedback';
import { Steady } from '../../patterns/steady';
import { ScanZone } from '../../patterns/scan-zone';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { RejectedNotice } from '../../patterns/rejected-notice';
import { locationNameOrCode } from '../../patterns/location-label';
import {
  isStockableLocation,
  shipTargetOf,
  useLocationByCodeAnywhere,
  useLocationNames,
  useZones,
  type Location,
} from '../../patterns/locations';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { useBackStep } from '../../patterns/back-step';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useScanField } from '../../patterns/use-scan-field';
import { useNextScan, useWaitingScans } from '../../patterns/waiting-scans';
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
import { TransferArrival } from './arrival';
import { DispatchCancelPanel } from './dispatch-cancel-panel';
import { cancellableKeys, useCancellableTransfers } from './dispatch-cancel-queries';
import { MoveList } from './move-list';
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
  MOVE_LABEL,
  ARRIVE_LABEL,
  SHIP_LABEL,
  byDestinationOrder,
  canMove,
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
  toMoveDraft,
  toShipDraft,
  type DraftLine,
  qtyProblemOf,
} from './transfer';
import './screen.css';
import '../../patterns/list-box.css';
import '../../patterns/place-row.css';

const t = messages.stockTransfer;
const wr = messages.workResult;

type Destination = number | 'inside' | null;

type PlaceProblem =
  | {
      kind:
        | 'noWarehouse'
        | 'destinationChosen'
        | 'otherWarehouse'
        | 'notStockable'
        | 'notMyWarehouse'
        | 'otherStock'
        | 'alreadyThere';
    }
  | { kind: 'samePlace'; no: number };

export const StockTransferScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { loaded, pendingOf } = useOutbox();
  const send = useSendTransfer();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();

  const [destination, setDestination] = useState<Destination>(null);
  const [place, setPlace] = useState<Location | null>(null);
  const [placePicked, setPlacePicked] = useState(false);
  const [problem, setProblem] = useState<PlaceProblem | null>(null);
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
    nextScans: readonly string[];
  } | null>(null);
  const [sending, setSending] = useState(false);
  const scans = useWaitingScans();
  const takeWaitingScans = scans.takeAll;
  const [rejected, setRejected] = useState(false);
  const [arrivedIds, setArrivedIds] = useState<ReadonlySet<number>>(new Set());
  const workResult = useWorkResult();
  const [saveFailed, setSaveFailed] = useState(false);
  const [lotBlocked, setLotBlocked] = useState<string | null>(null);
  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  const [elsewhere, setElsewhere] = useState<{
    to: ManagedWarehouse;
    scanned: 'lot' | 'location';
    code: string;
  } | null>(null);
  const [view, setView] = useState<'arrivals' | 'sent' | null>(null);
  const inFlight = useRef(false);
  const linesRef = useRef<DraftLine[]>([]);
  linesRef.current = lines;
  const placeRef = useRef<Location | null>(null);
  placeRef.current = place;

  const warehouses = useWarehouses();
  const sendOnly = receivesTransfersWithIssues(useTerminalWarehouse()?.typeCode);
  const myWarehouseId = useArrivalWarehouseId();
  const inside = destination === 'inside' && typeof myWarehouseId === 'number';
  const toWarehouseId = typeof destination === 'number' ? destination : null;
  const { managed, change: changeWarehouse } = useWarehouseChoice();
  const unfinished = useUnfinishedTransfers(sendOnly ? undefined : myWarehouseId);
  const sent = useCancellableTransfers(myWarehouseId ?? null);
  const waitingArrivals = useMemo(
    () => notYetArrived(unfinished.data ?? [], pendingOf(ARRIVE_LABEL), arrivedIds),
    [unfinished.data, pendingOf, arrivedIds],
  );
  useResetAfterSend(pendingOf(ARRIVE_LABEL).length, unfinishedTransfersKey);
  useResetAfterSend(pendingOf(SHIP_LABEL).length, cancellableKeys.all);
  const arrivals = sendOnly || unfinished.data === undefined ? undefined : waitingArrivals;
  const arrivalsLoading = !sendOnly && unfinished.isLoading;
  const refreshArrivals = unfinished.refetch;
  const [refreshedKey, setRefreshedKey] = useState<number | null>(null);
  const toZones = useZones(toWarehouseId);
  const foundLot = useScannedLot(scannedLot);
  const balances = useLotBalances(foundLot.data?.lotId ?? null);
  const source = sourceEndOf(lines);
  const lotMissing = scannedLot !== null && foundLot.data === null;
  const scannedPlace = useLocationByCodeAnywhere(lotMissing ? scannedLot : null);
  const placeNames = useLocationNames(inside ? lines.map((line) => line.fromLocationId) : []);
  const itemLabels = useItemLabels([
    ...lines.map((line) => line.itemId),
    ...(foundLot.data ? [foundLot.data.itemId] : []),
  ]);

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

  const canStayInside =
    typeof myWarehouseId === 'number' && lines.every((line) => line.warehouseId === myWarehouseId);

  const ready = inside
    ? canMove(lines, place?.locationId ?? null, worker !== null, queued)
    : canShip(lines, worker !== null, queued) &&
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
      setArriving({ found, firstLotId: lot.lotId, nextScans: takeWaitingScans() });
    };

    if (arrival !== undefined && (destination === null || balances.isError)) {
      receive(arrival);
      return;
    }
    if (rows === undefined) {
      return;
    }

    const here = sourcePickOf(
      rows.filter((row) => row.warehouseId === myWarehouseId),
      warehouses.data ?? [],
    );
    if (
      arrival === undefined &&
      here.kind === 'inTransit' &&
      !sendOnly &&
      refreshedKey !== scanKey
    ) {
      void refreshArrivals().finally(() => {
        setRefreshedKey(scanKey);
      });
      return;
    }

    const pick = here.kind === 'row' ? here : sourcePickOf(rows, warehouses.data ?? []);

    if (arrival !== undefined && here.kind !== 'row') {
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
      warehouseId === myWarehouseId
        ? undefined
        : managed.find((each) => each.warehouseId === warehouseId);

    if (to !== undefined) {
      setElsewhere({ to, scanned: 'lot', code: lot.lotNo });
      playErrorTone();
      return;
    }

    if (typeof myWarehouseId === 'number' && warehouseId !== myWarehouseId) {
      if (here.kind === 'inTransit') {
        setStockGap('inTransit');
      } else {
        setProblem({ kind: inside ? 'notMyWarehouse' : 'otherStock' });
      }
      playErrorTone();
      return;
    }

    if (inside && placeRef.current?.locationId === fromLocationId) {
      setProblem({ kind: 'alreadyThere' });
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
    refreshArrivals,
    refreshedKey,
    scanKey,
    sendOnly,
    myWarehouseId,
    destination,
    inside,
    managed,
    takeWaitingScans,
  ]);

  useEffect(() => {
    const found = scannedPlace.data;

    if (!lotMissing || found === undefined || found === null) {
      return;
    }

    const refuse = (why: PlaceProblem) => {
      setProblem(why);
      playErrorTone();
    };

    setScannedLot(null);
    setScanKey((key) => key + 1);

    if (typeof myWarehouseId !== 'number') {
      refuse({ kind: 'noWarehouse' });
      return;
    }

    if (toWarehouseId !== null) {
      refuse({ kind: 'destinationChosen' });
      return;
    }

    if (found.warehouseId !== myWarehouseId) {
      const to =
        linesRef.current.length > 0
          ? undefined
          : managed.find((each) => each.warehouseId === found.warehouseId);

      if (to === undefined) {
        refuse({ kind: 'otherWarehouse' });
        return;
      }

      setElsewhere({ to, scanned: 'location', code: found.locationCode });
      playErrorTone();
      return;
    }

    if (!found.isActive || !isStockableLocation(found)) {
      refuse({ kind: 'notStockable' });
      return;
    }

    if (linesRef.current.some((line) => line.warehouseId !== myWarehouseId)) {
      refuse({ kind: 'notMyWarehouse' });
      return;
    }

    const same = linesRef.current.findIndex((line) => line.fromLocationId === found.locationId);

    if (same !== -1) {
      refuse({ kind: 'samePlace', no: same + 1 });
      return;
    }

    setDestination('inside');
    setPlace(found);
    setPlacePicked(true);
    signal('confirm');
  }, [scannedPlace.data, lotMissing, myWarehouseId, toWarehouseId, managed]);

  const notFound = lotMissing && scannedPlace.data === null;

  useEffect(() => {
    if (notFound) {
      setScanKey((key) => key + 1);
      playErrorTone();
    }
  }, [notFound]);

  const checkingScan =
    scannedLot !== null &&
    (foundLot.isPending ||
      (foundLot.data && (arrivalsLoading || !balances.isError)) ||
      (lotMissing && (scannedPlace.isPending || scannedPlace.data != null)));

  useNextScan(
    scans,
    Boolean(checkingScan) || sending || rejected || arriving !== null || elsewhere !== null,
    (code) => {
      setView(null);
      setProblem(null);
      setPlacePicked(false);
      setViewLotId(null);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setStockGap(false);
      setUnknownBusinessUnit(false);
      setLifecycleNotice(null);
      workResult.clear();
      setScannedLot(code);
    },
  );

  const sendField = useScanField({
    onScan: (value) => {
      scans.add(value.trim());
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
    setProblem(null);
    setPlacePicked(false);
    setPlace(null);
    setDestination((current) => (current === 'inside' ? null : current));
  };
  useBackStep(inside && lines.length === 0, clearLines);
  const holding = arriving === null && lines.length > 0;
  useBackStep(holding && rejected, clearLines);
  const unsavedGuard = useUnsavedGuard(holding && !rejected, clearLines);
  useBackStep(viewLotId !== null, () => {
    setViewLotId(null);
  });
  useBackStep(view !== null, () => {
    setView(null);
  });

  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  const keypadAt = lines.findIndex((line) => line.lotId === keypadFor);
  const keypad = keypadAt === -1 ? null : { line: lines[keypadAt] as DraftLine };

  const restart = () => {
    clearLines();
    setArriving(null);
    setRejected(false);
    setSaveFailed(false);
    setLotBlocked(null);
    setViewLotId(null);
    setUnknownBusinessUnit(false);
    setLifecycleNotice(null);
    void unfinished.refetch();
  };

  const draftOf = (workerNo: string) => {
    if (inside) {
      return place === null ? null : toMoveDraft(myWarehouseId, place, lines, new Date(), workerNo);
    }

    return source === null || toWarehouse === undefined || shipLocation === null
      ? null
      : toShipDraft(
          source,
          { warehouseId: toWarehouse.warehouseId, businessUnitId: toWarehouse.businessUnitId },
          shipLocation.locationId,
          lines,
          new Date(),
          workerNo,
          toWarehouse.warehouseName,
        );
  };

  const submit = async () => {
    const draft = worker === null ? null : draftOf(worker.workerNo);

    if (draft === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSending(true);
    setSaveFailed(false);
    setLotBlocked(null);
    workResult.clear();

    try {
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
      void sent.refetch();
      clearLines();
      setKeypadFor(null);
      workResult.show(
        result.kind === 'held'
          ? waitingNotice(what)
          : inside && place !== null
            ? { tone: 'done', title: wr.moved(what), body: wr.at(locationNameOrCode(place)) }
            : { tone: 'done', title: wr.shipped(what), body: toWarehouse?.warehouseCode ?? null },
      );
      sendField.focus({ preventScroll: true });
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  if (view === 'sent') {
    return (
      <DispatchCancelPanel
        onLeave={() => {
          setView(null);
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
        nextScans={arriving.nextScans}
        nextLabel={t.another}
        onLeave={restart}
        onDone={(stockTransferId, notice) => {
          setArrivedIds((current) => new Set(current).add(stockTransferId));
          setView(null);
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

  const rejectOf = (): {
    title: string;
    detail?: string;
    body: string | null;
    clear: () => void;
  } | null => {
    if (foundLot.isError) {
      return {
        title: failureText(foundLot.error, t.from.loadFailed) ?? t.from.loadFailed,
        body: null,
        clear: () => setScannedLot(null),
      };
    }
    if (notFound && scannedLot !== null) {
      return {
        title: t.scan.unknown,
        detail: t.scan.scannedLabel(scannedLot),
        body: null,
        clear: () => setScannedLot(null),
      };
    }
    if (scannedPlace.isError) {
      return {
        title:
          failureText(scannedPlace.error, t.inside.placeLoadFailed) ?? t.inside.placeLoadFailed,
        body: null,
        clear: () => setScannedLot(null),
      };
    }
    if (problem !== null) {
      const why = t.inside.problem;
      const clear = () => setProblem(null);

      if (problem.kind === 'samePlace') {
        return { title: why.samePlace(problem.no), body: null, clear };
      }
      if (problem.kind === 'alreadyThere') {
        return { title: why.alreadyThere, body: null, clear };
      }

      return { title: why[problem.kind], body: why[`${problem.kind}Why`], clear };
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
  const closeNotice = (onClick: () => void) => (
    <IconButton icon="close" size="md" aria-label={t.scan.close} onClick={onClick} />
  );
  const editQty = (lotId: number) => {
    setSelection({ lotId, scanKey });
    setKeypadFor(lotId);
  };

  const card =
    reject !== null && !picksLine ? (
      <WorkCard
        label={inside ? t.inside.title : t.tally.title}
        status={{ tone: 'error', title: reject.title, details: [reject.detail ?? null] }}
        item={null}
        action={closeNotice(reject.clear)}
      >
        {reject.body === null ? null : <CardReason reason={reject.body} />}
      </WorkCard>
    ) : cardLine === null ? (
      placePicked && place !== null ? (
        <WorkCard
          label={t.inside.place}
          status={{ tone: 'success', title: t.inside.placePicked(locationNameOrCode(place)) }}
          item={null}
        />
      ) : null
    ) : (
      <WorkCard
        label={itemOf(cardLine).itemCode}
        status={
          cardLine.lotId === duplicateLotId
            ? { tone: 'warning', title: t.result.duplicate(duplicateAt + 1) }
            : cardLine.lotId === addedLotId
              ? { tone: 'success', title: inside ? t.inside.added : t.result.added }
              : placePicked && place !== null
                ? { tone: 'success', title: t.inside.placePicked(locationNameOrCode(place)) }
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
    .filter((each) => !canStayInside || each.warehouseId !== myWarehouseId)
    .sort(byDestinationOrder)
    .map((each) => ({
      value: String(each.warehouseId),
      label: `${each.warehouseCode} ${each.warehouseName}`,
    }));

  const warehouseCodeOf = (warehouseId: number) => warehouseOf(warehouseId)?.warehouseCode ?? '';
  const arrivalFailure = unfinished.isError ? (
    <FailureBanner
      variant="warning"
      title={failureText(unfinished.error, t.unfinished.loadFailed)}
    />
  ) : null;

  const sendPanel = (
    <div className="stock-transfer__send">
      <div className="list-box stock-transfer__dest-field">
        <label htmlFor="stock-transfer-to-warehouse">{t.to.warehouseLabel}</label>
        <Select
          id="stock-transfer-to-warehouse"
          size="md"
          placeholder={t.to.warehousePlaceholder}
          value={destination === null ? null : String(destination)}
          onChange={(value) => {
            setDestination(value === 'inside' ? 'inside' : Number(value));
            setPlace(null);
            setPlacePicked(false);
            setProblem(null);
          }}
          options={
            canStayInside
              ? [
                  {
                    value: 'inside',
                    label: t.inside.option,
                  },
                  ...toWarehouseOptions,
                ]
              : toWarehouseOptions
          }
        />
      </div>
      {inside ? (
        <section className="list-box" aria-label={t.inside.place}>
          <p className="place-row">
            <span className="place-row__label">{t.inside.place}</span>
            {place === null ? (
              <span className="place-row__value place-row__value--empty">
                {t.inside.placeEmpty}
              </span>
            ) : (
              <strong className="place-row__value">{locationNameOrCode(place)}</strong>
            )}
          </p>
        </section>
      ) : null}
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
        <>
          {inside ? null : (
            <div className="list-box">
              {sendOnly ? null : (
                <button
                  type="button"
                  className="stock-transfer__go"
                  onClick={() => {
                    workResult.clear();
                    setView('arrivals');
                  }}
                >
                  <Icon name="move_to_inbox" size={22} />
                  <span>{t.unfinished.legend}</span>
                  {unfinished.isSuccess ? <b>{t.tally.total(waitingArrivals.length)}</b> : null}
                  <Icon name="chevron_right" size={22} />
                </button>
              )}
              <button
                type="button"
                className="stock-transfer__go"
                onClick={() => {
                  restart();
                  workResult.clear();
                  setView('sent');
                }}
              >
                <Icon name="outbox" size={22} />
                <span>{t.dispatchCancel.legend}</span>
                {sent.isSuccess ? <b>{t.tally.total(sent.data.length)}</b> : null}
                <Icon name="chevron_right" size={22} />
              </button>
            </div>
          )}
          {sendOnly || inside ? null : arrivalFailure}
          {card === null ? <EmptyList compact icon="barcode_scanner" text={t.start} /> : null}
        </>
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
          onOpen={setViewLotId}
          {...(inside
            ? {
                title: t.inside.title,
                place: {
                  label: t.inside.from,
                  of: (line: DraftLine) => placeNames.get(line.fromLocationId) ?? '',
                },
              }
            : {})}
        />
      )}
    </div>
  );

  const arrivalList = (
    <>
      {arrivalFailure}
      {!online ? <p className="stock-transfer__note">{t.unfinished.offline}</p> : null}
      {unfinished.isError ? null : unfinished.isPending ? (
        <p className="stock-transfer__note" role="status">
          {t.unfinished.loading}
        </p>
      ) : (
        <MoveList
          title={t.unfinished.legend}
          none={t.unfinished.none}
          moves={waitingArrivals}
          whereOf={(transfer, at) =>
            typeof myWarehouseId === 'number'
              ? t.unfinished.sentFrom(warehouseCodeOf(transfer.fromWarehouseId), at)
              : `${t.arrive.route(warehouseCodeOf(transfer.fromWarehouseId), warehouseCodeOf(transfer.toWarehouseId))}, ${at}`
          }
          action={t.unfinished.receive}
          actionOf={t.unfinished.receiveOf}
          onChoose={(found) => {
            workResult.clear();
            setArriving({ found, firstLotId: null, nextScans: [] });
          }}
        />
      )}
    </>
  );

  return (
    <div
      className={
        keypad === null
          ? 'stock-transfer with-bottom-action-bar'
          : 'stock-transfer with-bottom-action-bar docked-pad-open'
      }
    >
      <ScanZone
        field={sendField}
        label={t.scan.label}
        prompt={t.scan.prompt}
        checking={checkingScan ? t.scan.checking : null}
      />
      <Steady holds={checkingScan}>
        {card === null ? null : <div className="stock-transfer__card">{card}</div>}
      </Steady>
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

      {view === 'arrivals' ? arrivalList : sendPanel}

      {view === 'arrivals' ? null : (
        <BottomActionBar
          primary={{
            label: inside ? t.inside.submit : t.submitShip,
            note: lines.length === 0 ? undefined : t.submitCount(lines.length),
            disabled: !ready || Boolean(checkingScan) || scans.waiting.length > 0,
            onClick: () => void submit(),
          }}
        />
      )}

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
          scanned={elsewhere.scanned}
          losesWork={lines.length > 0}
          onCancel={() => {
            setElsewhere(null);
          }}
          onProceed={() => {
            setElsewhere(null);
            changeWarehouse(elsewhere.to.warehouseId);
            if (toWarehouseId === elsewhere.to.warehouseId) setDestination(null);
            clearLines();
            setScannedLot(elsewhere.code);
          }}
        />
      )}
      {unsavedGuard}
    </div>
  );
};
