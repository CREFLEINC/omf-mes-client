import {
  isItemFilledByOther,
  isPickTakenByOther,
  isUnpickedByOther,
  reasonsOf,
} from './issue-errors';
import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation as useRoute } from 'react-router';

import { Button } from '../../patterns/button';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { RefreshBar } from '../../patterns/empty-list';
import { FitName } from '../../patterns/fit-name';
import { fillAboveBarRef } from '../../patterns/fill-height';
import { useBackStep } from '../../patterns/back-step';
import { LOT_HOLD_REASON, useCodeValues } from '../../patterns/code-values';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { locationShownName } from '../../patterns/location-label';
import { useLocation, useLocationNames } from '../../patterns/locations';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import {
  BASE_UNIT,
  checkEntry,
  formatPackQty,
  packageUnitOf,
  countedUnitOf,
  progressOf,
  packageText,
  qtyText,
  wholePackagesOf,
  type EntryUnit,
  type PackageQtyCheck,
  type PackageUnit,
  type Progress,
} from '../../patterns/package-qty';
import { useOutbox } from '../../patterns/outbox';
import { isShortagePlace, PlaceDialog } from '../../patterns/place-dialog';
import { referenceLabel } from '../../patterns/reference';
import { ScanZone } from '../../patterns/scan-zone';
import { ignoreScannerEnter } from '../../patterns/scanner-enter';
import {
  FoundShortageDialog,
  RecordShortageDialog,
  ShortageControls,
  type ShortageTarget,
} from '../../patterns/stock-shortage';
import { toApiError } from '../../patterns/request';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { WorkResult, useWorkResult } from '../../patterns/work-result';
import { QtyField, ScannedItem, WorkCard, type WorkStatus } from '../../patterns/work-card';
import { useWorkerSession } from '../../patterns/worker-session';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { issuedQtyByLine, readIssued, type IssuedRecord } from './issued-record';
import {
  cartLoadsOf,
  cartPartsOf,
  cartSizeOf,
  cartsFilledBy,
  isOutOfStock,
  printableCartNosOf,
  relabelOf,
  type CartLoad,
  type ChangedCart,
} from './cart';
import { useCloseCart } from './close-cart';
import { useMyPickedItems } from './scanned-bags';
import { useShareZones } from './shared-zones';
import { isInZones, needsZones, useMyZones, zonesOf } from './zones';
import {
  nextRowAfter,
  itemKeyOf,
  itemRowsOf,
  itemUnitOf,
  placeIdsOf,
  type ItemRow,
} from './item-rows';
import { ItemTable, MAX_PLACE_LINES } from './item-table';
import {
  isItemLevel,
  itemPackagesOf,
  scannedUnitOf,
  steadyUnitOf,
  placeNamesOf,
  itemTargetsOf,
  pickableRestOf,
  placesLeftOf,
  queuedItemPicksOf,
  queuedTotalsOf,
  toItemPickDraft,
} from './item-level';
import { UnpickDialog } from './unpick-dialog';
import {
  bagPlacesOf,
  goneBagsOf,
  isUnpickOf,
  openBagsOf,
  pendingIssueKeysOf,
  type Bag,
} from './bags';
import { useLinePackages } from './line-packages';
import { PickingOrderList } from './order-list';
import {
  batchIdOf,
  isOpenOrder,
  autoFillOf,
  emptyFillReasonOf,
  isBagAlreadyPicked,
  type SessionBag,
  isItemPickOf,
  isOutOfSequence,
  isOfOrder,
  hasIssuedAllPicked,
  pickQtyText,
  issuableQtyOf,
  unissuedQtyAt,
  matchesScannedItem,
  scanTargetOf,
  lineProblemOf,
  pickedQtyOf,
  qtyProblemOf,
  queuedIssueCountOf,
  queuedPicksOf,
  queuedQtyOf,
  packageNotesOf,
  remainingQtyOf,
  issuedTotalsOf,
  unpickedLineCount,
  toPickDraft,
  type PickTarget,
} from './picking';
import {
  pickingKeys,
  useApplyPickResponse,
  useLotPlaces,
  usePickingOrders,
  usePickingOrder,
  useQuietPickingRefresh,
  useLotStock,
} from './queries';
import { usePickUnit, useRegisterPickUnit, type PickUnitRegister } from './pick-unit';
import { resolvedPickIdsOf, type RetriedPick } from './resolved-picks';
import { ReturnedNotice } from './returned-notice';
import { StockNote } from './stock-note';
import { useBagUnpick } from './use-bag-unpick';
import { UnitDialog } from './unit-dialog';
import { useSettlingPicks } from './settling-picks';
import './screen.css';
import '../../patterns/screen-notice.css';

const t = messages.materialPicking;
const required = messages.common.required;

const PACKAGE_UNIT: EntryUnit = 'package';

/** `skipped` = 막힘 조건에 걸려 아무것도 하지 않음(#2594 — 다음 봉지 스캔이 앞 봉지에 머무는 근거). */
type PickResult = 'sent' | 'queued' | 'refused' | 'failed' | 'skipped';

type WaitingWork = { orderId: number | null; keys: readonly string[] } & (
  | { kind: 'pick'; picked: RetriedPick; sent: string }
  | { kind: 'unpick'; bags: readonly Bag[]; sent: string; rejected: string }
);

const QTY_FIELD_ID = 'picking-qty';

const PICK_CHECK_FRESH_MS = 10_000;

const NO_CHOSEN_ZONES: ReadonlySet<string> = new Set();

