import { AlertBanner, Select, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { playErrorTone } from '../../patterns/error-tone';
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
import { receivesTransfersWithIssues } from '../../patterns/warehouse-types';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { rowNumberStyle } from '../../patterns/row-number';
import { TransferArrival } from './arrival';
import {
  useArrivalWarehouseId,
  useLotBalances,
  useUnfinishedTransfers,
  useWarehouses,
  transferWithLot,
  type UnfinishedTransfer,
} from './queries';
import { useSendTransfer, type Outcome } from './send';
import { TransferSheet } from './transfer-sheet';
import { qtyFieldId, TransferTally } from './transfer-tally';
import {
  DEFECT_RETURN,
  MOVE_LABEL,
  NORMAL,
  SHIP_LABEL,
  byDestinationOrder,
  canShip,
  heldLines,
  isInterPlant,
  isSameWarehouse,
  mixedSourceWarehouses,
  partLotLines,
  queuedShipsFor,
  sourceEndOf,
  sourcePickOf,
  toShipDraft,
  type DraftLine,
  type TransferType,
} from './transfer';
import '../../patterns/scan-result.css';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.stockTransfer;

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
  const [tab, setTab] = useState<'send' | 'receive'>('send');
  const [toWarehouseId, setToWarehouseId] = useState<number | null>(null);
  const [scannedLot, setScannedLot] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [duplicateLotId, setDuplicateLotId] = useState<number | null>(null);
  const [addedLotId, setAddedLotId] = useState<number | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const [viewLotId, setViewLotId] = useState<number | null>(null);
  const [stockGap, setStockGap] = useState<false | 'noStock' | 'inTransit'>(false);
  const [unknownBusinessUnit, setUnknownBusinessUnit] = useState(false);
  const [lifecycleNotice, setLifecycleNotice] = useState<string | null>(null);
  const [arriving, setArriving] = useState<{
    found: UnfinishedTransfer;
    firstLotId: number | null;
  } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [arrivalLot, setArrivalLot] = useState<string | null>(null);
  const [noArrival, setNoArrival] = useState(false);
  const [shipNotice, setShipNotice] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [oqcBlocked, setOqcBlocked] = useState<string | null>(null);
  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  const inFlight = useRef(false);
  const linesRef = useRef<DraftLine[]>([]);
  linesRef.current = lines;

  const warehouses = useWarehouses();
  const sendOnly = receivesTransfersWithIssues(useTerminalWarehouse()?.typeCode);
  const arrivalWarehouseId = useArrivalWarehouseId();
  const unfinished = useUnfinishedTransfers(sendOnly ? undefined : arrivalWarehouseId);
  const [tabSettled, setTabSettled] = useState(false);
  if (!tabSettled && unfinished.data !== undefined) {
    setTabSettled(true);
    if (unfinished.data.length > 0 && lines.length === 0) setTab('receive');
  }
  const toZones = useZones(toWarehouseId);
  const foundLot = useScannedLot(scannedLot);
  const arrivalFound = useScannedLot(arrivalLot);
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
    const match = transferWithLot(unfinished.data, lot.lotId);

    if (match === undefined) {
      setNoArrival(true);
      playErrorTone();
      return;
    }

    signal('confirm');
    setShipNotice(false);
    setArriving({ found: match, firstLotId: lot.lotId });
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
  useBackStep(holding && outcome !== null, clearLines);
  const unsavedGuard = useUnsavedGuard(holding && outcome === null, clearLines);
  useBackStep(viewLotId !== null, () => {
    setViewLotId(null);
  });

  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  const keypadAt = lines.findIndex((line) => line.lotId === keypadFor);
  const keypad = keypadAt === -1 ? null : { line: lines[keypadAt] as DraftLine };

  const restart = () => {
    setLines([]);
    setScannedLot(null);
    setArriving(null);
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

      if (result.kind === 'notSaved') {
        setSaveFailed(true);
        return;
      }
      if (result.kind === 'oqcBlocked') {
        setOqcBlocked(result.message);
        return;
      }
      if (result.kind !== 'sent') {
        setOutcome(result.kind);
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

  if (arriving !== null) {
    return (
      <TransferArrival
        key={arriving.found.transfer.stockTransferId}
        found={arriving.found}
        firstLotId={arriving.firstLotId}
        nextLabel={t.another}
        onLeave={restart}
      />
    );
  }

  if (outcome !== null) {
    return (
      <div className="stock-transfer with-bottom-action-bar">
        {outcome === 'held' ? (
          <AlertBanner variant="warning" title={t.held.title}>
            {t.held.description}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? <RejectedNotice title={t.rejected.title} /> : null}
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
        body: sendOnly ? t.from.inTransitAtReceipt : t.from.inTransitWhy,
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
        <div className="list-box">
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
      <ScanZone
        field={sendField}
        label={t.scan.label}
        prompt={tab === 'receive' ? t.scan.receivePrompt : t.scan.prompt}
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

      {sendOnly ? (
        sendPanel
      ) : (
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
      )}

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
          allowDecimal
        />
      )}
      {unsavedGuard}
    </div>
  );
};
