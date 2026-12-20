import { AlertBanner, IconButton, Radio, Select, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { Link } from 'react-router';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import {
  isDividingLocation,
  useLocationByCodeAnywhere,
  useZones,
  shipTargetOf,
  wholeOf,
} from '../../patterns/locations';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { useBackStep } from '../../patterns/back-step';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { rowNumberStyle } from '../../patterns/row-number';
import { ArriveLots } from './arrive-lots';
import {
  useArrivalWarehouseId,
  useLotBalances,
  useLotsById,
  useUnfinishedTransfers,
  useWarehouses,
} from './queries';
import { TransferSheet } from './transfer-sheet';
import { qtyFieldId, TransferTally } from './transfer-tally';
import {
  DEFECT_RETURN,
  MOVE_LABEL,
  NORMAL,
  SHIP_LABEL,
  byDestinationOrder,
  canArrive,
  canShip,
  heldLines,
  isSameWarehouse,
  mixedSourceWarehouses,
  qtyProblemOf,
  queuedShipsFor,
  sourceEndOf,
  sourcePickOf,
  toArriveDraft,
  toShipDraft,
  type DraftLine,
  type StockTransfer,
  type StockTransferLine,
  type TransferType,
} from './transfer';
import '../../patterns/scan-result.css';
import './screen.css';

const t = messages.stockTransfer;

type Outcome = 'held' | 'sent' | 'rejected';

const LOT_OQC_NOT_PASSED = 'LOT_OQC_NOT_PASSED';

const TYPES: { value: TransferType; label: string }[] = [
  { value: NORMAL, label: t.type.normal },
  { value: DEFECT_RETURN, label: t.type.defect },
];

export const StockTransferScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, dismissRejected, loaded, pendingOf } = useOutbox();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();

  const [type, setType] = useState<TransferType>(NORMAL);
  const [tab, setTab] = useState<'send' | 'receive'>('send');
  const [toWarehouseId, setToWarehouseId] = useState<number | null>(null);
  const [scannedLocation, setScannedLocation] = useState<string | null>(null);
  const [scannedLot, setScannedLot] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [duplicateLotId, setDuplicateLotId] = useState<number | null>(null);
  const [addedLotId, setAddedLotId] = useState<number | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const [viewLotId, setViewLotId] = useState<number | null>(null);
  const [stockGap, setStockGap] = useState<false | 'noStock' | 'inTransit'>(false);
  const [unknownBusinessUnit, setUnknownBusinessUnit] = useState(false);
  const [lifecycleNotice, setLifecycleNotice] = useState<string | null>(null);
  const [shipped, setShipped] = useState<{
    transfer: StockTransfer;
    lines: StockTransferLine[];
  } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [arrivalLot, setArrivalLot] = useState<string | null>(null);
  const [noArrival, setNoArrival] = useState(false);
  const [checkedLots, setCheckedLots] = useState<ReadonlySet<number>>(new Set());
  const [notInTransfer, setNotInTransfer] = useState(false);
  const [shipNotice, setShipNotice] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [oqcBlocked, setOqcBlocked] = useState<string | null>(null);
  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  const inFlight = useRef(false);
  const linesRef = useRef<DraftLine[]>([]);
  linesRef.current = lines;

  const warehouses = useWarehouses();
  const unfinished = useUnfinishedTransfers(useArrivalWarehouseId());
  const [tabSettled, setTabSettled] = useState(false);
  if (!tabSettled && unfinished.data !== undefined) {
    setTabSettled(true);
    if (unfinished.data.length > 0 && lines.length === 0) setTab('receive');
  }
  const destination = useLocationByCodeAnywhere(scannedLocation);
  const toZones = useZones(shipped?.transfer.toWarehouseId ?? toWarehouseId);
  const foundLot = useScannedLot(scannedLot);
  const arrivalFound = useScannedLot(arrivalLot);
  const balances = useLotBalances(foundLot.data?.lotId ?? null);
  const source = sourceEndOf(lines);
  const lotMissing = scannedLot !== null && foundLot.data === null;
  const itemLabels = useItemLabels(lines.map((line) => line.itemId));
  const arriveItems = useItemLabels(shipped?.lines.map((line) => line.itemId) ?? []);
  const arriveLots = useLotsById(shipped?.lines.map((line) => line.lotId) ?? []);

  const toWarehouse = (warehouses.data ?? []).find((each) => each.warehouseId === toWarehouseId);
  const whole = wholeOf(toZones.data ?? []);
  const divided = (toZones.data ?? []).some(isDividingLocation);
  const scannedPlace = destination.data ?? null;
  const wrongArrival =
    shipped !== null &&
    scannedPlace !== null &&
    scannedPlace.warehouseId !== shipped.transfer.toWarehouseId;
  const shipLocation = shipTargetOf(toZones.data ?? []);
  const noShipLocation = toWarehouse !== undefined && toZones.isSuccess && shipLocation === null;
  const arriveLocation = divided ? (wrongArrival ? null : scannedPlace) : whole;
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

  const shipReady =
    canShip(lines, worker !== null, queued) &&
    toWarehouse !== undefined &&
    shipLocation !== null &&
    !sameWarehouse;
  const leftToCheck =
    shipped === null ? 0 : shipped.lines.filter((line) => !checkedLots.has(line.lotId)).length;
  const arriveReady =
    leftToCheck === 0 &&
    canArrive(shipped?.transfer ?? null, arriveLocation?.locationId ?? null, worker !== null);

  useEffect(() => {
    const lot = foundLot.data;
    const rows = balances.data;

    if (lot === undefined || lot === null || rows === undefined) {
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

    const pick = sourcePickOf(rows, warehouses.data ?? []);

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
  }, [foundLot.data, balances.data, warehouses.data]);

  const notFound = lotMissing;

  useEffect(() => {
    if (notFound) {
      setScanKey((key) => key + 1);
      playErrorTone();
    }
  }, [notFound]);

  useEffect(() => {
    const lot = arrivalFound.data;

    if (arrivalLot === null || lot === undefined || !unfinished.isSuccess) {
      return;
    }
    if (lot === null) {
      playErrorTone();
      return;
    }

    setArrivalLot(null);
    if (shipped !== null) {
      if (!shipped.lines.some((line) => line.lotId === lot.lotId)) {
        setNotInTransfer(true);
        playErrorTone();
        return;
      }
      signal('confirm');
      setNotInTransfer(false);
      setCheckedLots((checked) => new Set(checked).add(lot.lotId));
      return;
    }

    const match = unfinished.data.find((each) =>
      each.lines.some((line) => line.lotId === lot.lotId),
    );

    if (match === undefined) {
      setNoArrival(true);
      playErrorTone();
      return;
    }

    signal('confirm');
    setShipNotice(false);
    setShipped(match);
    setCheckedLots(new Set([lot.lotId]));
    setNotInTransfer(false);
    setScannedLocation(null);
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 찍은 LOT 이 풀렸을 때만 본다. */
  }, [arrivalLot, arrivalFound.data, unfinished.isSuccess, unfinished.data]);

  const sendField = useScanField({
    onScan: (value) => {
      if (tab === 'receive') {
        setShipNotice(false);
        setNoArrival(false);
        setArrivalLot(value.trim());
        return;
      }
      setViewLotId(null);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setStockGap(false);
      setUnknownBusinessUnit(false);
      setLifecycleNotice(null);
      setShipNotice(false);
      setScannedLot(value.trim());
    },
  });

  const arriveField = useScanField({
    onScan: (value) => {
      if (leftToCheck > 0) {
        setNotInTransfer(false);
        setArrivalLot(value.trim());
        return;
      }

      setScannedLocation(value.trim());
    },
  });

  const nameOf = (line: DraftLine): string =>
    t.from.name(itemLabels.get(line.itemId)?.itemCode ?? '', line.lotNo);

  useBackStep(shipped !== null, () => {
    restart();
  });
  const clearLines = () => {
    setLines([]);
    setScannedLot(null);
    setAddedLotId(null);
    setDuplicateLotId(null);
    setStockGap(false);
  };
  const holding = shipped === null && lines.length > 0;
  useBackStep(holding && outcome !== null, clearLines);
  const unsavedGuard = useUnsavedGuard(holding && outcome === null, clearLines);
  useBackStep(viewLotId !== null, () => {
    setViewLotId(null);
  });

  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  const keypadAt = lines.findIndex((line) => line.lotId === keypadFor);
  const keypad = keypadAt === -1 ? null : { at: keypadAt, line: lines[keypadAt] as DraftLine };

  const restart = () => {
    setLines([]);
    setScannedLot(null);
    setScannedLocation(null);
    setShipped(null);
    setCheckedLots(new Set());
    setNotInTransfer(false);
    setOutcome(null);
    setSaveFailed(false);
    setOqcBlocked(null);
    setAddedLotId(null);
    setDuplicateLotId(null);
    setViewLotId(null);
    setStockGap(false);
    setUnknownBusinessUnit(false);
    setLifecycleNotice(null);
    void unfinished.refetch();
  };

  const send = async (draft: ReturnType<typeof toShipDraft>): Promise<Outcome | null> => {
    try {
      await enqueue(draft);
    } catch {
      setSaveFailed(true);
      return null;
    }

    const result = await flush().catch(() => null);
    const mine = (each: { idempotencyKey: string }) => each.idempotencyKey === draft.idempotencyKey;
    const blocked = result?.rejected.find(
      (each) =>
        mine(each.entry) &&
        each.error.kind === 'conflict' &&
        each.error.code === LOT_OQC_NOT_PASSED,
    );

    if (blocked !== undefined && blocked.error.kind === 'conflict') {
      await dismissRejected(blocked.entry.id).catch(() => undefined);
      playErrorTone();
      setOqcBlocked(blocked.error.message);
      return null;
    }

    if (
      (result !== null && result.rejected.some((each) => mine(each.entry))) ||
      isRejected(draft.idempotencyKey)
    ) {
      return 'rejected';
    }

    return result === null || result.remaining.some(mine) ? 'held' : 'sent';
  };

  const ship = async () => {
    if (worker === null || toWarehouse === undefined || shipLocation === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);
    setOqcBlocked(null);
    setShipNotice(false);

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

      if (result === null) {
        return;
      }

      if (result !== 'sent') {
        setOutcome(result);
        return;
      }

      void unfinished.refetch();
      setOutcome(null);
      setLines([]);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setShipNotice(true);
    } finally {
      inFlight.current = false;
    }
  };

  const arrive = async () => {
    if (worker === null || shipped === null || arriveLocation === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const draft = toArriveDraft(
        shipped.transfer,
        shipped.lines,
        arriveLocation.locationId,
        new Date(),
        worker.workerNo,
      );

      const result = await send(draft);

      if (result !== null) {
        setOutcome(result);
      }
    } finally {
      inFlight.current = false;
    }
  };

  if (outcome !== null) {
    return (
      <div className="stock-transfer">
        {outcome === 'sent' ? <AlertBanner variant="success" title={t.sent.title} /> : null}
        {outcome === 'held' ? (
          <AlertBanner variant="warning" title={t.held.title}>
            {t.held.description}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Button variant="filled" size="2xl" className="stock-transfer__wide" onClick={restart}>
          {t.another}
        </Button>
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
        body: t.from.inTransitWhy,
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

  const notice =
    scannedLot !== null && foundLot.isPending ? (
      <p role="status">{t.scan.checking}</p>
    ) : reject !== null ? (
      <AlertBanner
        variant="error"
        title={reject.title}
        onDismiss={reject.clear}
        dismissLabel={t.scan.close}
      >
        {reject.body}
      </AlertBanner>
    ) : duplicateAt >= 0 ? (
      <AlertBanner
        variant="info"
        title={t.result.duplicate(duplicateAt + 1)}
        onDismiss={() => setDuplicateLotId(null)}
        dismissLabel={t.scan.close}
      />
    ) : added !== null ? (
      <AlertBanner
        variant="success"
        title={t.result.added(itemOf(added).itemCode, `${added.qty} ${uomOf(added.uomId)}`.trim())}
        onDismiss={() => setAddedLotId(null)}
        dismissLabel={t.scan.close}
      />
    ) : shipNotice ? (
      <AlertBanner
        variant="success"
        title={t.shipped.title}
        onDismiss={() => setShipNotice(false)}
        dismissLabel={t.scan.close}
      />
    ) : null;

  const receiveNotice =
    arrivalLot !== null && (arrivalFound.isPending || unfinished.isPending) ? (
      <p role="status">{t.scan.checking}</p>
    ) : arrivalLot !== null && arrivalFound.isError ? (
      <AlertBanner
        variant="error"
        title={failureText(arrivalFound.error, t.from.loadFailed) ?? t.from.loadFailed}
        onDismiss={() => setArrivalLot(null)}
        dismissLabel={t.scan.close}
      />
    ) : arrivalLot !== null && arrivalFound.data === null ? (
      <AlertBanner
        variant="error"
        title={t.scan.unknown}
        onDismiss={() => setArrivalLot(null)}
        dismissLabel={t.scan.close}
      >
        {arrivalLot}
      </AlertBanner>
    ) : noArrival ? (
      <AlertBanner
        variant="error"
        title={t.unfinished.noMatch}
        onDismiss={() => setNoArrival(false)}
        dismissLabel={t.scan.close}
      />
    ) : shipNotice ? (
      <AlertBanner
        variant="success"
        title={t.shipped.title}
        onDismiss={() => setShipNotice(false)}
        dismissLabel={t.scan.close}
      />
    ) : null;

  const manualTool = (field: typeof sendField, label: string, submit: string) => (
    <IconButton
      icon={field.manual ? 'keyboard_return' : 'keyboard'}
      size="lg"
      aria-label={field.manual ? submit : label}
      onClick={field.manual ? field.submitManual : field.openManual}
    />
  );

  if (shipped !== null) {
    return (
      <div className="stock-transfer with-bottom-action-bar">
        {toZones.isPending ? <p role="status">{t.to.loading}</p> : null}
        {toZones.isError ? (
          <FailureBanner variant="error" title={failureText(toZones.error, t.to.loadFailed)} />
        ) : null}
        {leftToCheck > 0 || divided ? (
          <ScanZone
            field={arriveField}
            label={leftToCheck > 0 ? t.arrive.scanLabel : t.to.arrivedScanLabel}
            prompt={leftToCheck > 0 ? t.arrive.scanPrompt : t.to.scanPlaceholder}
            error={
              leftToCheck > 0
                ? arrivalLot !== null && arrivalFound.data === null
                  ? t.scan.unknown
                  : notInTransfer
                    ? t.arrive.notInTransfer
                    : undefined
                : scannedLocation !== null && destination.data === null
                  ? t.to.notFound(scannedLocation)
                  : wrongArrival
                    ? t.to.otherWarehouse(warehouseNameOf(shipped.transfer.toWarehouseId) ?? '')
                    : undefined
            }
            tools={
              leftToCheck > 0
                ? manualTool(arriveField, t.scan.manualLabel, t.scan.manualSubmit)
                : manualTool(arriveField, t.to.manualLabel, t.to.manualSubmit)
            }
            standby
          />
        ) : null}
        {leftToCheck > 0 ? (
          <p className="stock-transfer__note">{t.arrive.needAll(leftToCheck)}</p>
        ) : divided && arriveLocation === null ? (
          <p className="stock-transfer__note">{t.arrive.needLocation}</p>
        ) : null}
        {scannedLocation !== null && destination.isPending ? (
          <p role="status">{t.to.loading}</p>
        ) : null}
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

        <section
          className="stock-transfer__dest-card"
          aria-label={shipped.transfer.stockTransferNo}
        >
          <span className="stock-transfer__dest-label">{shipped.transfer.stockTransferNo}</span>
          <span className="stock-transfer__dest-warehouse">
            {t.arrive.route(
              warehouseNameOf(shipped.transfer.fromWarehouseId) ?? '',
              warehouseNameOf(shipped.transfer.toWarehouseId) ?? '',
            )}
          </span>
          {arriveLocation === null ? null : (
            <span className="stock-transfer__dest-location">
              {t.to.picked(divided ? arriveLocation.locationCode : arriveLocation.locationName)}
            </span>
          )}
        </section>

        <ArriveLots
          lines={shipped.lines}
          itemOf={(line) => ({
            itemCode: arriveItems.get(line.itemId)?.itemCode ?? '',
            itemName: arriveItems.get(line.itemId)?.itemName ?? '',
          })}
          lotNoOf={(line) => arriveLots.data?.get(line.lotId)?.lotNo ?? null}
          uomOf={uomOf}
          checked={checkedLots}
        />

        <BottomActionBar
          primary={{
            label: t.submitArrive,
            disabled: !arriveReady,
            onClick: () => void arrive(),
          }}
        />
      </div>
    );
  }

  const toWarehouseOptions = (warehouses.data ?? [])
    .filter((each) => !each.isExternal)
    .filter((each) => source === null || each.warehouseId !== source.warehouseId)
    .sort(byDestinationOrder)
    .map((each) => ({
      value: String(each.warehouseId),
      label: `${each.warehouseCode} ${each.warehouseName}`,
    }));

  const sendPanel = (
    <div className="stock-transfer__tab">
      <fieldset className="stock-transfer__types" aria-label={t.type.legend}>
        {TYPES.map((each) => (
          <Radio
            key={each.value}
            name="transfer-type"
            value={each.value}
            checked={type === each.value}
            onChange={() => {
              setType(each.value);
            }}
          >
            {each.label}
          </Radio>
        ))}
      </fieldset>

      <div className="stock-transfer__dest-field">
        <label htmlFor="stock-transfer-to-warehouse">{t.to.warehouseLabel}</label>
        <Select
          id="stock-transfer-to-warehouse"
          size="xl"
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
      {held.length > 0 ? (
        <AlertBanner variant="warning" title={t.hold.title(held.length)}>
          {t.hold.description}
        </AlertBanner>
      ) : null}

      {lines.length === 0 ? null : (
        <TransferTally
          lines={lines}
          itemOf={itemOf}
          uomOf={uomOf}
          nameOf={nameOf}
          currentLotId={addedLotId}
          duplicateLotId={duplicateLotId}
          focusKey={scanKey}
          onQty={setQty}
          onKeypad={setKeypadFor}
          onOpen={setViewLotId}
        />
      )}
    </div>
  );

  const receivePanel = (
    <section className="stock-transfer__tab" aria-label={t.unfinished.legend}>
      {unfinished.isPending ? <p role="status">{t.unfinished.loading}</p> : null}
      {unfinished.isError ? (
        <FailureBanner
          variant="warning"
          title={failureText(unfinished.error, t.unfinished.loadFailed)}
        />
      ) : null}
      {!online ? <p className="stock-transfer__note">{t.unfinished.offline}</p> : null}
      {unfinished.isSuccess && unfinished.data.length === 0 ? (
        <p className="stock-transfer__note">{t.unfinished.none}</p>
      ) : null}
      {(unfinished.data ?? []).length === 0 ? null : (
        <div className="transfer-tally__box">
          <table
            className="transfer-tally__table"
            style={rowNumberStyle((unfinished.data ?? []).length)}
          >
            <colgroup>
              <col className="transfer-tally__col-no" />
              <col />
              <col className="stock-transfer__col-resume" />
            </colgroup>
            <tbody>
              {(unfinished.data ?? []).map((each, index) => (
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
                        setShipNotice(false);
                        setShipped(each);
                        setCheckedLots(new Set());
                        setNotInTransfer(false);
                        setScannedLocation(null);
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
      <ScanZone
        field={sendField}
        label={t.scan.label}
        prompt={tab === 'receive' ? t.scan.receivePrompt : t.scan.prompt}
        tools={manualTool(sendField, t.scan.manualLabel, t.scan.manualSubmit)}
        standby
      />
      <div className="stock-transfer__status">{tab === 'receive' ? receiveNotice : notice}</div>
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
      {oqcBlocked !== null ? (
        <AlertBanner
          variant="error"
          title={t.oqcBlocked.title}
          onDismiss={() => setOqcBlocked(null)}
          dismissLabel={t.scan.close}
        >
          <p>{oqcBlocked}</p>
          <p>{t.oqcBlocked.description}</p>
        </AlertBanner>
      ) : null}

      <Tabs
        aria-label={t.tabs.label}
        value={tab}
        onChange={(value) => {
          setTabSettled(true);
          setTab(value === 'receive' ? 'receive' : 'send');
          setArrivalLot(null);
          setNoArrival(false);
        }}
        items={[
          { value: 'send', label: t.tabs.send, content: tab === 'send' ? sendPanel : null },
          {
            value: 'receive',
            label:
              (unfinished.data ?? []).length === 0
                ? t.tabs.receive
                : t.tabs.receiveCount((unfinished.data ?? []).length),
            content: tab === 'receive' ? receivePanel : null,
          },
        ]}
      />

      {tab === 'send' ? (
        <BottomActionBar
          primary={{
            label: t.submitShip(lines.length),
            disabled: !shipReady,
            onClick: () => void ship(),
          }}
        />
      ) : null}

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
          move={{
            canPrevious: keypad.at > 0,
            canNext: keypad.at < lines.length - 1,
            onPrevious: () => {
              setKeypadFor(lines[keypad.at - 1]?.lotId ?? null);
            },
            onNext: () => {
              setKeypadFor(lines[keypad.at + 1]?.lotId ?? null);
            },
            previousLabel: t.from.previousLine,
            nextLabel: t.from.nextLine,
          }}
          allowDecimal
        />
      )}
      {unsavedGuard}
    </div>
  );
};
