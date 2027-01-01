import { AlertBanner, Icon, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ApiError } from '@omf-mes/api-client';
import { useEffect, useRef, useState } from 'react';

import { useAdvanceTo } from '../../patterns/advance-to';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { playErrorTone } from '../../patterns/error-tone';
import { locationNameOrCode } from '../../patterns/location-label';
import { useLocationByCode, useLocations } from '../../patterns/locations';
import { uomLabelOf, useItemCodes, useItemLabels, useUomCodes } from '../../patterns/masters';
import { readLocal, writeLocal } from '../../patterns/local-store';
import { signal } from '../../patterns/scan-feedback';
import { Steady } from '../../patterns/steady';
import { ScanZone } from '../../patterns/scan-zone';
import { referenceFromQuery, referenceLabel } from '../../patterns/reference';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { RejectedNotice } from '../../patterns/rejected-notice';
import { currentPlantId } from '../../patterns/plant';
import { useScanField } from '../../patterns/use-scan-field';
import { useNextScan, useWaitingScans } from '../../patterns/waiting-scans';
import { useScreenTitle } from '../../patterns/screen-title';
import { useTerminalWarehouses } from '../../patterns/this-terminal';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import {
  waitingNotice,
  WorkResult,
  useWorkResult,
  workedItemsText,
  type WorkResultNotice,
} from '../../patterns/work-result';
import { CardProblem, CardReason, QtyField, steppedQty, WorkCard } from '../../patterns/work-card';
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
  qtyProblemOf,
} from './receipt';
import { qtyFieldId, ReceiptLines } from './receipt-lines';
import { ReceiptSheet } from './receipt-sheet';
import './screen.css';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/place-row.css';
import '../../patterns/scan-note.css';

const t = messages.productReceipt;
const wr = messages.workResult;
const required = messages.common.required;

const isRestrictedRejection = (error: ApiError | undefined): boolean =>
  error !== undefined &&
  (error.kind === 'validation' || error.kind === 'stateLocked'
    ? error.errors.some((item) => item.code === 'LOCATION_ITEM_RESTRICTED')
    : error.kind !== 'network' && error.code === 'LOCATION_ITEM_RESTRICTED');

