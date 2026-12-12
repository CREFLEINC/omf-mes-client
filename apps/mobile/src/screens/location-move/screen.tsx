import { AlertBanner, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { playErrorTone } from '../../patterns/error-tone';
import {
  isStockableLocation,
  locationKeys,
  useLocationByCodeAnywhere,
  type Location,
} from '../../patterns/locations';
import { useLoadFailure } from '../../patterns/load-failure';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { runRequest } from '../../patterns/request';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useWorkerSession } from '../../patterns/worker-session';
import { useTerminalWarehouse } from '../putaway/queries';
import { useLotBalances, useWarehouses } from '../stock-transfer/queries';
import { TransferSheet } from '../stock-transfer/transfer-sheet';
import { qtyFieldId, TransferTally } from '../stock-transfer/transfer-tally';
import {
  MOVE_LABEL,
  SHIP_LABEL,
  canMove,
  heldLines,
  moveBlockOf,
  moveProblemOf,
  queuedShipsFor,
  sourcePickOf,
  toMoveDraft,
  type DraftLine,
  type MoveBlock,
} from '../stock-transfer/transfer';
import '../../patterns/scan-result.css';
import '../stock-transfer/screen.css';
import './screen.css';

const t = messages.locationMove;
const st = messages.stockTransfer;

type Outcome = 'held' | 'sent' | 'rejected';

type Problem =
  | { kind: 'otherWarehouse' }
  | { kind: 'notStockable' }
  | { kind: 'samePlace'; no: number }
  | { kind: 'alreadyThere' }
  | { kind: 'notMyWarehouse' };

const blockText = (why: MoveBlock): { title: string; body: string } => {
  switch (why) {
    case 'unassigned':
      return { title: t.problem.noWarehouse, body: t.problem.noWarehouseWhy };
    case 'unknown':
      return { title: t.problem.unknownWarehouse, body: t.problem.unknownWarehouseWhy };
    case 'other':
      return { title: t.problem.notMyWarehouse, body: t.problem.notMyWarehouseWhy };
  }
};

const useLocationCodes = (locationIds: readonly number[]): Map<number, string> => {
  const { client } = useApiClient();
  const unique = [...new Set(locationIds)];
  const found = useQueries({
    queries: unique.map((locationId) => ({
      queryKey: locationKeys.byId(locationId),
      queryFn: async () => {
        const data = await runRequest(() =>
          client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
        );

        return data.location;
      },
    })),
  });

  return new Map(
    found.flatMap((each) =>
      each.data === undefined ? [] : [[each.data.locationId, each.data.locationCode] as const],
    ),
  );
};

