import { AlertBanner, Icon, IconButton, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ApiError } from '@omf-mes/api-client';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useAdvanceTo } from '../../patterns/advance-to';
import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { playErrorTone } from '../../patterns/error-tone';
import { useLocationByCode, useLocations } from '../../patterns/locations';
import { useItemCodes, useItemLabels } from '../../patterns/masters';
import { FitName } from '../../patterns/fit-name';
import { readLocal, writeLocal } from '../../patterns/local-store';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { referenceFromQuery, referenceLabel } from '../../patterns/reference';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { currentPlantId } from '../../patterns/plant';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure, useQueryErrorOf } from '../../patterns/load-failure';
import { reasonOf } from '../outbox-rejections/record';
import { useTerminalWarehouse } from '../putaway/queries';
import {
  CHOSEN_WAREHOUSE_KEY,
  useLocationItemIds,
  useLots,
  useProductLotByNo,
  useStockedLots,
  useWarehouses,
} from './queries';
import {
  ANYWHERE,
  MATCHED,
  NOT_ALLOWED,
  UNDESIGNATED,
  RECEIPT_LABEL,
  canSubmit,
  linesToProbe,
  destinationOf,
  lotLineOf,
  lotRefusalOf,
  managesLocations,
  putawayTaskIdsOf,
  queuedForLotsOf,
  stockedLines,
  toPutawayDraft,
  toReceiptDraft,
  unverifiedLines,
  verdictOf,
  withLotLine,
  type DraftLine,
} from './receipt';
import { qtyFieldId, ReceiptLines } from './receipt-lines';
import { ReceiptSheet } from './receipt-sheet';
import '../../patterns/scan-result.css';
import './screen.css';

const t = messages.productReceipt;
const required = messages.common.required;

const isRestrictedRejection = (error: ApiError | undefined): boolean =>
  error !== undefined &&
  (error.kind === 'validation' || error.kind === 'stateLocked'
    ? error.errors.some((item) => item.code === 'LOCATION_ITEM_RESTRICTED')
    : error.kind !== 'network' && error.code === 'LOCATION_ITEM_RESTRICTED');

type Outcome = 'held' | 'sent' | 'receivedOnly' | 'putawayRejected' | 'rejected';

