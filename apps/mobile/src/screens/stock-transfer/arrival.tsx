import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { playErrorTone } from '../../patterns/error-tone';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { locationNameOrCode } from '../../patterns/location-label';
import {
  isDividingLocation,
  useLocationByCodeAnywhere,
  useZones,
  wholeOf,
} from '../../patterns/locations';
import { useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { formatPackQty } from '../../patterns/package-qty';
import { RejectedNotice } from '../../patterns/rejected-notice';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useScanField } from '../../patterns/use-scan-field';
import { useNextScan, useWaitingScans } from '../../patterns/waiting-scans';
import { waitingNotice, workedItemsText, type WorkResultNotice } from '../../patterns/work-result';
import { useWorkerSession } from '../../patterns/worker-session';
import { ArriveLots, arriveQtyFieldId } from './arrive-lots';
import { useLotsById, useWarehouses, type UnfinishedTransfer } from './queries';
import { useSendTransfer } from './send';
import {
  arrivalGapsOf,
  arrivalInspectionCountOf,
  arrivalModeOf,
  arrivedLinesOf,
  canArrive,
  receivedQtyOf,
  shippedQtyOf,
  toArriveDraft,
  type StockTransferLine,
} from './transfer';
import { lotTailOf } from './transfer-tally';
import './screen.css';

const t = messages.stockTransfer;
const wr = messages.workResult;

export interface TransferArrivalProps {
  found: UnfinishedTransfer;
  firstLotId: number | null;
  nextScans?: readonly string[];
  nextLabel: string;
  onLeave: () => void;
  onDone: (stockTransferId: number, notice: WorkResultNotice) => void;
}