export const MaterialPickingScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const {
    dismissRejected,
    enqueue,
    flush,
    loaded,
    pendingEntries,
    pendingOf,
    rejected,
    rejectionOf,
    responseOf,
  } = useOutbox();
  const { worker } = useWorkerSession();
  const queryClient = useQueryClient();

  const opened = useRoute().state as { pickingOrderId?: number; itemCodes?: string[] } | null;
  const [orderId, setOrderId] = useState<number | null>(opened?.pickingOrderId ?? null);
  const [fixItemCodes, setFixItemCodes] = useState<readonly string[]>(opened?.itemCodes ?? []);
  const [unfinishedOnly, setUnfinishedOnly] = useState(false);
  const [lineId, setLineId] = useState<number | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [qty, setQty] = useState('');
  const [entryUnit, setEntryUnit] = useState<EntryUnit>(PACKAGE_UNIT);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const workResult = useWorkResult();
  const [rejectedItem, setRejectedItem] = useState<string | null>(null);
  const [takenItem, setTakenItem] = useState<string | null>(null);
  const [pickReasons, setPickReasons] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [pickSaveFailed, setPickSaveFailed] = useState<'storage' | 'recheck' | null>(null);
  const [myPickedItems, setMyPickedItems] = useMyPickedItems(orderId, worker?.workerNo ?? null);
  const [chosenZones, setMyZones, zonesReady] = useMyZones(orderId, worker?.workerNo ?? null);
  const [lastPlace, setLastPlace] = useState<string | null>(null);
  const [sessionBags, setSessionBags] = useState<readonly SessionBag[]>([]);
  const [waitingWork, setWaitingWork] = useState<WaitingWork | null>(null);
  const [bagNotice, setBagNotice] = useState<string | null>(null);
  const [waitingScans, setWaitingScans] = useState<string[]>([]);
  const inFlight = useRef(false);
  const [issuedRecords, setIssuedRecords] = useState<IssuedRecord[]>([]);
  const [scanSeq, setScanSeq] = useState(0);
  const [unpickItemKey, setUnpickItemKey] = useState<string | null>(null);
  const [unpickKeys, setUnpickKeys] = useState<ReadonlySet<string>>(new Set());
  const [checkNotice, setCheckNotice] = useState<{
    variant: 'success' | 'warning' | 'error';
    title: string;
  } | null>(null);
  const [chosenPlace, setChosenPlace] = useState<{ seq: number; locationId: number } | null>(null);
  const [unitOpen, setUnitOpen] = useState(false);
  const [unitFixSeq, setUnitFixSeq] = useState<number | null>(null);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [unitSaving, setUnitSaving] = useState(false);
  const [closingKey, setClosingKey] = useState<string | null>(null);
  const [closeError, setCloseError] = useState<string | null>(null);
  const closeCart = useCloseCart();
  const newLabels = useRef<number[]>([]);
  const [shortageKey, setShortageKey] = useState<string | null>(null);
  const [shortage, setShortage] = useState<{
    target: ShortageTarget;
    locationCode: string | null;
    row: ItemRow;
  } | null>(null);
  useEffect(() => {
    let dropped = false;

    void readIssued().then((records) => {
      if (!dropped) {
        setIssuedRecords(records);
      }
    });

    return () => {
      dropped = true;
    };
  }, []);

  const clearOrderWork = () => {
    setCheckNotice(null);
    setSessionBags([]);
    setBagNotice(null);
    setWaitingScans([]);
    setUnpickItemKey(null);
    setChosenPlace(null);
    setUnitOpen(false);
    setClosingKey(null);
    setShortageKey(null);
    setShortage(null);
    setScanned(null);
    setRejectedItem(null);
    setPickSaveFailed(null);
    setLastPlace(null);
    newLabels.current = [];
  };
  useEffect(clearOrderWork, [orderId]);

  const qtySection = useRef<HTMLElement | null>(null);

  const orders = usePickingOrders();
  const detail = usePickingOrder(orderId);
  const holdReasons = useCodeValues(LOT_HOLD_REASON);

  const heldReasonTextOf = (code: string): string => {
    if (holdReasons.isPending) {
      return t.lines.heldReasonLoading;
    }

    if (holdReasons.isError) {
      return t.lines.heldReasonFailed;
    }

    const found = (holdReasons.data ?? []).find((each) => each.code === code);

    return found === undefined ? t.lines.heldReasonUnknown(code) : t.lines.heldReason(found.name);
  };

  const order = detail.data?.order ?? null;
  const isClosed = order !== null && !isOpenOrder(order);
  const lines = detail.data?.lines ?? [];
  const itemLevel = isItemLevel(order);
  const targets: PickTarget[] = itemLevel ? itemTargetsOf(detail.data?.items ?? [], lines) : lines;
  const line = targets.find((each) => each.pickingLineId === lineId) ?? null;
  const lineLocation = useLocation(line?.locationId ?? null);
  const lineLocationName =
    line === null || lineLocation.data?.locationId !== line.locationId
      ? ''
      : locationShownName(lineLocation.data);
  const scannedLot = useScannedLot(scanned, { alwaysFresh: true, unique: true });
  const foundLot = scannedLot.data ?? null;
  const lifecycleNotice = lifecycleNoticeOf(foundLot);
  const pendingPicks = pendingOf(t.record.picked);
  const countedPicks = [
    ...pendingPicks,
    ...useSettlingPicks(pendingPicks, detail.dataUpdatedAt, (key) => {
      const refusal = rejectionOf(key);

      return refusal === null || isItemFilledByOther(refusal);
    }),
  ];
  const itemPicks = queuedItemPicksOf(countedPicks, orderId ?? -1);
  const queued = itemLevel
    ? queuedTotalsOf(targets, itemPicks)
    : queuedPicksOf(countedPicks, orderId ?? -1);
  const pendingAlternative = pendingOf(t.record.picked).some((entry) => {
    if (!isOfOrder(entry, orderId ?? -1) || isItemPickOf(entry, orderId ?? -1)) return false;
    if (entry.requiresLineResolution) return true;
    const id = Number(/lines\/(\d+):pick$/.exec(entry.path)?.[1]);
    const original = lines.find((each) => each.pickingLineId === id);
    const body = entry.body as { lotId?: number };
    return original === undefined || (body.lotId !== undefined && body.lotId !== original.lotId);
  });
  const alternative =
    !itemLevel && line !== null && foundLot !== null && foundLot.lotId !== line.lotId;
  const waitingForSplit = pendingAlternative || (alternative && queued.length > 0);
  const queuedIssues = queuedIssueCountOf(pendingOf(t.record.issued), orderId ?? -1);
  const openTargets = itemLevel
    ? targets.filter((each) => remainingQtyOf(each, queued) > 0)
    : targets;
  const itemRows = itemRowsOf(targets, queued, myPickedItems);
  const pendingUnpick = pendingOf(t.record.unpicked).some((entry) =>
    isUnpickOf(entry, orderId ?? -1),
  );
  const queuedPickCount = pendingOf(t.record.picked).filter((entry) =>
    isOfOrder(entry, orderId ?? -1),
  ).length;
  const openBags = openBagsOf(lines, pendingIssueKeysOf(pendingOf(t.record.issued), orderId ?? -1));
  const checkLocked =
    busy ||
    !loaded ||
    openBags.length === 0 ||
    queuedPickCount > 0 ||
    pendingAlternative ||
    pendingUnpick ||
    queuedIssues > 0 ||
    detail.isFetching ||
    detail.isError;

  const detailBlocked =
    detail.isError && (detail.data === undefined || toApiError(detail.error).kind !== 'network');

  const alreadyIssued = issuedTotalsOf(
    lines,
    issuedQtyByLine(issuedRecords, orderId ?? -1, (key) =>
      rejected.some((each) => each.entry.idempotencyKey === key),
    ),
    pendingOf(t.record.issued),
    orderId ?? -1,
  );
  const unpickedLines = unpickedLineCount(targets, queued);
  const pickableRest = itemLevel ? pickableRestOf(itemRows) : [];
  const carts = cartLoadsOf(itemRows, lines);
  const cart = line === null ? null : (carts.find((each) => each.key === itemKeyOf(line)) ?? null);
  const closing =
    busy || worker === null || order === null || !isOpenOrder(order)
      ? undefined
      : carts.find((each) => each.key === closingKey && isOutOfStock(each));

  const lotMatched =
    line !== null &&
    foundLot !== null &&
    !scannedLot.isFetching &&
    !scannedLot.isError &&
    matchesScannedItem(line, foundLot) &&
    lifecycleNotice === null;
  const itemPackages = itemPackagesOf(detail.data?.items ?? []);
  const lotPackage = lotMatched
    ? (packageUnitOf(foundLot.package) ?? itemPackages.get(line.itemId) ?? null)
    : null;
  const lotUnit = lotPackage?.qtyPerPackage === 1 ? null : lotPackage;
  const packageUnit =
    line === null || cart !== null
      ? null
      : countedUnitOf(
          scannedUnitOf(steadyUnitOf(detail.data?.items ?? [], line.itemId, lotUnit), lotUnit),
          [line.plannedQty],
        );
  const byPackage = packageUnit !== null && entryUnit === PACKAGE_UNIT;
  const uoms = useUomCodes(foundLot !== null || targets.length > 0);
  const linePackages = useLinePackages(lines);
  const pickUnit = usePickUnit(
    foundLot?.lotNo ?? null,
    lotMatched && lotUnit === null && line.cartLoadQty == null,
  );
  const registerPickUnit = useRegisterPickUnit();
  const unpick = useBagUnpick();
  const itemLabels = useItemLabels(foundLot === null || lotMatched ? [] : [foundLot.itemId]);
  const uomTextOf = (target: PickTarget | null): string =>
    target?.uomCode ?? uomLabelOf(uoms.data, target?.uomId);
  const baseUom = uomTextOf(line);
  const lotPlaces = useLotPlaces(
    itemLevel && lotMatched ? foundLot.lotId : null,
    order?.warehouseId ?? null,
  );
  const placesLeft =
    foundLot === null ? [] : placesLeftOf(lotPlaces.data ?? [], itemPicks, foundLot.lotNo);
  const askedPlace =
    placesLeft.length === 1
      ? (placesLeft[0] ?? null)
      : (placesLeft.find(
          (place) => chosenPlace?.seq === scanSeq && place.locationId === chosenPlace.locationId,
        ) ?? null);
  const placesReady = itemLevel && lotMatched && lotPlaces.isSuccess && !lotPlaces.isFetching;
  const choosingPlace = placesReady && placesLeft.length > 1 && askedPlace === null;
  const shortagePlace = askedPlace !== null && isShortagePlace(askedPlace) ? askedPlace : null;
  const pickPlace = shortagePlace === null ? askedPlace : null;
  const foundShortage = placesReady ? shortagePlace : null;
  const lotWithoutStock = placesReady && placesLeft.length === 0;
  const guideNames = placeNamesOf(targets);
  const askedNames = useLocationNames(
    [
      ...targets.flatMap((each) => placeIdsOf(each).slice(0, MAX_PLACE_LINES)),
      ...placesLeft.map((place) => place.locationId),
    ].filter((locationId) => !guideNames.has(locationId)),
  );
  const locationNames = new Map([...askedNames, ...guideNames]);
  const lineStock = useLotStock(
    !itemLevel && lotMatched ? foundLot.lotId : null,
    !itemLevel && lotMatched && order !== null && line.locationId !== null
      ? { warehouseId: order.warehouseId, locationId: line.locationId }
      : null,
  );
  const lotStock = itemLevel ? lotPlaces : lineStock;
  const lineStockNow =
    line === null || lineStock.data === null || lineStock.data === undefined
      ? null
      : lineStock.data.qty -
        unissuedQtyAt(
          lines,
          foundLot?.lotId ?? -1,
          lineStock.data.locationId,
          queued,
          alreadyIssued,
        );
  const stockNow = itemLevel ? (pickPlace?.qty ?? null) : lineStockNow;
  const entry: PackageQtyCheck | null =
    line === null
      ? null
      : checkEntry({
          text: qty,
          entryUnit: byPackage ? PACKAGE_UNIT : BASE_UNIT,
          unit: packageUnit,
          remaining: remainingQtyOf(line, queued),
          stock: stockNow,
        });
  /** 칸에 아직 저장하지 않은 봉지 값이 있다 — 다음 스캔이 먼저 저장하고, 나가려 하면 한 번 알린다(#2594). */
  const pendingBag = line !== null && lotMatched && foundLot !== null && qty.trim() !== '';
  const discardArmed = useRef(false);
  /** 저장 안 된 봉지를 두고 나가려는 첫 시도면 알리고 참을 돌려준다 — 두 번째 시도는 버리고 나간다. */
  const holdUnsavedBag = (): boolean => {
    if (pendingBag && !discardArmed.current) {
      discardArmed.current = true;
      setBagNotice(t.bag.unsaved);
      playErrorTone();
      return true;
    }
    discardArmed.current = false;
    setBagNotice(null);
    return false;
  };
  // 이번에 저장한 봉지를 다시 찍었다 — 수량을 채우지 않고 알린다. 더 집으려면 손으로 넣는다(#2594).
  const sessionDuplicate =
    cart === null && foundLot !== null && isBagAlreadyPicked(foundLot.lotNo, sessionBags);
  const sendQty = pickQtyText(qty, byPackage ? PACKAGE_UNIT : BASE_UNIT, packageUnit);

  const takeRelabel = (printable: readonly number[], changed: readonly ChangedCart[] = []) => {
    const { waiting, due } = relabelOf(newLabels.current, changed, printable);
    newLabels.current = waiting;

    return due;
  };
  const takeRelabelOfPicked = (): boolean =>
    takeRelabel(
      printableCartNosOf(
        queryClient.getQueryData<typeof detail.data>(pickingKeys.order(orderId))?.lines ?? [],
      ),
    );
  const applyPickResponse = useApplyPickResponse(orderId, ({ changedCarts }) => {
    takeRelabel([], changedCarts);
  });
  const queuedKeys = [
    ...pendingOf(t.record.picked).filter((entry) => isOfOrder(entry, orderId ?? -1)),
    ...pendingOf(t.record.issued).filter((entry) => isOfOrder(entry, orderId ?? -1)),
    ...pendingOf(t.record.unpicked).filter((entry) => isUnpickOf(entry, orderId ?? -1)),
  ].map((entry) => entry.idempotencyKey);
  const lastQueued = useRef({ orderId, keys: queuedKeys });

  useEffect(() => {
    const previous = lastQueued.current;

    lastQueued.current = { orderId, keys: queuedKeys };

    if (previous.orderId !== orderId || orderId === null) return;

    const left = previous.keys.filter((key) => !queuedKeys.includes(key));
    if (left.length === 0) return;
    if (left.map((key) => applyPickResponse(responseOf(key))).every(Boolean)) return;

    void queryClient.invalidateQueries({ queryKey: pickingKeys.order(orderId) });
  });

  const [filledSeq, setFilledSeq] = useState(-1);
  const [taking, setTaking] = useState(false);
  const waitingRef = useRef(waitingScans);
  waitingRef.current = waitingScans;
  const lineFromScan = useRef(false);
  const missedSeq = useRef(-1);
  useEffect(() => {
    discardArmed.current = false;
  }, [scanSeq, lineId]);

  const receiveScan = (value: string) => {
    const code = value.trim();
    workResult.clear();
    if (
      unpickItemKey !== null ||
      choosingPlace ||
      foundShortage !== null ||
      shortage !== null ||
      unitOpen ||
      closing !== undefined
    ) {
      playErrorTone();
      return;
    }
    setShortageKey(null);
    setWaitingScans((prev) => (prev.includes(code) ? prev : [...prev, code]));
  };
  const scanField = useScanField({ onScan: receiveScan });

  /**
   * 봉지 연속 스캔(#2594) — 칸에 앞 봉지 값이 있으면 먼저 저장하고, 저장이 안 되면 새 봉지로 넘어가지 않는다.
   * 지금 칸의 봉지를 다시 찍으면(스캐너 이중 읽기 포함) 저장하지 않고 알리기만 한다.
   */
  const takeScan = async (code: string) => {
    setClosingKey(null);
    setBagNotice(null);
    setCheckNotice(null);
    if (openBags.some((bag) => bag.lot.splitFromLot !== null && bag.lot.lotNo === code)) {
      setBagNotice(t.bag.picked);
      playErrorTone();
      return;
    }
    if (pendingBag && foundLot.lotNo === code) {
      setBagNotice(t.bag.duplicate(code));
      playErrorTone();
      return;
    }
    if (pendingBag) {
      const saved = await pick();
      if (saved === 'refused') {
        const again = t.bag.dropped([code, ...waitingRef.current].join(', '));
        setWaitingScans([]);
        setBagNotice((prev) => (prev === null ? again : `${prev}. ${again}`));
        return;
      }
      if (saved !== 'sent' && saved !== 'queued') {
        const dropped = [code, ...waitingRef.current];
        setWaitingScans([]);
        setBagNotice(
          dropped.length === 1
            ? t.bag.heldBack
            : `${t.bag.heldBack} ${t.bag.dropped(dropped.join(', '))}`,
        );
        playErrorTone();
        return;
      }
    } else {
      if (lineFromScan.current) setLineId(null);
      setPickSaveFailed(null);
      setRejectedItem(null);
    }
    setQty('');
    setEntryUnit(PACKAGE_UNIT);
    setScanned(code);
    setScanSeq((seq) => seq + 1);
  };

  const scanTarget =
    foundLot === null || scannedLot.isFetching || scannedLot.isError
      ? null
      : scanTargetOf(openTargets, foundLot, lineId, queued);
  const scanTargetId =
    scanTarget === null || scanTarget.pickingLineId === lineId ? null : scanTarget.pickingLineId;

  useEffect(() => {
    if (scanTargetId === null) return;
    lineFromScan.current = true;
    setLineId(scanTargetId);
  }, [scanTargetId]);

  const scanMissed =
    scanned !== null &&
    !scannedLot.isFetching &&
    scanTargetId === null &&
    (foundLot === null || line === null || !lotMatched || lotWithoutStock);

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  const lotAccepted =
    lotMatched &&
    !scannedLot.isFetching &&
    (!itemLevel || (placesLeft.length > 0 && shortagePlace === null));
  const signaledSeq = useRef(0);

  useEffect(() => {
    if (lotAccepted && signaledSeq.current !== scanSeq) {
      signaledSeq.current = scanSeq;
      signal('confirm');
    }
  }, [lotAccepted, scanSeq]);

  useEffect(() => {
    if (lotMatched && packageUnit !== null && qty === '') {
      setEntryUnit(PACKAGE_UNIT);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- LOT 이 맞았을 때만 돈다
  }, [lotMatched, packageUnit?.qtyPerPackage, scanSeq]);

  // 봉지 스캔마다 한 번 — min(봉지 재고, 남은 요청)을 채운다(#2594). 사람이 비운 칸은 다시 채우지 않는다.
  useEffect(() => {
    if (
      filledSeq === scanSeq ||
      line === null ||
      !lotMatched ||
      lotStock.isFetching ||
      stockNow === null ||
      qty !== ''
    ) {
      return;
    }
    setFilledSeq(scanSeq);
    // 이번에 저장한 봉지를 다시 찍었으면 남은 재고를 다시 채우지 않는다 — 다음 스캔에 두 번 더해진다(#2594).
    if (sessionDuplicate) return;
    const left = remainingQtyOf(line, queued);
    const fill = autoFillOf(
      stockNow,
      cart === null || itemLevel ? left : Math.min(left, cart.room),
      packageUnit,
    );
    if (fill === null) return;
    setEntryUnit(fill.entryUnit);
    setQty(fill.qty);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 스캔 · 재고 도착 때만 돈다
  }, [scanSeq, lotMatched, lotStock.isFetching, stockNow, line?.pickingLineId]);

  const awaitingFill =
    lotMatched &&
    (lotStock.isFetching || (qty === '' && filledSeq !== scanSeq && stockNow !== null));
  const askingPlace = choosingPlace || foundShortage !== null;
  const scanUnsettled =
    taking || scannedLot.isFetching || scanTargetId !== null || awaitingFill || askingPlace;
  const holdsView = busy || (scanUnsettled && !askingPlace) || waitingScans.length > 0;
  useQuietPickingRefresh(
    orderId,
    detail.data === undefined ||
      holdsView ||
      askingPlace ||
      shortage !== null ||
      (lotMatched && !lotWithoutStock) ||
      unpickItemKey !== null ||
      unitOpen ||
      closeCart.isPending ||
      queuedPickCount > 0 ||
      pendingUnpick,
  );
  const holdsViewNow = useRef(holdsView);
  holdsViewNow.current = holdsView;
  const settledView = useRef<{
    orderId: number;
    result: ReactNode;
    card: ReactNode;
    action: ReactNode;
    currentLineId: number | null;
    focusKey: string | null;
    progressOf: (row: ItemRow) => Progress;
  } | null>(null);

  useEffect(() => {
    if (busy || detail.isFetching || scanUnsettled) return;

    if (scanMissed && missedSeq.current !== scanSeq) {
      missedSeq.current = scanSeq;
      if (waitingScans.length > 0) {
        setBagNotice(t.bag.dropped(waitingScans.join(', ')));
        setWaitingScans([]);
      }
      return;
    }

    const next = waitingScans[0];
    if (next === undefined) return;

    setWaitingScans((prev) => prev.slice(1));
    setTaking(true);
    void takeScan(next).finally(() => {
      setTaking(false);
    });
  });
  const screenTop = useRef<HTMLDivElement | null>(null);
  const lineList = useRef<HTMLDivElement | null>(null);
  const lineListRef = useCallback((box: HTMLDivElement | null) => {
    lineList.current = box;

    return fillAboveBarRef(box);
  }, []);

  useLayoutEffect(() => {
    const box = lineList.current;

    if (box === null || lineId === null || holdsView) {
      return;
    }

    const reveal = () => {
      const row = box.querySelector<HTMLElement>('tbody tr[data-current="true"]');

      if (row === null) {
        return;
      }

      const head = box.querySelector('thead')?.getBoundingClientRect().height ?? 0;
      const rowTop = row.offsetTop - head;
      const rowBottom = row.offsetTop + row.offsetHeight;

      if (rowTop < box.scrollTop) {
        box.scrollTop = rowTop;
      } else if (rowBottom > box.scrollTop + box.clientHeight) {
        box.scrollTop = rowBottom + row.offsetHeight - box.clientHeight;
      }
    };

    reveal();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reveal);
    observer?.observe(box);

    return () => {
      observer?.disconnect();
    };
  }, [lineId, targets.length, holdsView]);
  const advancedSeq = useRef(scanSeq);

  useEffect(() => {
    const scannedNow = advancedSeq.current !== scanSeq;
    advancedSeq.current = scanSeq;

    if (!scannedNow && lineId === null) {
      return;
    }

    const card = qtySection.current;
    const target = card ?? screenTop.current;

    if (target === null || typeof target.scrollIntoView !== 'function') {
      return;
    }

    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    target.scrollIntoView({
      block: card === null ? 'start' : 'end',
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [scanSeq, lineId]);

  useBackStep(orderId !== null, () => {
    if (holdUnsavedBag()) return;
    setLineId(null);
    setScanned(null);
    setQty('');
    setEntryUnit(PACKAGE_UNIT);
    workResult.clear();
    setFixItemCodes([]);
    setOrderId(null);
  });
  const lineItemLabel = (line: PickTarget): string => {
    const label = `${line.itemCode ?? ''} ${line.itemName ?? ''}`.trim();

    return referenceLabel(label === '' ? { kind: 'unknown' } : { kind: 'named', label });
  };

  const placeNameOf = (row: ItemRow, locationId: number): string =>
    locationNames.get(locationId) ??
    row.lines.find((each) => each.locationId === locationId)?.locationCode ??
    row.target.places?.find((place) => place.locationId === locationId)?.locationCode ??
    '';

  const zones = zonesOf(itemRows, placeNameOf);
  const zonesShown = needsZones(itemRows, zones);
  const myZones = zonesShown ? chosenZones : NO_CHOSEN_ZONES;
  const zoneSelections = detail.data?.zoneSelections ?? [];
  useShareZones({
    pickingOrderId: orderId,
    workerNo: worker?.workerNo ?? null,
    zones: chosenZones,
    ready: zonesReady,
    selections: zoneSelections,
  });

  const chooseLine = (next: PickTarget) => {
    if (next.pickingLineId === lineId) {
      if (pendingBag || scanUnsettled) return;
    } else if (holdUnsavedBag()) return;
    setPickSaveFailed(null);
    setRejectedItem(null);
    setShortageKey(null);
    workResult.clear();
    lineFromScan.current = false;
    setCloseError(null);
    setClosingKey(itemKeyOf(next));
    setLineId(next.pickingLineId);
    setScanned(null);
    setQty('');
    setEntryUnit(PACKAGE_UNIT);
    scanField.focus({ preventScroll: true });
  };

  const bagsOf = (row: ItemRow): Bag[] =>
    openBags.filter((bag) => matchesScannedItem(row.target, bag.line));

  const openUnpick = (row: ItemRow) => {
    if (holdUnsavedBag()) return;
    setLineId(null);
    setScanned(null);
    setQty('');
    setEntryUnit(PACKAGE_UNIT);
    setRejectedItem(null);
    workResult.clear();
    setCheckNotice(null);
    const bags = bagsOf(row);
    setUnpickKeys(new Set(bags.length === 1 ? bags.map((bag) => bag.key) : []));
    setUnpickItemKey(row.key);
  };

  const openUnit = async () => {
    setUnitError(null);
    const { data } = await pickUnit.refetch();

    if (data === undefined) {
      setBagNotice(t.unit.loadFailed);
      playErrorTone();
      return;
    }
    setBagNotice(null);
    setUnitOpen(true);
  };

  const closeUnit = () => {
    setUnitOpen(false);
    scanField.focus({ preventScroll: true });
  };

  const registerUnit = async (body: PickUnitRegister) => {
    if (worker === null || pickUnit.data === undefined || unitSaving) return;

    const { unit, version } = pickUnit.data;
    setUnitSaving(true);
    setUnitError(null);

    try {
      await registerPickUnit.mutateAsync({ body, version, workerNo: worker.workerNo });
      await Promise.all([detail.refetch(), scannedLot.refetch()]);
      setQty('');
      setEntryUnit(PACKAGE_UNIT);
      setChosenPlace((prev) => (prev?.seq === scanSeq ? { ...prev, seq: scanSeq + 1 } : prev));
      setScanSeq(scanSeq + 1);
      setCheckNotice({
        variant: 'success',
        title: unit.unitCode === 'NONE' ? t.unit.done : t.unit.fixed,
      });
      closeUnit();
    } catch (cause) {
      const error = toApiError(cause);

      if (error.kind === 'conflict') await pickUnit.refetch();
      setUnitError(
        error.kind === 'network'
          ? t.unit.unknown
          : error.kind === 'conflict'
            ? t.unit.changed
            : reasonsOf(error).join(' ') || t.unit.failed,
      );
      playErrorTone();
    } finally {
      setUnitSaving(false);
    }
  };

  const leaveCartOpen = () => {
    setClosingKey(null);
    scanField.focus({ preventScroll: true });
  };

  const submitClose = async () => {
    if (closing?.open == null || worker === null || closeCart.isPending) return;

    setCloseError(null);

    try {
      const closed = await closeCart.mutateAsync({
        cart: closing.open,
        workerNo: worker.workerNo,
      });
      setClosingKey(null);
      setLineId(null);
      const { changedCarts = [], labelIssue } = closed;
      const relabel = takeRelabel(
        [closed.cartNo, ...changedCarts.map(({ newCartNo }) => newCartNo)],
        changedCarts,
      );
      const unlabelled = labelIssue === null || labelIssue.lastPrintOutcomeCode === 'FAILED';
      const title = t.cart.closed(closed.cartNo, `${formatPackQty(closed.qty)} ${closed.uomCode}`);
      workResult.show(
        relabel
          ? { tone: 'todo', title: `${title}\n${t.cart.relabel}` }
          : { tone: 'done', title, body: unlabelled ? t.cart.printLabel : null },
      );
      await queryClient.invalidateQueries({ queryKey: pickingKeys.order(orderId) });
      scanField.focus({ preventScroll: true });
    } catch (cause) {
      setCloseError(reasonsOf(toApiError(cause)).join(' ') || t.cart.closeFailed);
      playErrorTone();
    }
  };

  const refreshStock = () => {
    void queryClient.invalidateQueries({ queryKey: pickingKeys.stocks() });
    return detail.refetch();
  };

  const closeShortage = () => {
    setShortage(null);
    scanField.focus({ preventScroll: true });
  };

  const continueAfterShortage = (
    { target, locationCode, row }: NonNullable<typeof shortage>,
    recorded: string,
  ) => {
    closeShortage();
    setShortageKey(null);
    setScanned(null);
    setQty('');
    setLastPlace(locationCode);
    setCloseError(null);
    setClosingKey(row.key);
    workResult.show({ tone: 'done', title: messages.stockShortage.recorded(recorded) });
    const places =
      queryClient
        .getQueryData<typeof detail.data>(pickingKeys.order(orderId))
        ?.items.find((item) => item.itemId === target.itemId)?.locations ?? [];
    setLineId(
      places.some((place) => place.locationId !== target.locationId)
        ? row.target.pickingLineId
        : null,
    );
  };

  const pickFoundLot = (locationId: number) => {
    setChosenPlace({ seq: scanSeq, locationId });
    setSessionBags((prev) => prev.filter((bag) => bag.lotNo !== foundLot?.lotNo));
    void refreshStock();
    scanField.focus({ preventScroll: true });
  };

  const closeUnpick = () => {
    setUnpickItemKey(null);
    scanField.focus({ preventScroll: true });
  };

  const cartLoadText = ({ target, loaded, capacity, open }: CartLoad): string => {
    const load = [formatPackQty(loaded), formatPackQty(capacity), uomTextOf(target)] as const;

    return open !== null && (open.closed || open.labelPrinted)
      ? t.cart.resume(open.cartNo, ...load)
      : t.cart.load(...load);
  };

  const cartText = (load: CartLoad): string => {
    const [now = 0, rest = 0] = cartPartsOf(load, Number(sendQty));

    return rest === 0
      ? cartLoadText(load)
      : t.cart.spill(
          formatPackQty(now),
          formatPackQty(rest),
          uomTextOf(load.target),
          Math.ceil(rest / load.size),
        );
  };

  const cartFilledText = (qtyNow: number): string[] => {
    const filled = cart === null ? 0 : cartsFilledBy(cart, qtyNow);
    if (cart === null || filled === 0) return [];

    return [
      cart.order === null || cart.order.total === 1
        ? t.cart.filledOne
        : t.cart.filled(cart.order.number + filled - 1, cart.order.total),
    ];
  };

  const unpickRefusalOf = (
    chosen: readonly Bag[],
    reasons: readonly string[],
    fallback: string,
  ): string => {
    const latest = queryClient.getQueryData<typeof detail.data>(pickingKeys.order(orderId));
    const gone = goneBagsOf(chosen, latest?.lines);
    if (gone.length === 0) return reasons.join(' ') || fallback;
    return gone.length === chosen.length ? t.unpick.alreadyDone : t.unpick.partlyDone;
  };

  const dismissResolvedPicks = async (pickingOrderId: number, picked: RetriedPick) => {
    const latest = queryClient.getQueryData<typeof detail.data>(pickingKeys.order(pickingOrderId));
    const latestLines = latest?.lines ?? [];
    const sameItem = (
      isItemLevel(latest?.order ?? null)
        ? itemTargetsOf(latest?.items ?? [], latestLines)
        : latestLines
    ).filter((each) => each.itemCode === picked.itemCode);
    const filled = sameItem.length > 0 && sameItem.every((each) => remainingQtyOf(each) <= 0);
    const ids = resolvedPickIdsOf(rejected, pickingOrderId, picked, filled);

    if (ids.length > 0) await dismissRejected(...ids).catch(() => undefined);
  };

  const settleWaitingWork = async (work: WaitingWork) => {
    const causes = work.keys.flatMap((key) => rejectionOf(key) ?? []);
    const refused = causes.length > 0;
    const reasons = [...new Set(causes.flatMap(reasonsOf))];

    if (work.kind === 'pick') {
      const shown = workResult.notice?.tone === 'waiting';
      if (!refused) {
        if (work.orderId !== null) await dismissResolvedPicks(work.orderId, work.picked);
        if (shown)
          workResult.show(
            takeRelabelOfPicked()
              ? { tone: 'todo', title: `${work.sent}\n${t.cart.relabel}` }
              : { tone: 'done', title: work.sent },
          );
        return;
      }
      if (shown) workResult.clear();
      setSessionBags((prev) => prev.filter((bag) => bag.lotNo !== work.picked.lotNo));
      if (causes.some(isPickTakenByOther)) return;
      if (scanned === null) {
        setTakenItem(null);
        setPickReasons(reasons);
        setRejectedItem(work.picked.itemCode);
      }
      playErrorTone();
      return;
    }

    const elsewhere = causes.some(isUnpickedByOther);
    if (refused) await queryClient.invalidateQueries({ queryKey: pickingKeys.order(work.orderId) });
    setCheckNotice((prev) =>
      prev?.title !== t.unpick.queued
        ? prev
        : refused
          ? elsewhere
            ? null
            : { variant: 'error', title: unpickRefusalOf(work.bags, reasons, work.rejected) }
          : { variant: 'success', title: work.sent },
    );
    if (refused && !elsewhere) playErrorTone();
  };

  useEffect(() => {
    if (waitingWork === null) return;
    if (waitingWork.orderId !== orderId) {
      setWaitingWork(null);
      return;
    }
    if (pendingEntries.some((entry) => waitingWork.keys.includes(entry.idempotencyKey))) return;
    setWaitingWork(null);
    void settleWaitingWork(waitingWork);
  });

  const unpickBags = async (
    chosen: readonly Bag[],
    text: { done: string; queued: string; rejected: string },
  ) => {
    const order = detail.data?.order;

    setUnpickItemKey(null);

    if (
      order === undefined ||
      worker === null ||
      busy ||
      inFlight.current ||
      pendingUnpick ||
      chosen.length === 0
    ) {
      return;
    }

    inFlight.current = true;
    setBusy(true);

    try {
      const result = await unpick(order, chosen, worker.workerNo);

      if (result.kind === 'unsaved' || result.kind === 'rejected') {
        setCheckNotice({
          variant: 'error',
          title:
            result.kind === 'rejected'
              ? unpickRefusalOf(chosen, result.reasons, text.rejected)
              : t.saveFailed,
        });
        playErrorTone();
        return;
      }

      const goneLots = new Set(
        chosen.flatMap((bag) => [bag.lot.lotNo, bag.lot.splitFromLot?.lotNo ?? bag.lot.lotNo]),
      );
      setSessionBags((prev) => prev.filter((bag) => !goneLots.has(bag.lotNo)));

      if (result.kind === 'queued') {
        setCheckNotice({ variant: 'warning', title: text.queued });
        setWaitingWork({
          kind: 'unpick',
          orderId,
          keys: result.keys,
          bags: chosen,
          sent: text.done,
          rejected: text.rejected,
        });
        signal('warn');
        return;
      }

      setCheckNotice({ variant: 'success', title: text.done });
      signal('confirm');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const leaveScannedLot = () => {
    setLineId(null);
    setScanned(null);
    scanField.focus({ preventScroll: true });
  };

  const clearScannedLot = () => {
    setLineId(null);
    setScanned(null);
    setQty('');
    setEntryUnit(PACKAGE_UNIT);
    scanField.focus({ preventScroll: true });
  };

  const pick = async (): Promise<PickResult> => {
    const order = detail.data?.order;

    if (
      order === undefined ||
      line === null ||
      worker === null ||
      busy ||
      inFlight.current ||
      !lotMatched ||
      !isOpenOrder(order) ||
      foundLot === null ||
      waitingForSplit ||
      queuedIssues > 0 ||
      detail.isFetching ||
      detailBlocked ||
      lotStock.isFetching ||
      lotStock.isError ||
      stockNow === null ||
      Number(sendQty) > stockNow ||
      qtyProblemOf(sendQty, line) !== null
    ) {
      return 'skipped';
    }

    inFlight.current = true;
    setBusy(true);
    setPickSaveFailed(null);

    try {
      const isFresh = itemLevel && Date.now() - detail.dataUpdatedAt < PICK_CHECK_FRESH_MS;
      const refreshed = isFresh ? detail : await detail.refetch();
      const latestLine = refreshed.data?.lines.find(
        (each) => each.pickingLineId === line.pickingLineId,
      );
      const latestTarget = itemTargetsOf(
        refreshed.data?.items ?? [],
        refreshed.data?.lines ?? [],
      ).find((each) => each.pickingLineId === line.pickingLineId);
      const lineChanged =
        latestLine === undefined ||
        latestLine.pickedQty !== line.pickedQty ||
        latestLine.lotId !== line.lotId ||
        latestLine.plannedQty !== line.plannedQty;
      const recheckFailed = refreshed.isError && toApiError(refreshed.error).kind !== 'network';
      if (recheckFailed || (itemLevel ? latestTarget === undefined : lineChanged)) {
        setPickSaveFailed('recheck');
        playErrorTone();
        return 'failed';
      }
      const latestLeft =
        latestTarget === undefined
          ? null
          : remainingQtyOf(latestTarget, queuedTotalsOf([latestTarget], itemPicks));
      if (latestLeft !== null && Number(sendQty) > latestLeft) {
        if (latestLeft <= 0) {
          setLineId(null);
          setScanned(null);
          setQty('');
          setBagNotice(t.scan.itemDone(line.itemCode ?? ''));
        }
        playErrorTone();
        return latestLeft <= 0 ? 'refused' : 'failed';
      }
      const batchId = batchIdOf(order.pickingOrderId);
      const draft = itemLevel
        ? toItemPickDraft(
            order,
            line,
            foundLot.lotNo,
            pickPlace?.locationId ?? null,
            sendQty,
            batchId,
            new Date(),
            worker.workerNo,
          )
        : toPickDraft(
            order,
            line,
            sendQty,
            batchId,
            new Date(),
            worker.workerNo,
            pickedQtyOf(line, queued),
            foundLot,
          );

      const baseText = t.pack.qty(formatPackQty(Number(sendQty)), baseUom);
      const pickedQty =
        byPackage && packageUnit !== null
          ? `${formatPackQty(Number(qty.trim()))}\u00a0${packageUnit.unitName}`
          : baseText;

      try {
        await enqueue({
          ...draft,
          ...(line.itemCode == null ? {} : { itemCode: line.itemCode }),
          qtyText: pickedQty,
        });
      } catch {
        setPickSaveFailed('storage');
        playErrorTone();
        return 'failed';
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      for (const response of result?.responses.values() ?? []) applyPickResponse(response);
      if (!applyPickResponse(result?.responses.get(draft.idempotencyKey)))
        await queryClient.invalidateQueries({ queryKey: pickingKeys.order(orderId) });

      const refused = rejectionOf(draft.idempotencyKey);

      if (refused !== null) {
        setTakenItem(isPickTakenByOther(refused) ? (line.itemCode ?? '') : null);
        setPickReasons(reasonsOf(refused));
        setRejectedItem(line.itemCode ?? '');
        clearScannedLot();
        playErrorTone();
        return 'refused';
      }

      const queuedPick = result === null || result.remaining.some(mine);
      const saved: PickResult = queuedPick ? 'queued' : 'sent';
      const bagLotNo = foundLot.lotNo;
      const picked = { itemCode: line.itemCode ?? '', lotId: foundLot.lotId, lotNo: bagLotNo };
      if (!queuedPick) await dismissResolvedPicks(order.pickingOrderId, picked);
      setMyPickedItems((prev) => new Set(prev).add(itemKeyOf(line)));
      setLastPlace(
        pickPlace?.locationCode ?? line.locationCode ?? line.places?.[0]?.locationCode ?? null,
      );
      setSessionBags((prev) => [
        ...prev.filter((bag) => bag.lotNo !== bagLotNo),
        { lotNo: bagLotNo, itemId: line.itemId, qtyText: baseText },
      ]);

      const relabel = !queuedPick && takeRelabelOfPicked();
      workResult.show({
        tone: queuedPick ? 'waiting' : relabel ? 'todo' : 'done',
        title: [
          `${line.itemCode ?? ''} ${pickedQty}`,
          queuedPick ? t.pickDone.queued : t.pickDone.sent,
          ...(relabel ? [t.cart.relabel] : cartFilledText(Number(sendQty))),
        ].join('\n'),
      });
      if (queuedPick) {
        setWaitingWork({
          kind: 'pick',
          orderId,
          keys: [draft.idempotencyKey],
          picked,
          sent: `${line.itemCode ?? ''} ${pickedQty}\n${t.pickDone.sent}`,
        });
      }

      setCloseError(null);
      setClosingKey(itemKeyOf(line));
      setBagNotice(null);
      clearScannedLot();
      return saved;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const unpickLocked = checkLocked || scanUnsettled || waitingScans.length > 0 || worker === null;
  const unpickRow = itemRows.find((row) => row.key === unpickItemKey);
  const unpickTargets = unpickRow === undefined ? [] : bagsOf(unpickRow);

  const itemPackOf = (row: ItemRow): PackageUnit | null =>
    cartSizeOf(row.target) !== null
      ? null
      : steadyUnitOf(
          detail.data?.items ?? [],
          row.target.itemId,
          itemUnitOf(
            itemLevel
              ? { ...row, lines: lines.filter((each) => each.itemId === row.target.itemId) }
              : row,
            linePackages,
          ),
        );

  if (orderId === null) {
    settledView.current = null;
    const isEmpty = orders.isSuccess && orders.data.every((each) => each.stockAvailable === false);

    return (
      <div className={isEmpty ? 'picking-out with-bottom-action-bar' : 'picking-out'}>
        <WorkResult result={workResult} />
        <PickingOrderList
          orders={orders}
          unfinishedOnly={unfinishedOnly}
          onUnfinishedOnly={setUnfinishedOnly}
          onChoose={(pickingOrderId) => {
            workResult.clear();
            setOrderId(pickingOrderId);
          }}
        />
        {isEmpty ? (
          <RefreshBar refreshing={orders.isFetching} onRefresh={() => void orders.refetch()} />
        ) : null}
      </div>
    );
  }

  const problem =
    line === null
      ? null
      : remainingQtyOf(line, queued) <= 0
        ? 'done'
        : lotMatched && foundLot?.lotId !== line.lotId
          ? null
          : lineProblemOf(line, queued);
  const matched = lotMatched && !lotWithoutStock;
  const nextRow =
    order !== null && isOpenOrder(order)
      ? nextRowAfter(
          itemRows.filter((row) => isInZones(row, myZones, placeNameOf)),
          lastPlace,
        )
      : null;
  const cardLine = line === null || problem === 'done' ? (nextRow?.target ?? null) : line;
  const cardRow =
    cardLine === null ? null : (itemRows.find((row) => row.key === itemKeyOf(cardLine)) ?? null);
  const entering = matched && problem === null;
  const rowUnitOf = (row: ItemRow): PackageUnit | null => {
    if (row.key !== cardRow?.key) return itemPackOf(row);
    if (entryUnit !== PACKAGE_UNIT) return null;
    return entering ? packageUnit : itemPackOf(row);
  };
  const rowDoneOf = (row: ItemRow): number =>
    row.picked + (entering && row.key === cardRow?.key ? (entry?.baseQty ?? 0) : 0);
  const rowProgressOf = (row: ItemRow): Progress =>
    progressOf(rowDoneOf(row), row.planned, uomTextOf(row.target), rowUnitOf(row));
  const lotQtyTextOf = (row: ItemRow, qty: number): string => {
    const unit = countedUnitOf(rowUnitOf(row), [rowDoneOf(row), row.planned]);
    const uom = uomTextOf(row.target);

    return unit === null ? t.pack.qty(formatPackQty(qty), uom) : packageText(qty, unit, uom);
  };
  const lotUnitOfCard = entering && cart === null ? lotUnit : null;
  const cardUnit = packageUnit ?? lotUnitOfCard ?? (cardRow === null ? null : itemPackOf(cardRow));

  const padOpen = keypadOpen && line !== null && matched;

  const qtyMessage = (): string | undefined => {
    if (busy || line === null || qty.trim() === '') {
      return undefined;
    }

    if (byPackage && packageUnit !== null && entry !== null) {
      switch (entry.problem) {
        case null:
          return undefined;
        case 'notNumber':
        case 'notPositive':
          return t.qty.problem[entry.problem];
        case 'notInteger':
          return t.pack.problem.notInteger(packageUnit.unitName);
        case 'overPackages':
          return undefined;
        case 'overPlanned':
          return t.pack.problem.overPlanned(
            qtyText(remainingQtyOf(line, queued), baseUom, packageUnit),
          );
      }
    }

    const trouble = qtyProblemOf(qty, line, queued);

    if (trouble === null) {
      return undefined;
    }

    return trouble === 'overPlanned'
      ? t.qty.problem.overPlanned(formatPackQty(remainingQtyOf(line, queued)))
      : t.qty.problem[trouble];
  };

  const picking = line !== null && problem === null && matched;
  // 스캔 뒤 자동 값을 채우지 못해 칸이 비었다 — 「0 BAG」만 보이지 않게 이유를 알린다.
  // 재고 조회가 성공했는데 양수 재고 줄이 없으면(null) 재고 0 으로 본다. 조회 실패면(이전 값이 남아도) 알리지 않는다.
  const stockForReason =
    stockNow ?? (!itemLevel && lineStock.isSuccess && lineStock.data === null ? 0 : null);
  const emptyFill =
    line !== null &&
    matched &&
    foundLot !== null &&
    qty.trim() === '' &&
    !awaitingFill &&
    lotStock.isSuccess &&
    !lotStock.isFetching
      ? emptyFillReasonOf(stockForReason, remainingQtyOf(line, queued))
      : null;
  const unitText = byPackage && packageUnit !== null ? packageUnit.unitName : baseUom;
  const stepLimit =
    line === null
      ? 0
      : byPackage && packageUnit !== null
        ? wholePackagesOf(remainingQtyOf(line, queued), packageUnit)
        : remainingQtyOf(line, queued);
  const lotLimit =
    stockNow === null
      ? Number.POSITIVE_INFINITY
      : byPackage && packageUnit !== null
        ? wholePackagesOf(stockNow, packageUnit)
        : stockNow;
  const plusLimit = Math.min(stepLimit, lotLimit);
  const stepQty = (delta: number) => {
    const now = Number(qty.trim());
    const next = Math.min(plusLimit, Math.max(0, (Number.isFinite(now) ? now : 0) + delta));
    setQty(next === 0 ? '' : formatPackQty(next));
  };
  const cardFacts =
    cardLine === null || !entering
      ? []
      : [
          cardLine.expiryDate !== null && cardLine.expiryDate !== undefined
            ? t.lines.expiry(cardLine.expiryDate)
            : cardLine.manufacturedAt === null || cardLine.manufacturedAt === undefined
              ? ''
              : t.lines.manufactured(cardLine.manufacturedAt.slice(0, 10)),
          cardLine.pickSequenceRank === null || cardLine.pickSequenceRank === undefined
            ? ''
            : t.lines.rank(cardLine.pickSequenceRank),
        ].filter((fact) => fact !== '');
  const heldLines = lines.filter(
    (each) =>
      lineProblemOf(each, queued) === 'held' &&
      !(itemLevel && (each.issuedQty ?? 0) >= each.pickedQty),
  );
  const queuedLines = targets.filter((each) => queuedQtyOf(each, queued) > 0);

  const scannedItem =
    foundLot === null
      ? undefined
      : itemRows.find((row) => matchesScannedItem(row.target, foundLot));
  const itemScanNotice = (): string | null => {
    if (!itemLevel || foundLot === null || scannedLot.isError || lotMatched) return null;
    return scannedItem?.state === 'done'
      ? t.scan.itemDone(scannedItem.target.itemCode ?? '')
      : scannedItem === undefined
        ? t.scan.notInOrder
        : null;
  };
  const cardPlaceName = (): string | null => {
    if (line === null || cardLine !== line) {
      const [firstPlace] = cardRow?.locationIds ?? [];
      return cardRow === null || firstPlace === undefined ? null : placeNameOf(cardRow, firstPlace);
    }
    if (alternative) return null;
    if (itemLevel) {
      const place = pickPlace ?? line.places?.[0];
      return place === undefined
        ? null
        : (locationNames.get(place.locationId) ?? place.locationCode);
    }
    if (line.locationCode === undefined) return null;
    return lineLocationName === '' ? line.locationCode : lineLocationName;
  };

  const cardPlaceId = (): number | null => {
    if (line === null || cardLine !== line) return cardRow?.locationIds[0] ?? null;
    if (alternative) return null;
    if (itemLevel) return (pickPlace ?? line.places?.[0])?.locationId ?? null;
    return line.locationId;
  };
  const shortagePlaceId =
    itemLevel && order !== null && isOpenOrder(order) && worker !== null ? cardPlaceId() : null;
  const cardKey =
    cardRow === null || shortagePlaceId === null
      ? null
      : `${cardRow.key}@${String(shortagePlaceId)}`;
  const shortageShown = cardKey !== null && shortageKey === cardKey;
  const toggleShortage = () => {
    if (holdsViewNow.current) return;
    setShortageKey(shortageShown ? null : cardKey);
    scanField.focus({ preventScroll: true });
  };
  const openShortage = () => {
    if (holdsViewNow.current || order === null || cardRow === null || shortagePlaceId === null)
      return;
    const { itemId, itemCode, itemName, places } = cardRow.target;
    setShortage({
      target: {
        warehouseId: order.warehouseId,
        locationId: shortagePlaceId,
        place: cardPlaceName() ?? '',
        itemId,
        itemCode: itemCode ?? '',
        itemName: itemName ?? '',
      },
      locationCode:
        places?.find((place) => place.locationId === shortagePlaceId)?.locationCode ?? null,
      row: cardRow,
    });
  };
  const stockNote = () => {
    const locationId = cardPlaceId();
    if (order === null || cardLine === null || locationId === null || stockNow === null) {
      return null;
    }
    const taken = lines
      .filter((each) => each.itemId === cardLine.itemId && each.locationId === locationId)
      .reduce((sum, each) => sum + issuableQtyOf(each, queued, alreadyIssued), 0);

    return (
      <StockNote
        lotStock={stockNow}
        itemId={cardLine.itemId}
        warehouseId={order.warehouseId}
        locationId={locationId}
        taken={taken}
        textOf={(stock) =>
          packageUnit === null
            ? qtyText(stock, baseUom, null)
            : packageText(stock, packageUnit, baseUom)
        }
      />
    );
  };

  const blockedTexts: Readonly<Record<string, string>> = t.scan.blocked;
  const pickedHere =
    foundLot !== null &&
    (isBagAlreadyPicked(foundLot.lotNo, sessionBags) ||
      lines.some((each) =>
        each.pickedLots?.some(
          (lot) => lot.lotNo === foundLot.lotNo || lot.splitFromLot?.lotNo === foundLot.lotNo,
        ),
      ));
  const noStockText =
    blockedTexts[foundLot?.statusCode ?? ''] ?? (pickedHere ? t.scan.picked : t.scan.noStock);
  const scanNotice =
    busy || scanned === null || scannedLot.isFetching || scanTargetId !== null
      ? null
      : (lifecycleNotice ??
        itemScanNotice() ??
        (lotWithoutStock ? noStockText : null) ??
        (scannedLot.isError || foundLot === null
          ? t.scan.lookupFailed
          : line === null
            ? scannedItem === undefined
              ? t.scan.notInOrder
              : t.scan.chooseLine
            : !lotMatched
              ? scannedItem === undefined
                ? t.scan.notInOrder
                : t.scan.mismatch(line.itemCode ?? '')
              : null));

  const scannedTitle = (
    <span className="pick-card__scanned">
      <span>{line?.itemCode ?? ''}</span>
      <span>{cardPlaceName()}</span>
    </span>
  );
  const cardStatus = (): WorkStatus | null => {
    if (scanNotice !== null) return { tone: 'error', title: scanNotice, details: [bagNotice] };
    if (pickSaveFailed !== null) {
      const title = pickSaveFailed === 'storage' ? t.saveFailed : t.recheckFailed;
      return { tone: 'error', title, details: [bagNotice] };
    }
    if (lotMatched && lotStock.isError) return { tone: 'error', title: t.scan.stockFailed };
    if (rejectedItem !== null && rejectedItem === takenItem)
      return {
        tone: 'warning',
        title: t.pickDone.handledElsewhere(rejectedItem),
        details: [bagNotice],
      };
    if (rejectedItem !== null) {
      const reasons = pickReasons.length === 0 ? [t.pickOutcome.rejected.description] : pickReasons;
      return {
        tone: 'error',
        title: t.pickDone.rejected(rejectedItem),
        details: [reasons.join(' '), bagNotice],
      };
    }
    if (bagNotice !== null) return { tone: 'warning', title: bagNotice };
    if (sessionDuplicate) return { tone: 'warning', title: t.bag.duplicate(foundLot.lotNo) };
    if (emptyFill !== null && foundLot !== null)
      return { tone: 'warning', title: t.bag.emptyFill[emptyFill](foundLot.lotNo) };
    if (checkNotice !== null)
      return {
        tone: checkNotice.variant,
        title: checkNotice.title,
      };
    if (pendingAlternative) return { tone: 'warning', title: t.scan.pending };
    if (line !== null && (entering || (busy && scanned !== null))) {
      return isOutOfSequence(line, targets, queued)
        ? { tone: 'warning', title: t.outOfSequence }
        : { tone: 'success', title: scannedTitle };
    }
    if (problem === 'held') return { tone: 'warning', title: t.lines.held };
    return null;
  };
  const status = cardStatus();
  const cardShown = cardLine !== null || status !== null;
  const wrongItem =
    scanNotice === null ||
    foundLot === null ||
    (cardLine !== null && matchesScannedItem(cardLine, foundLot)) ||
    scanNotice.includes(itemLabels.get(foundLot.itemId)?.itemCode ?? scanNotice)
      ? undefined
      : itemLabels.get(foundLot.itemId);
  const cardPack =
    cardUnit === null
      ? null
      : t.card.pack(cardUnit.unitName, formatPackQty(cardUnit.qtyPerPackage), uomTextOf(cardLine));

  const cartPack = pickUnit.data?.unit.itemCartLoadQty ?? cardLine?.cartLoadQty ?? null;
  const packText =
    cardPack ??
    (entering && cartPack !== null
      ? t.unit.cartPack(formatPackQty(cartPack), uomTextOf(cardLine))
      : null);
  const unitSwitch =
    cardLine !== null && packText !== null ? (
      <button
        type="button"
        className="pick-card__unit-switch"
        aria-label={
          packageUnit === null
            ? undefined
            : entryUnit === PACKAGE_UNIT
              ? t.pack.enterInBase(baseUom)
              : t.pack.enterInPackage(packageUnit.unitName)
        }
        onClick={() => {
          if (packageUnit === null) {
            setUnitFixSeq(unitFixSeq === scanSeq ? null : scanSeq);
            return;
          }
          setUnitFixSeq(entryUnit === PACKAGE_UNIT ? scanSeq : null);
          setEntryUnit(entryUnit === PACKAGE_UNIT ? BASE_UNIT : PACKAGE_UNIT);
          if (entering) setQty('');
        }}
      >
        <Icon name="swap_horiz" size={14} />
        {packText}
      </button>
    ) : null;
  const unitLocked = busy || worker === null || pickUnit.isFetching;
  const unitAction = !entering ? null : packText !== null ? (
    unitFixSeq !== scanSeq ? null : (
      <button
        type="button"
        className="pick-card__unit-fix"
        disabled={unitLocked}
        onClick={() => void openUnit()}
      >
        {t.unit.fix}
      </button>
    )
  ) : pickUnit.data?.unit.unitCode === 'NONE' ? (
    <span className="pick-card__unit-missing">
      {t.unit.missing}
      <Button variant="outlined" size="sm" disabled={unitLocked} onClick={() => void openUnit()}>
        {t.unit.register}
      </Button>
    </span>
  ) : null;

  const cardNotes =
    cardLine === null || wrongItem !== undefined
      ? []
      : [
          ...cardFacts,
          ...packageNotesOf(
            cart !== null && cardLine.requiredQty == null
              ? { ...cardLine, cartLoadQty: null }
              : cardLine,
            packageUnit?.qtyPerPackage ?? null,
            uomTextOf(cardLine),
            formatPackQty,
          ),
        ];
  const factsRow =
    cardNotes.length === 0 ? null : (
      <p className="pick-card__facts">
        {cardNotes.map((fact) => (
          <span key={fact}>{fact}</span>
        ))}
      </p>
    );
  const scannedCard = status !== null && status.title === scannedTitle;
  const nextProgress = cardRow === null ? null : rowProgressOf(cardRow);
  const card = !cardShown ? null : (
    <WorkCard
      label={t.card.label}
      cardRef={qtySection}
      status={status}
      item={
        wrongItem !== undefined || cardLine === null || cardRow === null || !entering || scannedCard
          ? null
          : {
              code: cardLine.itemCode ?? lineItemLabel(cardLine),
              name: cardLine.itemName ?? '',
              place: cardPlaceName(),
            }
      }
    >
      {wrongItem !== undefined ? (
        <ScannedItem code={wrongItem.itemCode} name={wrongItem.itemName} />
      ) : cardLine === null || nextProgress === null ? null : !entering ? (
        <div className="pick-card__next" data-shortage={shortageShown}>
          <p>
            <strong>{cardPlaceName()}</strong>
            <span>
              <strong>
                {nextProgress.done}/{nextProgress.total}
              </strong>{' '}
              {nextProgress.unitName}
            </span>
          </p>
          <p>
            <strong>{cardLine.itemCode ?? lineItemLabel(cardLine)}</strong>
          </p>
          {cardLine.itemName ? <p>{cardLine.itemName}</p> : null}
          {factsRow}
          {cardKey === null ? null : (
            <ShortageControls
              item={cardLine.itemCode ?? lineItemLabel(cardLine)}
              shown={shortageShown}
              disabled={queuedPickCount > 0 || pendingUnpick}
              onToggle={toggleShortage}
              onOpen={openShortage}
            />
          )}
        </div>
      ) : (
        <div className={scannedCard ? 'pick-card__entry' : undefined}>
          {scannedCard ? (
            <FitName
              className="work-card__name"
              text={cardLine.itemName ?? ''}
              min={11}
              lines={1}
              plain
            />
          ) : null}
          <p className="pick-card__lot">{t.card.lot(foundLot?.lotNo ?? '')}</p>
          <QtyField
            total={formatPackQty(stepLimit)}
            unitName={unitText}
            canMinus={!busy && Number(qty.trim() || '0') > 0}
            canPlus={!busy && Number(qty.trim() || '0') < plusLimit}
            onStep={stepQty}
            field={
              <input
                id={QTY_FIELD_ID}
                aria-label={required(t.qty.label)}
                aria-invalid={qtyMessage() === undefined ? undefined : true}
                aria-describedby={qtyMessage() === undefined ? undefined : `${QTY_FIELD_ID}-error`}
                inputMode="none"
                autoComplete="off"
                placeholder="0"
                style={{ width: `${String(Math.max(1, qty.length))}ch` }}
                value={qty}
                onChange={(event) => {
                  setQty(event.target.value);
                }}
                onFocus={() => {
                  setKeypadOpen(true);
                }}
              />
            }
          />
          {qtyMessage() === undefined ? null : (
            <p id={`${QTY_FIELD_ID}-error`} className="pick-card__error" role="alert">
              {qtyMessage()}
            </p>
          )}
          <div className="pick-card__unit">
            {unitSwitch}
            {unitAction}
            {stockNote()}
          </div>
          {factsRow}
          {cart === null ? null : (
            <p className="pick-card__cart">
              <strong>{cartText(cart)}</strong>
              {cart.order === null ? null : (
                <span>{t.cart.order(cart.order.number, cart.order.total)}</span>
              )}
            </p>
          )}
        </div>
      )}
    </WorkCard>
  );
  const action =
    detail.isPending || !picking ? null : (
      <BottomActionBar
        primary={{
          label: t.pick,
          busy,
          disabled:
            busy ||
            !loaded ||
            (byPackage && entry?.problem !== null) ||
            !lotMatched ||
            order === null ||
            !isOpenOrder(order) ||
            worker === null ||
            waitingForSplit ||
            queuedIssues > 0 ||
            detail.isFetching ||
            detailBlocked ||
            lotStock.isFetching ||
            lotStock.isError ||
            stockNow === null ||
            Number(sendQty) > stockNow ||
            line === null ||
            qtyProblemOf(sendQty, line) !== null,
          onClick: () => {
            if (!holdsViewNow.current) void pick();
          },
        }}
      />
    );
  if ((!holdsView && foundShortage === null) || settledView.current?.orderId !== orderId) {
    settledView.current = {
      orderId,
      result: <WorkResult result={workResult} brief />,
      card,
      action,
      currentLineId: wrongItem === undefined ? lineId : null,
      focusKey: wrongItem === undefined ? (cardRow?.key ?? null) : null,
      progressOf: rowProgressOf,
    };
  }
  const shown = settledView.current;

  return (
    <div
      ref={screenTop}
      className={
        padOpen
          ? 'picking-out with-bottom-action-bar docked-pad-open'
          : shown.action !== null
            ? 'picking-out with-bottom-action-bar'
            : 'picking-out'
      }
      data-checking={holdsView}
    >
      <ScanZone
        field={scanField}
        label={required(t.scan.label)}
        prompt={t.scan.placeholder}
        checking={
          !holdsView
            ? null
            : waitingScans.length > 0
              ? t.bag.waiting(waitingScans.length)
              : t.scan.checking
        }
      />
      {shown.result}

      {shown.card}

      {isClosed ? <AlertBanner variant="error" title={t.orders.closed} /> : null}

      {queuedIssues === 0 || busy ? null : <AlertBanner variant="warning" title={t.issueQueued} />}
      {pendingUnpick && !busy ? (
        <AlertBanner variant="warning" title={t.bags.lockedUnpick} />
      ) : null}
      <ReturnedNotice rejected={rejected} pickingOrderId={orderId} lines={lines} />
      {isClosed || targets.length === 0 || unpickedLines > 0 ? null : (
        <AlertBanner variant="info" title={openBags.length > 0 ? t.allPicked : t.allIssued} />
      )}
      {!isClosed &&
      itemLevel &&
      unpickedLines > 0 &&
      pickableRest.length === 0 &&
      hasIssuedAllPicked(lines, alreadyIssued, queued) ? (
        <AlertBanner variant="warning" title={t.allPickedNoStock} />
      ) : null}

      <section className="picking-out__section" aria-label={t.lines.legend}>
        <h2 className="picking-out__title picking-out__title--hidden">{t.lines.legend}</h2>
        {detail.isError ? (
          <FailureBanner variant="error" title={failureText(detail.error, t.lines.loadFailed)} />
        ) : null}
        {detail.data !== undefined && targets.length === 0 ? (
          <AlertBanner variant="warning" title={itemLevel ? t.lines.noItems : t.lines.none} />
        ) : null}

        {targets.length === 0 && !detail.isPending ? null : (
          <ItemTable
            key={detail.isPending ? 'loading' : 'loaded'}
            loading={detail.isPending}
            boxRef={lineListRef}
            rows={itemRows}
            zones={zonesShown ? zones : []}
            myZones={myZones}
            zoneSelections={zoneSelections}
            onZones={(next) => {
              setMyZones(next);
              setLastPlace(null);
              scanField.focus({ preventScroll: true });
            }}
            order={detail.isPending ? null : order}
            onInfoClosed={() => {
              scanField.focus({ preventScroll: true });
            }}
            currentLineId={shown.currentLineId}
            focusKey={shown.focusKey}
            initialTerm={fixItemCodes.length === 0 ? null : fixItemCodes.join(', ')}
            busy={busy}
            cancelLocked={unpickLocked}
            canCancel={(row) => bagsOf(row).length > 0}
            progressOf={shown.progressOf}
            labelOf={lineItemLabel}
            placeOf={placeNameOf}
            onChoose={chooseLine}
            onCancel={openUnpick}
            onScan={(code) => {
              receiveScan(code);
              scanField.focus({ preventScroll: true });
            }}
          />
        )}

        {heldLines.length === 0 && queuedLines.length === 0 ? null : (
          <ul className="pick-notes">
            {heldLines.map((each) => (
              <li key={`held-${String(each.pickingLineId)}`}>
                <span className="pick-notes__no">{each.itemCode ?? ''}</span>
                <span className="pick-notes__state">{t.lines.held}</span>
                {each.holdReasonCode === null || each.holdReasonCode === undefined ? null : (
                  <span>{heldReasonTextOf(each.holdReasonCode)}</span>
                )}
              </li>
            ))}
            {(busy ? [] : queuedLines).map((each) => (
              <li key={`queued-${String(each.pickingLineId)}`}>
                <span className="pick-notes__no">{each.itemCode ?? ''}</span>
                <span>{t.lines.queued(formatPackQty(queuedQtyOf(each, queued)))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {shown.action}

      {!unitOpen || pickUnit.data === undefined || line === null ? null : (
        <UnitDialog
          key={pickUnit.data.version}
          unit={pickUnit.data.unit}
          item={{ code: line.itemCode ?? '', name: line.itemName ?? '' }}
          requested={remainingQtyOf(line, queued)}
          uoms={uoms.data ?? new Map()}
          busy={unitSaving}
          error={unitError}
          onCancel={closeUnit}
          onSubmit={(body) => void registerUnit(body)}
        />
      )}
      <PlaceDialog
        open={choosingPlace}
        itemCode={line?.itemCode ?? ''}
        lotNo={foundLot?.lotNo ?? ''}
        uom={baseUom}
        places={placesLeft}
        nameOf={(place) => locationNames.get(place.locationId) ?? place.locationCode}
        onChoose={(locationId) => {
          setChosenPlace({ seq: scanSeq, locationId });
          scanField.focus({ preventScroll: true });
        }}
        onCancel={leaveScannedLot}
      />
      {foundShortage === null || foundLot === null || line === null ? null : (
        <FoundShortageDialog
          key={`${String(scanSeq)}@${String(foundShortage.locationId)}`}
          lotId={foundLot.lotId}
          locationId={foundShortage.locationId}
          itemCode={line.itemCode ?? ''}
          itemName={line.itemName ?? ''}
          place={locationNames.get(foundShortage.locationId) ?? foundShortage.locationCode}
          qtyText={
            cardRow === null
              ? t.pack.qty(formatPackQty(foundShortage.shortageQty), baseUom)
              : lotQtyTextOf(cardRow, foundShortage.shortageQty)
          }
          workerNo={worker?.workerNo ?? null}
          onClose={leaveScannedLot}
          onReleased={() => {
            pickFoundLot(foundShortage.locationId);
          }}
        />
      )}
      {shortage === null || worker === null ? null : (
        <RecordShortageDialog
          target={shortage.target}
          pickingOrderId={orderId}
          workerNo={worker.workerNo}
          qtyTextOf={(each) => lotQtyTextOf(shortage.row, each)}
          onCancel={closeShortage}
          onRefresh={refreshStock}
          onRecorded={(each) => {
            continueAfterShortage(shortage, lotQtyTextOf(shortage.row, each));
          }}
        />
      )}
      {closing?.open == null ? null : (
        <ConfirmDialog
          open
          title={t.cart.closeTitle}
          cancelLabel={t.cart.closeLater}
          proceedLabel={t.cart.close}
          proceedDisabled={closeCart.isPending || detail.isFetching}
          onCancel={leaveCartOpen}
          onProceed={() => void submitClose()}
          onKeyDown={ignoreScannerEnter}
        >
          <p className="picking-out__note">
            {t.cart.closeBody(
              closing.open.cartNo,
              formatPackQty(closing.open.cartLoadQty),
              formatPackQty(closing.open.qty),
              uomTextOf(closing.target),
            )}
          </p>
          {closeError === null ? null : <AlertBanner variant="error" title={closeError} />}
        </ConfirmDialog>
      )}
      <UnpickDialog
        open={unpickTargets.length > 0}
        bags={unpickTargets}
        chosen={unpickKeys}
        qtyOf={(bag) => {
          const row = itemRows.find((each) => each.target.itemId === bag.line.itemId);

          return row === undefined
            ? t.pack.qty(formatPackQty(bag.qty), uomLabelOf(uoms.data, bag.line.uomId))
            : lotQtyTextOf(row, bag.qty);
        }}
        onChoose={setUnpickKeys}
        onCancel={closeUnpick}
        onProceed={(bags) => {
          void unpickBags(bags, {
            done: t.unpick.done(bags[0]?.line.itemCode ?? '', bagPlacesOf(bags)),
            queued: t.unpick.queued,
            rejected: t.unpick.rejected,
          });
        }}
      />

      {!padOpen ? null : (
        <DockedNumberPad
          key={scanSeq}
          replaceOnFirstKey
          head={t.qty.label}
          fieldId={QTY_FIELD_ID}
          value={qty}
          onChange={setQty}
          onClose={() => {
            setKeypadOpen(false);
            scanField.focus({ preventScroll: true });
          }}
          max={stepLimit}
          allowDecimal={!byPackage}
        />
      )}
    </div>
  );
};