export const ProductReceiptScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();
  const stockedError = useQueryErrorOf('product-receipt-stocked');

  const { enqueue, flush, isRejected, loaded, pendingOf, rejected } = useOutbox();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();

  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [scannedLocation, setScannedLocation] = useState<string | null>(null);
  const [confirmedOutside, setConfirmedOutside] = useState(false);
  const [restrictedRejection, setRestrictedRejection] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [rejectedKey, setRejectedKey] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [keypadFor, setKeypadFor] = useState<string | null>(null);
  const [scanSeq, setScanSeq] = useState(0);
  const [codeSeq, setCodeSeq] = useState(0);
  const judgedSeq = useRef(0);
  const codeSeqRef = useRef(0);
  codeSeqRef.current = codeSeq;
  const [addedKey, setAddedKey] = useState<string | null>(null);
  const [duplicateKey, setDuplicateKey] = useState<string | null>(null);
  const [viewKey, setViewKey] = useState<string | null>(null);
  const [refusedStockedLotIds, setRefusedStockedLotIds] = useState<ReadonlySet<number>>(new Set());
  const contentsSection = useRef<HTMLDivElement | null>(null);
  const locationSection = useRef<HTMLDivElement | null>(null);
  const inFlight = useRef(false);
  const linesRef = useRef<DraftLine[]>([]);
  linesRef.current = lines;

  const warehouses = useWarehouses();
  const warehouse =
    (warehouses.data ?? []).find((each) => each.warehouseId === warehouseId) ?? null;

  const terminalWarehouse = useTerminalWarehouse();
  const warehouseTouched = useRef(false);
  const [remembered, setRemembered] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;

    void readLocal(CHOSEN_WAREHOUSE_KEY)
      .then((value) => {
        const id = value === null ? Number.NaN : Number(value);

        if (alive) setRemembered(Number.isSafeInteger(id) && id > 0 ? id : null);
      })
      .catch(() => {
        if (alive) setRemembered(null);
      });

    return () => {
      alive = false;
    };
  }, []);

  const terminalWarehouseId = terminalWarehouse?.warehouseId ?? null;

  useEffect(() => {
    const options = warehouses.data;

    if (
      warehouseTouched.current ||
      warehouseId !== null ||
      options === undefined ||
      remembered === undefined
    ) {
      return;
    }

    const next = [remembered, terminalWarehouseId].find(
      (id) => id !== null && options.some((each) => each.warehouseId === id),
    );

    if (next !== undefined && next !== null) {
      setWarehouseId(next);
    }
  }, [remembered, terminalWarehouseId, warehouseId, warehouses.data]);

  const chooseWarehouse = (next: number | null): void => {
    warehouseTouched.current = true;
    setWarehouseId(next);
    setScannedLocation(null);

    if (next !== null) {
      void writeLocal(CHOSEN_WAREHOUSE_KEY, String(next)).catch(() => undefined);
    }
  };

  const scannedLot = useProductLotByNo(scannedCode);
  const foundLot = scannedLot.data ?? null;
  const lotRefusal = foundLot === null ? null : lotRefusalOf(foundLot);
  const lotStocked = foundLot !== null && refusedStockedLotIds.has(foundLot.lotId);
  const codeNotFound = scannedCode !== null && scannedLot.isSuccess && scannedLot.data === null;

  const locations = useLocations(warehouseId);
  const atLocation = useLocationByCode(warehouseId, scannedLocation);
  const managed = managesLocations(locations.data ?? []);
  const destination = destinationOf(warehouse, atLocation.data ?? null, locations.data ?? []);

  const itemCode = useItemCodes(lines.map((line) => line.itemId));
  const itemLabels = useItemLabels(lines.map((line) => line.itemId));
  const lots = useLots([...new Set(lines.map((line) => line.lotId))]);
  const plantId = currentPlantId();

  const itemIds = [...new Set(lines.map((line) => line.itemId))];
  const designated = useLocationItemIds(atLocation.data?.locationId ?? null);
  const verdict = designated.isError
    ? ANYWHERE
    : verdictOf(designated.data, itemIds, atLocation.data?.itemRestricted ?? false);
  const probed = linesToProbe(lines);
  const stocked = useStockedLots(probed.map((line) => line.lotId));
  const alreadyStocked = stockedLines(probed, stocked);
  const stockedLotIds = alreadyStocked.map((line) => line.lotId).join(',');
  const unverified = unverifiedLines(probed, stocked);

  const queuedForLots = loaded
    ? queuedForLotsOf(
        pendingOf(RECEIPT_LABEL),
        lines.map((line) => line.lotId),
      )
    : 1;

  const ready = canSubmit({
    warehouse,
    managed,
    destination,
    lines,
    hasWorker: worker !== null,
    plantId,
    queuedForLots,
    verdict,
    stocked,
    confirmedOutside,
  });

  const scanMissed =
    codeNotFound ||
    lotRefusal !== null ||
    lotStocked ||
    (scannedLocation !== null && atLocation.isSuccess && atLocation.data === null) ||
    (atLocation.data != null && (verdict === NOT_ALLOWED || verdict === UNDESIGNATED));

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  useAdvanceTo(lines.length > 0, contentsSection);
  useAdvanceTo(lines.length > 0 && managed, locationSection);

  useEffect(() => {
    const lot = scannedLot.data;

    if (lot == null || lotRefusalOf(lot) !== null || refusedStockedLotIds.has(lot.lotId)) {
      return;
    }

    if (judgedSeq.current === codeSeq) {
      return;
    }

    judgedSeq.current = codeSeq;
    const line = lotLineOf(lot);

    if (linesRef.current.some((each) => each.key === line.key)) {
      setDuplicateKey(line.key);
      setAddedKey(null);
      signal('warn');
      return;
    }

    setDuplicateKey(null);
    setAddedKey(line.key);
    signal('confirm');
    setLines((current) => withLotLine(current, line));
  }, [scannedLot.data, codeSeq, refusedStockedLotIds]);

  useEffect(() => {
    if (stockedLotIds === '') {
      return;
    }

    const ids = new Set(stockedLotIds.split(',').map(Number));

    setRefusedStockedLotIds((current) => new Set([...current, ...ids]));
    setLines((current) => current.filter((line) => !ids.has(line.lotId)));
  }, [stockedLotIds]);

  const unitScan = useScanField({
    onScan: (value) => {
      setScannedCode(value.trim());
      setScanSeq((seq) => seq + 1);
      setCodeSeq((seq) => seq + 1);
      setAddedKey(null);
      setDuplicateKey(null);
      setViewKey(null);
    },
  });

  const locationScan = useScanField({
    onScan: (value) => {
      setScannedLocation(value.trim());
      setConfirmedOutside(false);
      setScanSeq((seq) => seq + 1);
    },
  });

  const clearLines = () => {
    setScannedCode(null);
    setScannedLocation(null);
    setLines([]);
    setKeypadFor(null);
    setAddedKey(null);
    setDuplicateKey(null);
    unitScan.focus();
  };
  useBackStep(lines.length > 0 && outcome !== null, clearLines);
  const unsavedGuard = useUnsavedGuard(lines.length > 0 && outcome === null, clearLines);
  useBackStep(viewKey !== null, () => {
    setViewKey(null);
  });

  const lotNo = referenceFromQuery(lots, (lot) => lot.lotNo);

  const keypadAt = lines.findIndex((line) => line.key === keypadFor);
  const keypad = keypadAt === -1 ? null : { at: keypadAt, line: lines[keypadAt] as DraftLine };

  const nameOf = (line: DraftLine): string =>
    t.contents.name(referenceLabel(itemCode(line.itemId)), referenceLabel(lotNo(line.lotId)));

  const restart = () => {
    setScannedCode(null);
    setScannedLocation(null);
    setConfirmedOutside(false);
    setRestrictedRejection(false);
    setLines([]);
    setOutcome(null);
    setRejectedKey(null);
    setSaveFailed(false);
    setKeypadFor(null);
    setAddedKey(null);
    setDuplicateKey(null);
    setViewKey(null);
    unitScan.focus();
  };

  const submit = async () => {
    if (warehouse === null || destination === null || worker === null || plantId === null) {
      return;
    }

    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const now = new Date();
      const lotNos = lines.map((line) => {
        const found = lotNo(line.lotId);

        return found.kind === 'named' ? found.label : '';
      });
      const draft = toReceiptDraft(
        warehouse,
        destination,
        lines,
        plantId,
        now,
        worker.workerNo,
        lotNos,
      );

      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        setRestrictedRejection(
          isRestrictedRejection(result?.rejected.find((each) => mine(each.entry))?.error),
        );
        setRejectedKey(draft.idempotencyKey);
        setOutcome('rejected');
        return;
      }

      if (result === null || result.remaining.some(mine)) {
        setOutcome('held');
        return;
      }

      const taskIds = putawayTaskIdsOf(result.responses.get(draft.idempotencyKey));

      if (taskIds.length === 0) {
        setOutcome('receivedOnly');
        return;
      }

      const putawayDrafts = taskIds.map((taskId) =>
        toPutawayDraft(taskId, destination, now, worker.workerNo, lotNos),
      );

      for (const putawayDraft of putawayDrafts) {
        await enqueue(putawayDraft);
      }

      const putaway = await flush().catch(() => null);
      const keys = putawayDrafts.map((each) => each.idempotencyKey);
      const isMine = (each: { idempotencyKey: string }) => keys.includes(each.idempotencyKey);

      if (putaway !== null && putaway.rejected.some((each) => isMine(each.entry))) {
        setRestrictedRejection(
          putaway.rejected.some((each) => isMine(each.entry) && isRestrictedRejection(each.error)),
        );
        setOutcome('putawayRejected');
        return;
      }

      if (keys.some((key) => isRejected(key))) {
        setOutcome('putawayRejected');
        return;
      }

      setOutcome(putaway === null || putaway.remaining.some(isMine) ? 'receivedOnly' : 'sent');
    } finally {
      inFlight.current = false;
    }
  };

  if (outcome !== null) {
    const rejection = rejected.find((record) => record.entry.idempotencyKey === rejectedKey);
    const rejectedReason =
      rejection === undefined || restrictedRejection ? null : reasonOf(rejection.error);

    return (
      <div className="product-receipt">
        {outcome === 'sent' ? <AlertBanner variant="success" title={t.sent.title} /> : null}
        {outcome === 'receivedOnly' ? (
          <AlertBanner variant="warning" title={t.receivedOnly.title}>
            {t.receivedOnly.description}
            <Link to="/putaway">{t.receivedOnly.action}</Link>
          </AlertBanner>
        ) : null}
        {restrictedRejection ? <AlertBanner variant="error" title={t.location.notAllowed} /> : null}
        {outcome === 'putawayRejected' ? (
          <AlertBanner variant="error" title={t.putawayRejected.title}>
            {t.putawayRejected.description}
            <Link to="/rejections">{t.putawayRejected.action}</Link>
          </AlertBanner>
        ) : null}
        {outcome === 'held' ? (
          <AlertBanner variant="warning" title={t.held.title}>
            {t.held.description}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {rejectedReason === null ? (
              t.rejected.description
            ) : (
              <p className="product-receipt__reason">{rejectedReason}</p>
            )}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Button variant="filled" size="2xl" className="product-receipt__wide" onClick={restart}>
          {t.another}
        </Button>
      </div>
    );
  }

  const itemOf = (line: DraftLine) => ({
    itemCode: itemLabels.get(line.itemId)?.itemCode ?? referenceLabel(itemCode(line.itemId)),
    itemName: itemLabels.get(line.itemId)?.itemName ?? '',
  });
  const lotNoText = (line: DraftLine) => referenceLabel(lotNo(line.lotId));
  const setQty = (key: string, value: string) => {
    setLines((current) =>
      current.map((each) => (each.key === key ? { ...each, qty: value } : each)),
    );
  };
  const viewed = lines.find((line) => line.key === viewKey) ?? null;
  const added = lines.find((line) => line.key === addedKey) ?? null;
  const duplicateAt = lines.findIndex((line) => line.key === duplicateKey);
  const total = lines.reduce((sum, line) => sum + (Number(line.qty) || 0), 0);
  const locationStep = lines.length > 0 && managed && destination === null;

  const rejectTitle = scannedLot.isError
    ? (failureText(scannedLot.error, t.unit.lotLoadFailed) ?? t.unit.lotLoadFailed)
    : codeNotFound
      ? t.unit.notFound(scannedCode ?? '')
      : foundLot !== null && lotRefusal !== null
        ? t.unit.lotRefused[lotRefusal](foundLot.lotNo)
        : foundLot !== null && lotStocked
          ? t.unit.lotRefused.stocked(foundLot.lotNo)
          : null;

  const rejectDetail =
    rejectTitle !== null && foundLot !== null && lotRefusal === 'semiFinished'
      ? t.unit.semiFinishedHint(foundLot.lotNo, foundLot.producedOperation?.operationSeq ?? null)
      : null;

  const result =
    scannedCode !== null && scannedLot.isFetching ? (
      <p role="status">{t.unit.loading}</p>
    ) : rejectTitle !== null ? (
      <section className="last-scan" data-kind="reject" aria-label={t.result.rejected}>
        <p className="last-scan__bar">
          <Icon name="block" size={22} />
          <span>{t.result.rejected}</span>
        </p>
        <div className="last-scan__body" role="alert">
          <p className="last-scan__why">{rejectTitle}</p>
          {rejectDetail !== null && <p className="last-scan__lot">{rejectDetail}</p>}
        </div>
      </section>
    ) : duplicateAt >= 0 ? (
      <section className="last-scan" data-kind="duplicate" aria-label={t.result.duplicate}>
        <p className="last-scan__bar">
          <Icon name="info" size={22} />
          <span>{t.result.duplicate}</span>
        </p>
        <div className="last-scan__body">
          <p className="last-scan__why">{t.result.duplicateRow(duplicateAt + 1)}</p>
          <p data-full-lot={lines[duplicateAt] === undefined ? undefined : lotNoText(lines[duplicateAt])} className="last-scan__lot">
            {lines[duplicateAt] === undefined ? '' : lotNoText(lines[duplicateAt])}
          </p>
        </div>
      </section>
    ) : added === null ? null : (
      <section className="last-scan" data-kind="ok" aria-label={t.result.added}>
        <p className="last-scan__bar">
          <Icon name="check_circle" size={22} />
          <span>{t.result.added}</span>
        </p>
        <div className="last-scan__body">
          <p className="last-scan__code">{itemOf(added).itemCode}</p>
          <p className="last-scan__name">
            <FitName text={itemOf(added).itemName} min={13} />
          </p>
          <p className="last-scan__qty">{added.qty}</p>
          <p data-full-lot={lotNoText(added)} className="last-scan__lot">{lotNoText(added)}</p>
        </div>
      </section>
    );

  return (
    <div className={keypad === null ? 'product-receipt' : 'product-receipt docked-pad-open'}>
      {unsavedGuard}
      {warehouse !== null ? (
        <section className="product-receipt__dest" aria-label={t.warehouse.pick}>
          <span className="product-receipt__dest-label">{t.warehouse.pick}</span>
          <strong className="product-receipt__dest-name">{warehouse.warehouseName}</strong>
          <Button
            variant="outlined"
            size="sm"
            onClick={() => {
              chooseWarehouse(null);
            }}
          >
            {t.warehouseChange}
          </Button>
        </section>
      ) : (
        <section className="product-receipt__section">
          <h2>{t.warehouse.legend}</h2>
          {warehouses.isPending ? <p role="status">{t.warehouse.loading}</p> : null}
          {warehouses.isError ? (
            <FailureBanner
              variant="error"
              title={failureText(warehouses.error, t.warehouse.loadFailed)}
            />
          ) : null}
          <label htmlFor="product-receipt-warehouse">{t.warehouse.pick}</label>
          <Select
            id="product-receipt-warehouse"
            placeholder={t.warehouse.pickPlaceholder}
            size="xl"
            value={warehouseId === null ? null : String(warehouseId)}
            onChange={(value) => {
              chooseWarehouse(Number(value));
            }}
            options={(warehouses.data ?? []).map((each) => ({
              value: String(each.warehouseId),
              label: each.warehouseName,
            }))}
          />
        </section>
      )}

      {warehouse === null ? null : (
        <>
          <ScanZone
            field={unitScan}
            label={required(t.unit.scanLabel)}
            prompt={t.unit.scanPlaceholder}
            standby
            tools={
              locationStep ? undefined : (
                <IconButton
                  icon={unitScan.manual ? 'keyboard_return' : 'keyboard'}
                  size="lg"
                  aria-label={unitScan.manual ? t.unit.manualSubmit : t.unit.manualLabel}
                  onClick={unitScan.manual ? unitScan.submitManual : unitScan.openManual}
                />
              )
            }
          />
          <div className="product-receipt__status">{result}</div>
        </>
      )}

      {lines.length === 0 ? null : (
        <>
          <section className="product-receipt__section" ref={contentsSection}>
            <h2 className="product-receipt__title">
              {t.contents.legend} <span>{t.tally.total(lines.length)}</span>
            </h2>
            {alreadyStocked.length > 0 ? (
              <AlertBanner variant="error" title={t.stocked.title}>
                {t.stocked.description}
              </AlertBanner>
            ) : null}
            {alreadyStocked.length === 0 && unverified.length > 0 ? (
              <AlertBanner variant="warning" title={t.unverified.title}>
                {failureText(stockedError, t.unverified.description, {
                  caution: t.unverified.caution,
                })}
              </AlertBanner>
            ) : null}
            <ReceiptLines
              lines={lines}
              itemOf={itemOf}
              lotNoOf={lotNoText}
              statusOf={(line) => lots.data?.get(line.lotId)?.statusCode}
              nameOf={nameOf}
              currentKey={addedKey}
              duplicateKey={duplicateKey}
              focusKey={codeSeq}
              onQty={setQty}
              onKeypad={setKeypadFor}
              onOpen={setViewKey}
            />
            {online ? null : <AlertBanner variant="info" title={t.releaseUnknown} />}
          </section>

          <section className="product-receipt__section" ref={locationSection}>
            <h2>{t.location.legend}</h2>
            {managed ? (
              <>
                <ScanZone
                  field={locationScan}
                  label={required(t.location.scanLabel)}
                  prompt={t.location.scanPlaceholder}
                  standby={destination !== null}
                  tools={
                    !locationStep ? undefined : (
                      <IconButton
                        icon={locationScan.manual ? 'keyboard_return' : 'keyboard'}
                        size="lg"
                        aria-label={
                          locationScan.manual ? t.location.manualSubmit : t.location.manualLabel
                        }
                        onClick={
                          locationScan.manual ? locationScan.submitManual : locationScan.openManual
                        }
                      />
                    )
                  }
                />
                {scannedLocation !== null && atLocation.isPending ? (
                  <p role="status">{t.location.loading}</p>
                ) : null}
                {scannedLocation !== null && atLocation.data === null ? (
                  <AlertBanner variant="error" title={t.location.notFound(scannedLocation)} />
                ) : null}

                {designated.isError ? (
                  <AlertBanner variant="warning" title={t.location.itemsLoadFailed} />
                ) : null}
                {atLocation.data == null ? null : verdict === MATCHED ? (
                  <AlertBanner variant="success" title={t.location.matched} />
                ) : verdict === NOT_ALLOWED ? (
                  <AlertBanner variant="error" title={t.location.notAllowed}>
                    {atLocation.data.locationCode}
                  </AlertBanner>
                ) : verdict === UNDESIGNATED ? (
                  confirmedOutside ? (
                    <AlertBanner variant="info" title={t.location.undesignatedConfirmed}>
                      {atLocation.data.locationCode}
                    </AlertBanner>
                  ) : (
                    <>
                      <AlertBanner variant="warning" title={t.location.undesignated}>
                        {atLocation.data.locationCode}
                      </AlertBanner>
                      <div className="product-receipt__confirm">
                        <Button
                          variant="outlined"
                          size="xl"
                          onClick={() => {
                            setScannedLocation(null);
                            locationScan.focus();
                          }}
                        >
                          {t.location.rescan}
                        </Button>
                        <Button
                          variant="filled"
                          size="xl"
                          onClick={() => setConfirmedOutside(true)}
                        >
                          {t.location.confirmUndesignated}
                        </Button>
                      </div>
                    </>
                  )
                ) : verdict === ANYWHERE && !designated.isError ? (
                  <AlertBanner variant="info" title={t.location.anywhere} />
                ) : null}
              </>
            ) : (
              <>
                <AlertBanner variant="info" title={t.location.unmanaged} />
                {locations.data !== undefined && destination === null ? (
                  <AlertBanner variant="error" title={t.location.noDefault} />
                ) : null}
              </>
            )}
            {destination === null ? null : <p>{t.location.picked(destination.locationCode)}</p>}
          </section>

          <section className="product-receipt__section">
            {saveFailed ? (
              <AlertBanner variant="error" title={t.saveFailed.title}>
                {t.saveFailed.description}
              </AlertBanner>
            ) : null}
            {plantId === null ? <p className="product-receipt__note">{t.noPlant}</p> : null}
            <div className="action-bar product-receipt__bar">
              <p className="product-receipt__sum">
                <strong>{t.summary.count(lines.length)}</strong>
                <span>{total.toLocaleString('ko-KR')}</span>
              </p>
              <Button
                className="product-receipt__wide"
                variant="filled"
                size="2xl"
                disabled={!ready}
                onClick={() => void submit()}
              >
                {t.submit}
              </Button>
            </div>
          </section>
          {viewed === null ? null : (
            <ReceiptSheet
              line={viewed}
              item={itemOf(viewed)}
              lotNo={lotNoText(viewed)}
              manufacturedAt={lots.data?.get(viewed.lotId)?.manufacturedAt ?? null}
              expiryDate={lots.data?.get(viewed.lotId)?.expiryDate ?? null}
              onDismiss={() => {
                setViewKey(null);
              }}
            />
          )}
          {keypad === null ? null : (
            <DockedNumberPad
              head={t.contents.qtyLabel(nameOf(keypad.line))}
              fieldId={qtyFieldId(keypad.line.key)}
              value={keypad.line.qty}
              onChange={(next) => {
                setQty(keypad.line.key, next);
              }}
              onClose={() => {
                setKeypadFor(null);
              }}
              move={{
                canPrevious: keypad.at > 0,
                canNext: keypad.at < lines.length - 1,
                onPrevious: () => {
                  setKeypadFor(lines[keypad.at - 1]?.key ?? null);
                },
                onNext: () => {
                  setKeypadFor(lines[keypad.at + 1]?.key ?? null);
                },
                previousLabel: t.contents.previousLine,
                nextLabel: t.contents.nextLine,
              }}
              allowDecimal
            />
          )}
        </>
      )}
    </div>
  );
};