export const LocationMoveScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const { worker } = useWorkerSession();

  const [scanned, setScanned] = useState<string | null>(null);
  const [place, setPlace] = useState<Location | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [placedNotice, setPlacedNotice] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [duplicateLotId, setDuplicateLotId] = useState<number | null>(null);
  const [addedLotId, setAddedLotId] = useState<number | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const [viewLotId, setViewLotId] = useState<number | null>(null);
  const [stockGap, setStockGap] = useState<false | 'noStock' | 'inTransit'>(false);
  const [unknownBusinessUnit, setUnknownBusinessUnit] = useState(false);
  const [lifecycleNotice, setLifecycleNotice] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  const inFlight = useRef(false);
  const linesRef = useRef<DraftLine[]>([]);
  linesRef.current = lines;
  const placeRef = useRef<Location | null>(null);
  placeRef.current = place;

  const myWarehouse = useTerminalWarehouse();
  const myWarehouseId =
    myWarehouse === undefined || myWarehouse === null ? myWarehouse : myWarehouse.warehouseId;
  const block = moveBlockOf(myWarehouseId, null);

  const warehouses = useWarehouses();
  const foundLot = useScannedLot(scanned);
  const balances = useLotBalances(foundLot.data?.lotId ?? null);
  const lotMissing = scanned !== null && foundLot.data === null;
  const scannedPlace = useLocationByCodeAnywhere(lotMissing ? scanned : null);
  const itemLabels = useItemLabels(lines.map((line) => line.itemId));
  const placeCodes = useLocationCodes(lines.map((line) => line.fromLocationId));
  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  const held = heldLines(lines);
  const moveProblem = place === null ? null : moveProblemOf(lines, place.locationId);
  const queued = loaded
    ? queuedShipsFor(
        [...pendingOf(SHIP_LABEL), ...pendingOf(MOVE_LABEL)],
        lines.map((line) => line.lotId),
      )
    : 1;
  const ready =
    block === null && canMove(lines, place?.locationId ?? null, worker !== null, queued);

  useEffect(() => {
    const lot = foundLot.data;
    const rows = balances.data;

    if (lot === undefined || lot === null || rows === undefined) {
      return;
    }

    setScanned(null);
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

    if (myWarehouseId === undefined || myWarehouseId === null) {
      playErrorTone();
      return;
    }

    const mine = rows.filter((row) => row.warehouseId === myWarehouseId);
    const pick = sourcePickOf(mine.length > 0 ? mine : rows, warehouses.data ?? []);

    if (pick.kind !== 'row') {
      setStockGap(pick.kind === 'noStock' || pick.kind === 'inTransit' ? pick.kind : false);
      setUnknownBusinessUnit(pick.kind === 'unknownBusinessUnit');
      playErrorTone();
      return;
    }

    setStockGap(false);
    setUnknownBusinessUnit(false);

    const at = pick.row;
    const { locationId: fromLocationId, warehouseId, businessUnitId } = pick;

    if (warehouseId !== myWarehouseId) {
      setProblem({ kind: 'notMyWarehouse' });
      playErrorTone();
      return;
    }

    if (linesRef.current.some((each) => each.lotId === lot.lotId)) {
      setDuplicateLotId(lot.lotId);
      signal('warn');
      return;
    }

    if (placeRef.current?.locationId === fromLocationId) {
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
  }, [foundLot.data, balances.data, warehouses.data, myWarehouseId]);

  useEffect(() => {
    const found = scannedPlace.data;

    if (!lotMissing || found === undefined || found === null) {
      return;
    }

    setScanned(null);
    setScanKey((key) => key + 1);

    if (myWarehouseId === undefined || myWarehouseId === null) {
      playErrorTone();
      return;
    }

    if (found.warehouseId !== myWarehouseId) {
      setProblem({ kind: 'otherWarehouse' });
      playErrorTone();
      return;
    }

    if (!found.isActive || !isStockableLocation(found)) {
      setProblem({ kind: 'notStockable' });
      playErrorTone();
      return;
    }

    const same = linesRef.current.findIndex((line) => line.fromLocationId === found.locationId);

    if (same !== -1) {
      setProblem({ kind: 'samePlace', no: same + 1 });
      playErrorTone();
      return;
    }

    setPlace(found);
    setPlacedNotice(true);
    signal('confirm');
  }, [scannedPlace.data, lotMissing, myWarehouseId]);

  const notFound = lotMissing && scannedPlace.data === null;

  useEffect(() => {
    if (notFound) {
      setScanKey((key) => key + 1);
      playErrorTone();
    }
  }, [notFound]);

  const field = useScanField({
    onScan: (value) => {
      setViewLotId(null);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setStockGap(false);
      setUnknownBusinessUnit(false);
      setLifecycleNotice(null);
      setProblem(null);
      setPlacedNotice(false);
      setScanned(value.trim());
    },
  });

  const clear = () => {
    setLines([]);
    setScanned(null);
    setPlace(null);
    setAddedLotId(null);
    setDuplicateLotId(null);
    setViewLotId(null);
    setStockGap(false);
    setUnknownBusinessUnit(false);
    setLifecycleNotice(null);
    setProblem(null);
    setPlacedNotice(false);
  };

  const restart = () => {
    clear();
    setOutcome(null);
    setSaveFailed(false);
  };

  const holding = lines.length > 0;
  useBackStep(holding && outcome !== null, restart);
  const unsavedGuard = useUnsavedGuard(holding && outcome === null, clear);
  useBackStep(viewLotId !== null, () => {
    setViewLotId(null);
  });

  const keypadAt = lines.findIndex((line) => line.lotId === keypadFor);
  const keypad = keypadAt === -1 ? null : { at: keypadAt, line: lines[keypadAt] as DraftLine };

  const move = async () => {
    if (
      worker === null ||
      place === null ||
      myWarehouseId === undefined ||
      myWarehouseId === null ||
      inFlight.current
    ) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);
    setPlacedNotice(false);

    try {
      const draft = toMoveDraft(myWarehouseId, place, lines, new Date(), worker.workerNo);

      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      setOutcome(
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
          isRejected(draft.idempotencyKey)
          ? 'rejected'
          : result === null || result.remaining.some(mine)
            ? 'held'
            : 'sent',
      );
    } finally {
      inFlight.current = false;
    }
  };

  if (outcome !== null) {
    return (
      <div className="stock-transfer">
        {outcome === 'sent' ? <AlertBanner variant="success" title={st.sent.title} /> : null}
        {outcome === 'held' ? (
          <AlertBanner variant="warning" title={t.held.title}>
            {t.held.description}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={st.rejected.title}>
            {st.rejected.description}
            <Link to="/rejections">{st.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Button variant="filled" size="2xl" className="stock-transfer__wide" onClick={restart}>
          {st.another}
        </Button>
      </div>
    );
  }

  const itemOf = (line: DraftLine) => ({
    itemCode: itemLabels.get(line.itemId)?.itemCode ?? '',
    itemName: itemLabels.get(line.itemId)?.itemName ?? '',
  });
  const nameOf = (line: DraftLine): string => st.from.name(itemOf(line).itemCode, line.lotNo);
  const setQty = (lotId: number, value: string) => {
    setLines((current) =>
      current.map((each) => (each.lotId === lotId ? { ...each, qty: value } : each)),
    );
  };
  const viewed = lines.find((line) => line.lotId === viewLotId) ?? null;
  const added = lines.find((line) => line.lotId === addedLotId) ?? null;
  const duplicateAt = lines.findIndex((line) => line.lotId === duplicateLotId);
  const myWarehouseName =
    (warehouses.data ?? []).find((each) => each.warehouseId === myWarehouseId)?.warehouseName ??
    null;

  const rejectOf = (): { title: string; body: string | null; clear: () => void } | null => {
    if (foundLot.isError) {
      return {
        title: failureText(foundLot.error, st.from.loadFailed) ?? st.from.loadFailed,
        body: null,
        clear: () => setScanned(null),
      };
    }
    if (scannedPlace.isError) {
      return {
        title: failureText(scannedPlace.error, t.place.loadFailed) ?? t.place.loadFailed,
        body: null,
        clear: () => setScanned(null),
      };
    }
    if (notFound && scanned !== null) {
      return { title: t.scan.unknown, body: scanned, clear: () => setScanned(null) };
    }
    if (problem !== null) {
      const close = () => setProblem(null);

      switch (problem.kind) {
        case 'otherWarehouse':
          return {
            title: t.problem.otherWarehouse,
            body: t.problem.otherWarehouseWhy,
            clear: close,
          };
        case 'notStockable':
          return { title: t.problem.notStockable, body: t.problem.notStockableWhy, clear: close };
        case 'samePlace':
          return { title: t.problem.samePlace(problem.no), body: null, clear: close };
        case 'alreadyThere':
          return { title: t.problem.alreadyThere, body: null, clear: close };
        case 'notMyWarehouse':
          return { ...blockText('other'), clear: close };
      }
    }
    if (lifecycleNotice !== null) {
      return { title: lifecycleNotice, body: null, clear: () => setLifecycleNotice(null) };
    }
    if (stockGap === 'inTransit') {
      return {
        title: st.from.inTransit,
        body: t.problem.inTransitWhy,
        clear: () => setStockGap(false),
      };
    }
    if (stockGap) {
      return { title: st.from.noStock, body: null, clear: () => setStockGap(false) };
    }
    if (unknownBusinessUnit) {
      return {
        title: st.from.unknownBusinessUnit,
        body: st.from.unknownBusinessUnitWhy,
        clear: () => setUnknownBusinessUnit(false),
      };
    }

    return null;
  };
  const reject = rejectOf();

  const notice =
    scanned !== null && (foundLot.isPending || (lotMissing && scannedPlace.isPending)) ? (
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
        title={st.result.duplicate(duplicateAt + 1)}
        onDismiss={() => setDuplicateLotId(null)}
        dismissLabel={t.scan.close}
      />
    ) : placedNotice && place !== null && moveProblem === null ? (
      <AlertBanner
        variant="success"
        title={t.place.picked(place.locationCode)}
        onDismiss={() => setPlacedNotice(false)}
        dismissLabel={t.scan.close}
      />
    ) : added !== null ? (
      <AlertBanner
        variant="success"
        title={t.added(itemOf(added).itemCode, `${added.qty} ${uomOf(added.uomId)}`.trim())}
        onDismiss={() => setAddedLotId(null)}
        dismissLabel={t.scan.close}
      />
    ) : null;

  return (
    <div
      className={
        keypad === null
          ? 'stock-transfer location-move with-bottom-action-bar'
          : 'stock-transfer location-move with-bottom-action-bar docked-pad-open'
      }
    >
      <ScanZone
        field={field}
        label={t.scan.label}
        prompt={t.scan.prompt}
        tools={
          <IconButton
            icon={field.manual ? 'keyboard_return' : 'keyboard'}
            size="lg"
            aria-label={field.manual ? t.scan.manualSubmit : t.scan.manualLabel}
            onClick={field.manual ? field.submitManual : field.openManual}
          />
        }
        standby
      />
      <div className="stock-transfer__status">{notice}</div>
      {block === null ? null : (
        <AlertBanner variant="error" title={blockText(block).title}>
          {blockText(block).body}
        </AlertBanner>
      )}
      {saveFailed ? (
        <AlertBanner
          variant="error"
          title={st.saveFailed.title}
          onDismiss={() => setSaveFailed(false)}
          dismissLabel={t.scan.close}
        >
          {st.saveFailed.description}
        </AlertBanner>
      ) : null}

      <section
        className="location-move__place"
        data-set={place !== null}
        aria-label={t.place.label}
      >
        <Icon name="location_on" size={24} />
        <span className="location-move__place-text">
          <span className="location-move__place-label">{t.place.label}</span>
          {place === null ? (
            <span className="location-move__place-empty">{t.place.empty}</span>
          ) : (
            <span className="location-move__place-code">{place.locationCode}</span>
          )}
        </span>
      </section>

      {moveProblem === null ? null : (
        <AlertBanner variant="error" title={t.problem.samePlace(moveProblem.at + 1)} />
      )}
      {held.length > 0 ? (
        <AlertBanner variant="warning" title={st.hold.title(held.length)}>
          {st.hold.description}
        </AlertBanner>
      ) : null}

      {lines.length === 0 ? (
        <p className="location-move__empty">{t.tally.empty}</p>
      ) : (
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
          title={t.tally.title}
          qtyLabel={t.tally.qtyLabel}
          place={{ label: t.tally.from, of: (line) => placeCodes.get(line.fromLocationId) ?? '' }}
        />
      )}

      <BottomActionBar
        primary={{
          label: t.submit(lines.length),
          disabled: !ready,
          onClick: () => void move(),
        }}
      />

      {viewed === null ? null : (
        <TransferSheet
          line={viewed}
          item={itemOf(viewed)}
          fromWarehouse={myWarehouseName}
          uom={uomOf(viewed.uomId)}
          labels={{ title: t.sheet.title, qty: t.sheet.qty }}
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
            previousLabel: st.from.previousLine,
            nextLabel: st.from.nextLine,
          }}
          allowDecimal
        />
      )}
      {unsavedGuard}
    </div>
  );
};