export const TransferArrival = ({
  found: { transfer, lines },
  firstLotId,
  nextScans = [],
  nextLabel,
  onLeave,
  onDone,
}: TransferArrivalProps) => {
  const failureText = useLoadFailure();
  const { worker } = useWorkerSession();
  const send = useSendTransfer();

  const [scannedLocation, setScannedLocation] = useState<string | null>(null);
  const [arrivalLot, setArrivalLot] = useState<string | null>(null);
  const [checkedLots, setCheckedLots] = useState<ReadonlySet<number>>(
    () => new Set(firstLotId === null ? [] : [firstLotId]),
  );
  const [receivedEdits, setReceivedEdits] = useState<ReadonlyMap<number, string>>(new Map());
  const [arriveKeypadFor, setArriveKeypadFor] = useState<number | null>(null);
  const [gapOpen, setGapOpen] = useState(false);
  const [notInTransfer, setNotInTransfer] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [sending, setSending] = useState(false);
  const scans = useWaitingScans(nextScans);

  const warehouses = useWarehouses();
  const toZones = useZones(transfer.toWarehouseId);
  const destination = useLocationByCodeAnywhere(scannedLocation);
  const arrivalFound = useScannedLot(arrivalLot);
  const arriveItems = useItemLabels(lines.map((line) => line.itemId));
  const arriveLots = useLotsById(lines.map((line) => line.lotId));
  const uoms = useUomCodes(true);

  useBackStep(true, onLeave);

  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);
  const warehouseOf = (warehouseId: number) =>
    (warehouses.data ?? []).find((each) => each.warehouseId === warehouseId);

  const whole = wholeOf(toZones.data ?? []);
  const divided = (toZones.data ?? []).some(isDividingLocation);
  const scannedPlace = destination.data ?? null;
  const wrongArrival = scannedPlace !== null && scannedPlace.warehouseId !== transfer.toWarehouseId;
  const arriveLocation = divided ? (wrongArrival ? null : scannedPlace) : whole;
  const arrivalMode = arrivalModeOf(
    transfer,
    warehouseOf(transfer.fromWarehouseId),
    warehouseOf(transfer.toWarehouseId),
  );
  const partly = arrivalMode !== 'all';
  const editsQty = arrivalMode === 'partly';

  const leftToCheck = lines.filter((line) => !checkedLots.has(line.lotId)).length;
  const arrived = arrivedLinesOf(lines, checkedLots, editsQty ? receivedEdits : new Map());
  const arrivalGaps = arrived === null ? [] : arrivalGapsOf(lines, arrived);
  const arriveReady =
    (partly ? arrived !== null && arrived.length > 0 : leftToCheck === 0) &&
    canArrive(transfer, arriveLocation?.locationId ?? null, worker !== null);

  useEffect(() => {
    const lot = arrivalFound.data;

    if (arrivalLot === null || lot === undefined) return;

    if (lot === null) {
      if (partly && divided) {
        setScannedLocation(arrivalLot);
        setArrivalLot(null);
        return;
      }
      playErrorTone();
      return;
    }

    setArrivalLot(null);
    if (!lines.some((line) => line.lotId === lot.lotId)) {
      setNotInTransfer(true);
      playErrorTone();
      return;
    }

    signal('confirm');
    setNotInTransfer(false);
    setCheckedLots((checked) => new Set(checked).add(lot.lotId));
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 찍은 LOT 이 풀렸을 때만 본다. */
  }, [arrivalLot, arrivalFound.data]);

  const isPlaceScan = partly && divided;
  const checkingScan =
    (arrivalLot !== null &&
      (arrivalFound.isPending ||
        arrivalFound.data != null ||
        (isPlaceScan && arrivalFound.data === null))) ||
    (scannedLocation !== null && destination.isPending);

  useNextScan(scans, checkingScan || sending || rejected, (code) => {
    setArriveKeypadFor(null);
    if (leftToCheck > 0) {
      setNotInTransfer(false);
      setScannedLocation(null);
      setArrivalLot(code);
      return;
    }

    setScannedLocation(code);
  });

  const arriveField = useScanField({
    onScan: (value) => {
      scans.add(value.trim());
    },
  });

  const arrive = async () => {
    if (worker === null || arrived === null || arriveLocation === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSending(true);
    setSaveFailed(false);
    setBlocked(null);
    setGapOpen(false);
    setArriveKeypadFor(null);

    try {
      const draft = toArriveDraft(
        transfer,
        arrived,
        arriveLocation.locationId,
        new Date(),
        worker.workerNo,
      );

      const result = await send(draft);

      if (result.kind === 'notSaved') setSaveFailed(true);
      else if (result.kind === 'lotBlocked') setBlocked(result.message);
      else if (result.kind === 'rejected') setRejected(true);
      else {
        const what = workedItemsText(
          arrived.map(({ line, receivedQty }) => ({
            itemId: line.itemId,
            itemCode: arriveItems.get(line.itemId)?.itemCode ?? '',
            qty: receivedQty,
            uom: uomOf(line.uomId),
          })),
        );
        const inspections = result.kind === 'sent' ? arrivalInspectionCountOf(result.response) : 0;

        onDone(
          transfer.stockTransferId,
          result.kind === 'held'
            ? waitingNotice(what)
            : {
                tone: 'done',
                title: wr.moved(what),
                body: inspections > 0 ? t.sent.inspections(inspections) : null,
              },
        );
      }
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  if (rejected) {
    return (
      <div className="stock-transfer with-bottom-action-bar">
        <RejectedNotice title={t.rejected.title} />
        <BottomActionBar primary={{ label: nextLabel, onClick: onLeave }} />
      </div>
    );
  }

  const arriveItemOf = (line: StockTransferLine) => ({
    itemCode: arriveItems.get(line.itemId)?.itemCode ?? '',
    itemName: arriveItems.get(line.itemId)?.itemName ?? '',
  });
  const arriveLotNoOf = (line: StockTransferLine) =>
    arriveLots.data?.get(line.lotId)?.lotNo ?? null;
  const arriveNameOf = (line: StockTransferLine): string => {
    const lotNo = arriveLotNoOf(line);
    const { itemCode } = arriveItemOf(line);

    return lotNo === null ? itemCode : `${itemCode} ${lotTailOf(lotNo)}`;
  };
  const arriveKeypadLine =
    lines.find((line) => line.stockTransferLineId === arriveKeypadFor) ?? null;
  const lotScanError =
    arrivalLot !== null && arrivalFound.data === null
      ? t.scan.unknown
      : notInTransfer
        ? t.arrive.notInTransfer
        : undefined;
  const placeScanError =
    scannedLocation !== null && destination.data === null
      ? leftToCheck > 0
        ? t.scan.unknown
        : t.to.notFound(scannedLocation)
      : wrongArrival
        ? t.to.otherWarehouse(warehouseOf(transfer.toWarehouseId)?.warehouseCode ?? '')
        : undefined;
  const arriveLock = !partly
    ? undefined
    : arrived === null
      ? t.arrive.qtyInvalid
      : arrived.length === 0
        ? t.arrive.needOne
        : arriveLocation === null && leftToCheck > 0
          ? t.arrive.needLocation
          : undefined;

  return (
    <div
      className={
        arriveKeypadLine === null
          ? 'stock-transfer with-bottom-action-bar'
          : 'stock-transfer with-bottom-action-bar docked-pad-open'
      }
    >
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
              ? (lotScanError ?? (partly ? placeScanError : undefined))
              : placeScanError
          }
          checking={scannedLocation !== null && destination.isPending ? t.to.loading : null}
        />
      ) : null}
      {leftToCheck > 0 ? (
        <p className="stock-transfer__note">{t.arrive.needAll(leftToCheck)}</p>
      ) : divided && arriveLocation === null ? (
        <p className="stock-transfer__note">{t.arrive.needLocation}</p>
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
      {blocked === null ? null : (
        <AlertBanner
          variant="error"
          title={t.lotBlocked.title}
          onDismiss={() => setBlocked(null)}
          dismissLabel={t.scan.close}
        >
          {blocked}
        </AlertBanner>
      )}

      <section className="stock-transfer__dest-card" aria-label={transfer.stockTransferNo}>
        <span className="stock-transfer__dest-label">
          {transfer.interPlant === true
            ? `${transfer.stockTransferNo} ${t.arrive.interPlant}`
            : transfer.stockTransferNo}
        </span>
        <span className="stock-transfer__dest-warehouse">
          {t.arrive.route(
            warehouseOf(transfer.fromWarehouseId)?.warehouseCode ?? '',
            warehouseOf(transfer.toWarehouseId)?.warehouseCode ?? '',
          )}
        </span>
        {arriveLocation === null ? null : (
          <span className="stock-transfer__dest-location">
            {t.to.picked(locationNameOrCode(arriveLocation))}
          </span>
        )}
      </section>

      <ArriveLots
        lines={lines}
        itemOf={arriveItemOf}
        lotNoOf={arriveLotNoOf}
        uomOf={uomOf}
        checked={checkedLots}
        qty={
          editsQty
            ? {
                edits: receivedEdits,
                invalid: (line) => receivedQtyOf(line, receivedEdits) === null,
                onEdit: (line, value) => {
                  setReceivedEdits((edits) => new Map(edits).set(line.stockTransferLineId, value));
                },
                onKeypad: (line) => {
                  setArriveKeypadFor(line.stockTransferLineId);
                },
              }
            : undefined
        }
      />

      <BottomActionBar
        primary={{
          label: t.submitArrive,
          disabled: !arriveReady || checkingScan || scans.waiting.length > 0,
          lockReason: arriveLock,
          onClick: () => {
            if (arrivalGaps.length > 0) {
              setArriveKeypadFor(null);
              setGapOpen(true);
              return;
            }
            void arrive();
          },
        }}
      />

      <ConfirmDialog
        open={gapOpen}
        title={t.arrive.gap.title}
        cancelLabel={t.arrive.gap.keepScanning}
        proceedLabel={t.arrive.gap.proceed}
        onCancel={() => {
          setGapOpen(false);
          arriveField.focus({ preventScroll: true });
        }}
        onProceed={() => void arrive()}
      >
        <table className="stock-transfer__gaps">
          <thead>
            <tr>
              <th scope="col">{t.arrive.gap.columns.item}</th>
              <th scope="col">{t.arrive.gap.columns.shipped}</th>
              <th scope="col">{t.arrive.gap.columns.received}</th>
            </tr>
          </thead>
          <tbody>
            {arrivalGaps.map((gap) => (
              <tr key={gap.line.stockTransferLineId}>
                <td>{arriveNameOf(gap.line)}</td>
                <td>{`${formatPackQty(gap.shippedQty)} ${uomOf(gap.line.uomId)}`}</td>
                <td>
                  {gap.receivedQty === 0
                    ? t.arrive.missing
                    : `${formatPackQty(gap.receivedQty)} ${uomOf(gap.line.uomId)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="stock-transfer__note">{t.arrive.gap.once}</p>
        <p className="stock-transfer__note">{t.arrive.gap.left}</p>
      </ConfirmDialog>

      {arriveKeypadLine === null ? null : (
        <DockedNumberPad
          replaceOnFirstKey
          head={arriveNameOf(arriveKeypadLine)}
          fieldId={arriveQtyFieldId(arriveKeypadLine.stockTransferLineId)}
          value={
            receivedEdits.get(arriveKeypadLine.stockTransferLineId) ??
            String(shippedQtyOf(arriveKeypadLine))
          }
          onChange={(value) => {
            setReceivedEdits((edits) =>
              new Map(edits).set(arriveKeypadLine.stockTransferLineId, value),
            );
          }}
          onClose={() => {
            setArriveKeypadFor(null);
            arriveField.focus({ preventScroll: true });
          }}
          max={shippedQtyOf(arriveKeypadLine)}
          allowDecimal
        />
      )}
    </div>
  );
};