type Outcome = 'putawayRejected' | 'rejected';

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
  const uoms = useUomCodes(lines.length > 0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const workResult = useWorkResult();
  const [rejectedKey, setRejectedKey] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [keypadFor, setKeypadFor] = useState<string | null>(null);
  const [scanSeq, setScanSeq] = useState(0);
  const [codeSeq, setCodeSeq] = useState(0);
  const [selection, setSelection] = useState<{ key: string; codeSeq: number } | null>(null);
  const [judgedSeq, setJudgedSeq] = useState(0);
  const [sending, setSending] = useState(false);
  const scans = useWaitingScans();
  const codeSeqRef = useRef(0);
  codeSeqRef.current = codeSeq;
  const [addedKey, setAddedKey] = useState<string | null>(null);
  const [duplicateKey, setDuplicateKey] = useState<string | null>(null);
  const [viewKey, setViewKey] = useState<string | null>(null);
  const [refusedStockedLotIds, setRefusedStockedLotIds] = useState<ReadonlySet<number>>(new Set());
  const contentsSection = useRef<HTMLDivElement | null>(null);
  const inFlight = useRef(false);
  const linesRef = useRef<DraftLine[]>([]);
  linesRef.current = lines;

  const warehouses = useWarehouses();
  const warehouse =
    (warehouses.data ?? []).find((each) => each.warehouseId === warehouseId) ?? null;

  const terminalWarehouse = useTerminalWarehouse();
  const { managed: managedWarehouses } = useTerminalWarehouses();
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

  const workWarehouseId = managedWarehouses.length > 1 ? terminalWarehouseId : null;

  useEffect(() => {
    if (
      workWarehouseId === null ||
      warehouseTouched.current ||
      linesRef.current.length > 0 ||
      warehouses.data?.some((each) => each.warehouseId === workWarehouseId) !== true
    ) {
      return;
    }

    setWarehouseId(workWarehouseId);
  }, [workWarehouseId, warehouses.data]);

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
  const lotMissing = scannedCode !== null && scannedLot.isSuccess && scannedLot.data === null;

  const locations = useLocations(warehouseId);
  const managed = managesLocations(locations.data ?? []);
  const scannedPlace = useLocationByCode(warehouseId, lotMissing && managed ? scannedCode : null);
  const placeFound = lotMissing && managed && scannedPlace.data != null;
  const codeNotFound =
    lotMissing &&
    !locations.isPending &&
    (!managed || (scannedPlace.isSuccess && scannedPlace.data === null));
  const atLocation = useLocationByCode(warehouseId, scannedLocation);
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
    (atLocation.data != null && (verdict === NOT_ALLOWED || verdict === UNDESIGNATED));

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  useAdvanceTo(lines.length > 0, contentsSection);

  useEffect(() => {
    if (!placeFound || scannedCode === null || judgedSeq === codeSeq) {
      return;
    }

    setJudgedSeq(codeSeq);
    setScannedLocation(scannedCode);
    setConfirmedOutside(false);
    signal('confirm');
  }, [placeFound, scannedCode, codeSeq, judgedSeq]);

  useEffect(() => {
    const lot = scannedLot.data;

    if (lot == null || lotRefusalOf(lot) !== null || refusedStockedLotIds.has(lot.lotId)) {
      return;
    }

    if (judgedSeq === codeSeq) {
      return;
    }

    setJudgedSeq(codeSeq);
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
  }, [scannedLot.data, codeSeq, judgedSeq, refusedStockedLotIds]);

  useEffect(() => {
    if (stockedLotIds === '') {
      return;
    }

    const ids = new Set(stockedLotIds.split(',').map(Number));

    setRefusedStockedLotIds((current) => new Set([...current, ...ids]));
    setLines((current) => current.filter((line) => !ids.has(line.lotId)));
  }, [stockedLotIds]);

  const looking =
    scannedCode !== null &&
    (scannedLot.isFetching ||
      (lotMissing && (locations.isPending || (managed && scannedPlace.isFetching))));
  const lookingWithoutWarehouse = lotMissing && warehouseId === null;
  const judging =
    judgedSeq !== codeSeq &&
    (placeFound || (foundLot !== null && lotRefusal === null && !lotStocked));
  const checkingStock =
    foundLot !== null &&
    (stocked.get(foundLot.lotId) === 'checking' ||
      alreadyStocked.some((line) => line.lotId === foundLot.lotId));
  const scanBusy = (looking && !lookingWithoutWarehouse) || judging || checkingStock;

  useNextScan(scans, scanBusy || sending || outcome !== null, (code) => {
    setScannedCode(code);
    setScanSeq((seq) => seq + 1);
    setCodeSeq((seq) => seq + 1);
    setAddedKey(null);
    setDuplicateKey(null);
    setViewKey(null);
    workResult.clear();
  });

  const unitScan = useScanField({
    onScan: (value) => {
      scans.add(value.trim());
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

  const itemOf = (line: DraftLine) => ({
    itemCode: itemLabels.get(line.itemId)?.itemCode ?? referenceLabel(itemCode(line.itemId)),
    itemName: itemLabels.get(line.itemId)?.itemName ?? '',
  });

  const finish = (notice: WorkResultNotice) => {
    restart();
    workResult.show(notice);
  };

  const submit = async () => {
    if (warehouse === null || destination === null || worker === null || plantId === null) {
      return;
    }

    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSending(true);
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

      const what = workedItemsText(
        lines.map((line) => ({
          itemId: line.itemId,
          itemCode: itemOf(line).itemCode,
          qty: Number(line.qty),
          uom: '',
        })),
      );
      const putawayLeft: WorkResultNotice = {
        tone: 'todo',
        title: wr.staged(what),
        action: { to: '/putaway', label: t.receivedOnly.action },
      };

      if (result === null || result.remaining.some(mine)) {
        finish(waitingNotice(what, t.held.description));
        return;
      }

      const taskIds = putawayTaskIdsOf(result.responses.get(draft.idempotencyKey));

      if (taskIds.length === 0) {
        finish(putawayLeft);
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

      finish(
        putaway === null || putaway.remaining.some(isMine)
          ? putawayLeft
          : {
              tone: 'done',
              title: wr.stored(what),
              body: managed ? wr.at(locationNameOrCode(destination)) : null,
            },
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  if (outcome !== null) {
    const rejection = rejected.find((record) => record.entry.idempotencyKey === rejectedKey);
    const rejectedReason =
      rejection === undefined || restrictedRejection ? null : reasonOf(rejection.error);

    return (
      <div className="product-receipt with-bottom-action-bar">
        {restrictedRejection ? <AlertBanner variant="error" title={t.location.notAllowed} /> : null}
        {outcome === 'putawayRejected' ? <RejectedNotice title={t.putawayRejected.title} /> : null}
        {outcome === 'rejected' ? (
          <>
            <RejectedNotice title={t.rejected.title} />
            {rejectedReason === null ? null : (
              <p className="product-receipt__reason">{rejectedReason}</p>
            )}
          </>
        ) : null}
        <BottomActionBar primary={{ label: t.another, onClick: restart }} />
      </div>
    );
  }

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

  const selected = lines.find((line) => line.key === selection?.key) ?? null;
  const picksLine = selection?.codeSeq === codeSeq && selected !== null;
  const cardLine = picksLine
    ? selected
    : ((duplicateAt >= 0 ? lines[duplicateAt] : added) ?? lines.at(-1) ?? null);
  const cardProblem = cardLine === null ? null : qtyProblemOf(cardLine);
  const editQty = (key: string) => {
    setSelection({ key, codeSeq });
    setKeypadFor(key);
  };

  const result =
    rejectTitle !== null && !picksLine ? (
      <WorkCard
        label={t.result.rejected}
        status={{ tone: 'error', title: t.result.rejected }}
        item={null}
      >
        <CardReason reason={rejectTitle}>
          {rejectDetail === null ? null : <p>{rejectDetail}</p>}
        </CardReason>
      </WorkCard>
    ) : cardLine === null ? null : (
      <WorkCard
        label={
          cardLine.key === duplicateKey
            ? t.result.duplicate
            : cardLine.key === addedKey
              ? t.result.added
              : itemOf(cardLine).itemCode
        }
        status={
          cardLine.key === duplicateKey
            ? {
                tone: 'warning',
                title: t.result.duplicate,
                details: [t.result.duplicateRow(duplicateAt + 1)],
              }
            : cardLine.key === addedKey
              ? { tone: 'success', title: t.result.added }
              : null
        }
        item={{
          code: itemOf(cardLine).itemCode,
          name: itemOf(cardLine).itemName,
          lot: <span>LOT {lotNoText(cardLine)}</span>,
        }}
      >
        <QtyField
          field={
            <input
              id={qtyFieldId(cardLine.key)}
              aria-label={required(t.contents.qtyLabel(nameOf(cardLine)))}
              aria-invalid={cardProblem === null ? undefined : true}
              inputMode="none"
              autoComplete="off"
              value={cardLine.qty}
              onFocus={() => {
                editQty(cardLine.key);
              }}
              onChange={(event) => {
                setQty(cardLine.key, event.target.value);
              }}
            />
          }
          unitName={uomLabelOf(uoms.data, cardLine.uomId)}
          canMinus={Number(cardLine.qty) > 1}
          canPlus
          onStep={(delta) => {
            setSelection({ key: cardLine.key, codeSeq });
            setQty(cardLine.key, steppedQty(cardLine.qty, delta));
          }}
        />
        {cardProblem === null ? null : <CardProblem>{t.contents.problem[cardProblem]}</CardProblem>}
      </WorkCard>
    );

  const placeSection = (
    <section className="product-receipt__section" aria-label={t.location.legend}>
      <div className="list-box">
        <p className="place-row">
          <span className="place-row__label">{t.location.legend}</span>
          {destination === null ? (
            <span className="place-row__value place-row__value--empty">
              {managed ? t.location.scanPlaceholder : t.location.none}
            </span>
          ) : (
            <strong className="place-row__value">
              {managed ? locationNameOrCode(destination) : t.location.whole}
            </strong>
          )}
        </p>
      </div>
      {lines.length === 0 ? null : managed ? (
        <>
          {designated.isError ? (
            <AlertBanner variant="warning" title={t.location.itemsLoadFailed} />
          ) : null}
          {atLocation.data == null ? null : verdict === MATCHED ? (
            <AlertBanner variant="success" title={t.location.matched} />
          ) : verdict === NOT_ALLOWED ? (
            <AlertBanner variant="error" title={t.location.notAllowed} />
          ) : verdict === UNDESIGNATED ? (
            confirmedOutside ? (
              <AlertBanner variant="info" title={t.location.undesignatedConfirmed} />
            ) : (
              <>
                <AlertBanner variant="warning" title={t.location.undesignated} />
                <div className="product-receipt__confirm">
                  <Button
                    variant="outlined"
                    size="xl"
                    onClick={() => {
                      setScannedLocation(null);
                      unitScan.focus();
                    }}
                  >
                    {t.location.rescan}
                  </Button>
                  <Button variant="outlined" size="xl" onClick={() => setConfirmedOutside(true)}>
                    {t.location.confirmUndesignated}
                  </Button>
                </div>
              </>
            )
          ) : verdict === ANYWHERE && !designated.isError ? (
            <AlertBanner variant="info" title={t.location.anywhere} />
          ) : null}
        </>
      ) : locations.data !== undefined && destination === null ? (
        <AlertBanner variant="error" title={t.location.noDefault} />
      ) : null}
    </section>
  );

  return (
    <div
      className={[
        'product-receipt',
        lines.length === 0 ? '' : 'with-bottom-action-bar',
        keypad === null ? '' : 'docked-pad-open',
      ]
        .filter((name) => name !== '')
        .join(' ')}
    >
      {unsavedGuard}
      {warehouse === null ? (
        <section className="product-receipt__section">
          <h2 className="list-title">{t.warehouse.legend}</h2>
          {warehouses.isError ? (
            <FailureBanner
              variant="error"
              title={failureText(warehouses.error, t.warehouse.loadFailed)}
            />
          ) : null}
          <label className="product-receipt__hidden" htmlFor="product-receipt-warehouse">
            {t.warehouse.pick}
          </label>
          <Select
            id="product-receipt-warehouse"
            placeholder={t.warehouse.pickPlaceholder}
            size="md"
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
      ) : (
        <>
          <ScanZone
            field={unitScan}
            label={required(t.unit.scanLabel)}
            prompt={t.unit.scanPlaceholder}
            checking={looking ? t.unit.loading : null}
          />
          <div className="product-receipt__status">
            <Steady holds={looking}>{result}</Steady>
          </div>
          <WorkResult result={workResult} />
          <section className="list-box" aria-label={t.warehouse.pick}>
            <p className="place-row">
              <span className="place-row__label">{t.warehouse.pick}</span>
              <strong className="place-row__value">{warehouse.warehouseName}</strong>
              <Button
                variant="outlined"
                size="sm"
                onClick={() => {
                  chooseWarehouse(null);
                }}
              >
                {t.warehouseChange}
              </Button>
            </p>
          </section>
        </>
      )}

      {lines.length === 0 && scannedLocation !== null ? placeSection : null}

      {lines.length === 0 ? null : (
        <>
          <section className="product-receipt__section" ref={contentsSection}>
            <h2 className="list-title">
              {t.contents.legend}
              <span className="list-title__count">{lines.length}</span>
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
              currentKey={cardLine?.key ?? null}
              editingKey={rejectTitle === null || picksLine ? (cardLine?.key ?? null) : null}
              duplicateKey={duplicateKey}
              focusKey={codeSeq}
              onSelect={editQty}
              onOpen={setViewKey}
            />
            {online ? null : <AlertBanner variant="info" title={t.releaseUnknown} />}
          </section>

          {placeSection}
          {saveFailed ? (
            <AlertBanner variant="error" title={t.saveFailed.title}>
              {t.saveFailed.description}
            </AlertBanner>
          ) : null}
          {plantId === null ? <p className="product-receipt__note">{t.noPlant}</p> : null}

          <BottomActionBar
            compact
            prompt={`${t.summary.count(lines.length)} ${total.toLocaleString('ko-KR')}`}
            primary={{
              label: t.submit,
              disabled: !ready || scanBusy || scans.waiting.length > 0,
              onClick: () => void submit(),
            }}
          />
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
              allowDecimal
            />
          )}
        </>
      )}
    </div>
  );
};
