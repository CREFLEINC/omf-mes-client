import { issueErrorsOf, reasonsOf } from './issue-errors';
import { AlertBanner, Icon, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Button } from '../../patterns/button';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { ListLoading } from '../../patterns/list-loading';
import { FitName } from '../../patterns/fit-name';
import { fillAboveBarRef } from '../../patterns/fill-height';
import { useBackStep } from '../../patterns/back-step';
import { LOT_HOLD_REASON, useCodeValues } from '../../patterns/code-values';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { locationShownName } from '../../patterns/location-label';
import { useLocation, useLocationNames } from '../../patterns/locations';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { useLotUnits } from '../../patterns/lot-unit';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import {
  BASE_UNIT,
  checkEntry,
  enteredText,
  formatPackQty,
  packageUnitOf,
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
import { referenceLabel } from '../../patterns/reference';
import { ScanZone } from '../../patterns/scan-zone';
import { toApiError } from '../../patterns/request';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import {
  waitingNotice,
  WorkResult,
  useWorkResult,
  workedItemsText,
} from '../../patterns/work-result';
import { QtyField, ScannedItem, WorkCard, type WorkStatus } from '../../patterns/work-card';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import {
  appendIssued,
  issuedQtyByLine,
  readIssued,
  type IssuedRecord,
  goodsIssueNoOf,
  splitLinesOf,
} from './issued-record';
import { BagCheck } from './bag-check';
import { cartLoadsOf, cartSizeOf, overloadedCartsOf, type CartLoad } from './cart';
import { CartOverDialog } from './cart-over-dialog';
import { itemKeyOf, itemRowsOf, itemUnitOf, placeIdsOf, type ItemRow } from './item-rows';
import { ItemTable, MAX_PLACE_LINES } from './item-table';
import {
  isItemLevel,
  itemPackagesOf,
  placeNamesOf,
  itemTargetsOf,
  pickableRestOf,
  pickedLineIdOf,
  placesLeftOf,
  queuedItemPicksOf,
  queuedTotalsOf,
  toItemPickDraft,
} from './item-level';
import { OtherActions } from './other-actions';
import { PlaceDialog } from './place-dialog';
import { RestDialog } from './rest-dialog';
import { UnpickDialog } from './unpick-dialog';
import {
  bagGroupsOf,
  isBagMode,
  isUnpickOf,
  keepOpen,
  needsBagCheck,
  openBagsOf,
  pendingIssueKeysOf,
  scanBagOf,
  toBagIssueDraft,
  toUnpickDrafts,
  wholeLotKeysOf,
  type Bag,
} from './bags';
import { IssueCancelPanel } from './issue-cancel-panel';
import { useScannedBags } from './scanned-bags';
import { ScanPostEntry, ScanPostPanel } from './scan-post-panel';
import { useLinePackages } from './line-packages';
import { destinationOf } from './order-groups';
import { PickingOrderList } from './order-list';
import {
  ISSUE_TYPE,
  bundleLabelCountOf,
  canConfirmIssue,
  defaultIssueTypeOf,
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
  issuedLinesOf,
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
  toIssueDraft,
  toPickDraft,
  type GoodsIssueLineUpsert,
  type PickTarget,
  type PickingLine,
} from './picking';
import {
  pickingKeys,
  useLotPlaces,
  usePickingOrders,
  usePickingOrder,
  useLotStock,
} from './queries';
import { usePickUnit, useRegisterPickUnit, type PickUnitRegister } from './pick-unit';
import { StockNote } from './stock-note';
import { UnitDialog } from './unit-dialog';
import './screen.css';
import '../../patterns/screen-notice.css';

const t = messages.materialPicking;
const wr = messages.workResult;
const required = messages.common.required;

type Outcome = 'queued' | 'sent' | 'rejected';

const batchIdOf = (pickingOrderId: number): string => `picking-order-${String(pickingOrderId)}`;

interface SessionPick {
  entered: string[];
  left: string | null;
  byPackage: boolean;
}

const PACKAGE_UNIT: EntryUnit = 'package';

/** `skipped` = 막힘 조건에 걸려 아무것도 하지 않음(#2594 — 다음 봉지 스캔이 앞 봉지에 머무는 근거). */
type PickResult = 'sent' | 'queued' | 'failed' | 'skipped';

const QTY_FIELD_ID = 'picking-qty';

export const MaterialPickingScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf, rejected } = useOutbox();
  const { worker } = useWorkerSession();
  const queryClient = useQueryClient();

  const [orderId, setOrderId] = useState<number | null>(null);
  const [cancellingIssue, setCancellingIssue] = useState(false);
  const [scanPosting, setScanPosting] = useState(false);
  const [lineId, setLineId] = useState<number | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [qty, setQty] = useState('');
  const [entryUnit, setEntryUnit] = useState<EntryUnit>(PACKAGE_UNIT);
  const [sessionPicks, setSessionPicks] = useState<ReadonlyMap<number, SessionPick>>(new Map());
  const [issuedSummary, setIssuedSummary] = useState<
    { pickingLineId: number; label: string; qty: string; left: string | null }[]
  >([]);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const workResult = useWorkResult();
  const [issueNo, setIssueNo] = useState<string | null>(null);
  const [splitLines, setSplitLines] = useState<
    { lotNo: string; splitFromLotNo: string; itemId: number; itemCode: string; qty: string }[]
  >([]);
  const [rejectedItem, setRejectedItem] = useState<string | null>(null);
  const [pickReasons, setPickReasons] = useState<string[]>([]);
  const [issueTypeCode, setIssueTypeCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bundling, setBundling] = useState(false);
  const [bundleLabels, setBundleLabels] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const [review, setReview] = useState<{ title: string; lines: string[] } | null>(null);
  const [issueErrors, setIssueErrors] = useState<string[]>([]);
  const [pickSaveFailed, setPickSaveFailed] = useState(false);
  const [sessionBags, setSessionBags] = useState<readonly SessionBag[]>([]);
  const [bagNotice, setBagNotice] = useState<string | null>(null);
  const [waitingScans, setWaitingScans] = useState<string[]>([]);
  const inFlight = useRef(false);
  const [issuedRecords, setIssuedRecords] = useState<IssuedRecord[]>([]);
  const [checking, setChecking] = useState(false);
  const [scanSeq, setScanSeq] = useState(0);
  const [unpickItemKey, setUnpickItemKey] = useState<string | null>(null);
  const [unpickKeys, setUnpickKeys] = useState<ReadonlySet<string>>(new Set());
  const [scannedBags, setScannedBags] = useScannedBags(orderId, worker?.workerNo ?? null);
  const [fixing, setFixing] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [chosenBags, setChosenBags] = useState<ReadonlySet<string>>(new Set());
  const [checkNotice, setCheckNotice] = useState<{
    variant: 'success' | 'warning' | 'error';
    title: string;
  } | null>(null);
  const [partialOpen, setPartialOpen] = useState(false);
  const [partialBundled, setPartialBundled] = useState(false);
  const [fixConfirmOpen, setFixConfirmOpen] = useState(false);
  const [chosenPlace, setChosenPlace] = useState<{ seq: number; locationId: number } | null>(null);
  const [restBundled, setRestBundled] = useState<boolean | null>(null);
  const [cartOverOpen, setCartOverOpen] = useState(false);
  const [unitOpen, setUnitOpen] = useState(false);
  const [unitFixSeq, setUnitFixSeq] = useState<number | null>(null);
  const [unitError, setUnitError] = useState<string | null>(null);
  const [unitSaving, setUnitSaving] = useState(false);
  const [cartsIssued, setCartsIssued] = useState<{ itemCode: string; qty: string }[]>([]);
  const [bagsIssued, setBagsIssued] = useState<{ sent: number; left: number } | null>(null);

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

  const issueState = useRef({ pendingOf, issuedRecords, rejected });
  issueState.current = { pendingOf, issuedRecords, rejected };
  const clearOrderWork = () => {
    setReview(null);
    setChecking(false);
    setFixing(false);
    setChosenBags(new Set());
    setCheckNotice(null);
    setSessionBags([]);
    setBagNotice(null);
    setWaitingScans([]);
    setUnpickItemKey(null);
    setChosenPlace(null);
    setRestBundled(null);
    setCartOverOpen(false);
    setUnitOpen(false);
  };
  useEffect(clearOrderWork, [orderId]);

  const qtySection = useRef<HTMLElement | null>(null);

  const orders = usePickingOrders();
  const detail = usePickingOrder(orderId);
  const issueTypes = useCodeValues(ISSUE_TYPE);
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
  const lines = detail.data?.lines ?? [];
  const itemLevel = isItemLevel(order);
  const targets: PickTarget[] = itemLevel ? itemTargetsOf(detail.data?.items ?? []) : lines;
  const line = targets.find((each) => each.pickingLineId === lineId) ?? null;
  const lineLocation = useLocation(line?.locationId ?? null);
  const lineLocationName =
    line === null || lineLocation.data?.locationId !== line.locationId
      ? ''
      : locationShownName(lineLocation.data);
  const scannedLot = useScannedLot(scanned, { alwaysFresh: true, unique: true });
  const foundLot = scannedLot.data ?? null;
  const lifecycleNotice = lifecycleNoticeOf(foundLot);
  const itemPicks = queuedItemPicksOf(pendingOf(t.record.picked), orderId ?? -1);
  const queued = itemLevel
    ? queuedTotalsOf(targets, itemPicks)
    : queuedPicksOf(pendingOf(t.record.picked), orderId ?? -1);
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
  const itemRows = itemRowsOf(targets, queued);
  const returned = rejected.filter(
    (record) => isOfOrder(record.entry, orderId ?? -1) || isUnpickOf(record.entry, orderId ?? -1),
  );
  const pendingUnpick = pendingOf(t.record.unpicked).some((entry) =>
    isUnpickOf(entry, orderId ?? -1),
  );
  const queuedPickCount = pendingOf(t.record.picked).filter((entry) =>
    isOfOrder(entry, orderId ?? -1),
  ).length;
  const openBags = openBagsOf(lines, pendingIssueKeysOf(pendingOf(t.record.issued), orderId ?? -1));
  const bagMode = needsBagCheck(openBags);
  const splitOnServer = itemLevel || isBagMode(lines);
  const bagGroups = bagGroupsOf(openBags);
  const scannedOpen = openBags.filter((bag) => scannedBags.has(bag.key));
  const unscannedCount = openBags.length - scannedOpen.length;

  const picksUnsettled = splitOnServer && queuedPickCount > 0;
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
  const stillToPick = pickableRestOf(itemRows.filter((row) => row.state === 'open')).length > 0;
  const restToAsk = pickableRest.filter(({ row }) => cartSizeOf(row.target) === null);
  const carts = cartLoadsOf(itemRows, lines, alreadyIssued);
  const loadedCarts = carts.filter((each) => each.loaded > 0);
  const cartLoaded = loadedCarts.length > 0;
  const cart = line === null ? null : (carts.find((each) => each.key === itemKeyOf(line)) ?? null);
  const cartFull = cart !== null && cart.room <= 0;
  const overloadedCarts = overloadedCartsOf(carts, checking ? scannedOpen : null);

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
  const packageUnit = lotPackage?.qtyPerPackage === 1 ? null : lotPackage;
  const byPackage = packageUnit !== null && entryUnit === PACKAGE_UNIT;
  const uoms = useUomCodes(foundLot !== null || targets.length > 0);
  const linePackages = useLinePackages(lines);
  const pickUnit = usePickUnit(
    foundLot?.lotNo ?? null,
    lotMatched && packageUnit === null && line.cartLoadQty == null,
  );
  const registerPickUnit = useRegisterPickUnit();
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
  const pickPlace =
    placesLeft.length === 1
      ? (placesLeft[0] ?? null)
      : (placesLeft.find(
          (place) => chosenPlace?.seq === scanSeq && place.locationId === chosenPlace.locationId,
        ) ?? null);
  const placesReady = itemLevel && lotMatched && lotPlaces.isSuccess && !lotPlaces.isFetching;
  const choosingPlace = placesReady && placesLeft.length > 1 && pickPlace === null;
  const lotWithoutStock = placesReady && placesLeft.length === 0;
  const guideNames = placeNamesOf(detail.data?.items ?? []);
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
  const unitOf = useLotUnits([
    ...(line === null || foundLot === null ? [] : [{ lotNo: foundLot.lotNo, itemId: line.itemId }]),
    ...splitLines.map((each) => ({ lotNo: each.splitFromLotNo, itemId: each.itemId })),
  ]);

  // 이번에 저장한 봉지를 다시 찍었다 — 수량을 채우지 않고 알린다. 더 집으려면 손으로 넣는다(#2594).
  const sessionDuplicate = foundLot !== null && isBagAlreadyPicked(foundLot.lotNo, sessionBags);
  const sendQty = pickQtyText(qty, byPackage ? PACKAGE_UNIT : BASE_UNIT, packageUnit);

  const queuedCount =
    queuedPickCount +
    queuedIssues +
    pendingOf(t.record.unpicked).filter((entry) => isUnpickOf(entry, orderId ?? -1)).length;
  const lastQueued = useRef({ orderId, count: queuedCount });

  const defaultIssueType = defaultIssueTypeOf(issueTypes.data ?? []);

  useEffect(() => {
    if (issueTypeCode === null && defaultIssueType !== null) {
      setIssueTypeCode(defaultIssueType);
    }
  }, [defaultIssueType, issueTypeCode]);

  useEffect(() => {
    const previous = lastQueued.current;

    lastQueued.current = { orderId, count: queuedCount };

    if (previous.orderId === orderId && queuedCount < previous.count && orderId !== null) {
      void queryClient.invalidateQueries({ queryKey: pickingKeys.order(orderId) });
    }
  }, [orderId, queryClient, queuedCount]);

  const [filledSeq, setFilledSeq] = useState(-1);
  const [taking, setTaking] = useState(false);
  const waitingRef = useRef(waitingScans);
  waitingRef.current = waitingScans;
  const lineFromScan = useRef(false);
  const missedSeq = useRef(-1);
  useEffect(() => {
    discardArmed.current = false;
  }, [scanSeq, lineId]);

  const scanBag = (code: string) => {
    const found = scanBagOf(code, lines, openBags, scannedBags);

    switch (found.kind) {
      case 'ok':
        setScannedBags((prev) => new Set([...prev, found.bag.key]));
        setChosenBags((prev) => new Set([...prev].filter((key) => key !== found.bag.key)));
        setCheckNotice({
          variant: 'success',
          title: t.bags.scanned,
        });
        signal('confirm');
        return;
      case 'again':
        setCheckNotice({ variant: 'warning', title: t.bags.again });
        signal('warn');
        return;
      case 'issued':
        setCheckNotice({ variant: 'error', title: t.bags.issued });
        playErrorTone();
        return;
      case 'box':
        setCheckNotice({ variant: 'error', title: t.bags.box });
        playErrorTone();
        return;
      case 'other':
        setCheckNotice({ variant: 'error', title: t.bags.other });
        playErrorTone();
    }
  };

  const scanField = useScanField({
    onScan: (value) => {
      const code = value.trim();
      workResult.clear();
      if (
        unpickItemKey !== null ||
        choosingPlace ||
        restBundled !== null ||
        cartOverOpen ||
        unitOpen
      ) {
        playErrorTone();
        return;
      }
      if (checking) {
        if (!busy && !inFlight.current) scanBag(code);
        return;
      }
      setWaitingScans((prev) => (prev.includes(code) ? prev : [...prev, code]));
    },
  });

  /**
   * 봉지 연속 스캔(#2594) — 칸에 앞 봉지 값이 있으면 먼저 저장하고, 저장이 안 되면 새 봉지로 넘어가지 않는다.
   * 지금 칸의 봉지를 다시 찍으면(스캐너 이중 읽기 포함) 저장하지 않고 알리기만 한다.
   */
  const takeScan = async (code: string) => {
    setBagNotice(null);
    setCheckNotice(null);
    if (
      !pendingBag &&
      bagMode &&
      !checkLocked &&
      openBags.some((bag) => bag.lot.splitFromLot !== null && bag.lot.lotNo === code)
    ) {
      startCheck();
      scanBag(code);
      return;
    }
    if (pendingBag && foundLot.lotNo === code) {
      setBagNotice(t.bag.duplicate(code));
      playErrorTone();
      return;
    }
    if (pendingBag) {
      const saved = await pick();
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
      setPickSaveFailed(false);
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

  const lotAccepted = lotMatched && !scannedLot.isFetching && (!itemLevel || placesLeft.length > 0);
  const signaledSeq = useRef(0);

  useEffect(() => {
    if (lotAccepted && signaledSeq.current !== scanSeq) {
      signaledSeq.current = scanSeq;
      if (cartFull) playErrorTone();
      else signal('confirm');
    }
  }, [cartFull, lotAccepted, scanSeq]);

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
    if (foundLot !== null && isBagAlreadyPicked(foundLot.lotNo, sessionBags)) return;
    const left = remainingQtyOf(line, queued);
    const fill = autoFillOf(
      stockNow,
      cart === null ? left : Math.min(left, cart.room),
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
  const scanUnsettled =
    taking || scannedLot.isFetching || scanTargetId !== null || awaitingFill || choosingPlace;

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
    if (checking) {
      scanBag(next);
      return;
    }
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

  useEffect(() => {
    const box = lineList.current;

    if (box === null || lineId === null) {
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
  }, [lineId, targets.length]);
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

  useBackStep(cancellingIssue, () => {
    setCancellingIssue(false);
  });
  useBackStep(scanPosting, () => {
    setScanPosting(false);
  });
  useBackStep(orderId !== null && lineId !== null, () => {
    if (holdUnsavedBag()) return;
    setLineId(null);
    setScanned(null);
    setQty('');
    setEntryUnit(PACKAGE_UNIT);
  });
  useBackStep(orderId !== null && lineId === null && !checking, () => {
    workResult.clear();
    setOrderId(null);
  });
  useBackStep(checking, () => {
    setChecking(false);
    setFixing(false);
    setChosenBags(new Set());
    setCheckNotice(null);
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

  const chooseLine = (next: PickTarget) => {
    if (next.pickingLineId === lineId) {
      if (pendingBag || scanUnsettled) return;
    } else if (holdUnsavedBag()) return;
    setPickSaveFailed(false);
    setRejectedItem(null);
    workResult.clear();
    lineFromScan.current = false;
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

  const closeUnpick = () => {
    setUnpickItemKey(null);
    scanField.focus({ preventScroll: true });
  };

  const resetWork = () => {
    setLineId(null);
    setScanned(null);
    setQty('');
    setOutcome(null);
    setIssueNo(null);
    setSplitLines([]);
    setRejectedItem(null);
    setIssueTypeCode(null);
    setEntryUnit(PACKAGE_UNIT);
    setSessionPicks(new Map());
    setIssuedSummary([]);
    setChecking(false);
    setScannedBags(() => new Set());
    setFixing(false);
    setChosenBags(new Set());
    setBagNotice(null);
    setCheckNotice(null);
    setBagsIssued(null);
    setCartsIssued([]);
    scanField.focus();
  };

  const restart = () => {
    setOrderId(null);
    resetWork();
  };

  const continueOrder = () => {
    clearOrderWork();
    resetWork();
  };

  const startCheck = () => {
    setLineId(null);
    setScanned(null);
    setQty('');
    setRejectedItem(null);
    workResult.clear();
    setReview(null);
    setBagNotice(null);
    setCheckNotice(null);
    setScannedBags(
      (prev) => new Set([...keepOpen(prev, openBags).kept, ...wholeLotKeysOf(openBags)]),
    );
    setChecking(true);
    scanField.focus({ preventScroll: true });
  };

  const splitSummaryOf = (response: unknown) =>
    splitLinesOf(response).map((each) => ({
      lotNo: each.lotNo,
      splitFromLotNo: each.splitFromLotNo,
      itemId: each.itemId ?? 0,
      itemCode: lines.find((one) => one.pickingLineId === each.pickingLineId)?.itemCode ?? '',
      qty: t.pack.qty(formatPackQty(each.issueQty), uomLabelOf(uoms.data, each.uomId)),
    }));

  const cartQtyText = (target: PickTarget, qty: number): string =>
    t.pack.qty(formatPackQty(qty), uomTextOf(target));

  const cartLoadText = ({ target, loaded, capacity }: CartLoad): string =>
    t.cart.load(formatPackQty(loaded), formatPackQty(capacity), uomTextOf(target));

  const finishIssue = (
    settled: 'sent' | 'queued',
    issued: ReturnType<typeof issuedLinesOf>,
    source: readonly PickingLine[],
    facts: {
      issueNo: string | null;
      lotsToHandle: boolean;
      entered: string | null;
      bagsLeft: number;
    },
  ) => {
    if (facts.lotsToHandle) {
      setCartsIssued(
        carts.flatMap(({ target }) => {
          const sent = issued.filter((each) => matchesScannedItem(target, each));

          return sent.length === 0
            ? []
            : [
                {
                  itemCode: target.itemCode ?? '',
                  qty: cartQtyText(
                    target,
                    sent.reduce((sum, each) => sum + each.issueQty, 0),
                  ),
                },
              ];
        }),
      );
      setOutcome(settled);
      return;
    }

    const what = workedItemsText(
      issued.map((each) => ({
        itemId: each.itemId,
        itemCode: source.find((line) => line.pickingLineId === each.pickingLineId)?.itemCode ?? '',
        qty: each.issueQty,
        uom: uomLabelOf(uoms.data, each.uomId),
      })),
    );

    if (settled === 'sent' && (stillToPick || facts.bagsLeft > 0)) continueOrder();
    else restart();
    workResult.show(
      settled === 'queued'
        ? waitingNotice(what, [t.queued.description, facts.entered].filter(Boolean).join(' '))
        : {
            tone: 'done',
            title: wr.issued(what),
            body:
              [facts.issueNo === null ? null : t.sent.issueNo(facts.issueNo), facts.entered]
                .filter(Boolean)
                .join(', ') || null,
          },
    );
  };

  const issueBags = async (bundled: boolean) => {
    const order = detail.data?.order;

    if (
      order === undefined ||
      worker === null ||
      issueTypeCode === null ||
      busy ||
      inFlight.current ||
      pendingUnpick ||
      queuedIssues > 0 ||
      detail.isFetching ||
      detail.isError ||
      scannedOpen.length === 0
    ) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setBundling(bundled);
    setSaveFailed(false);
    setPartialOpen(false);

    try {
      setReview(null);
      setIssueErrors([]);
      const refreshed = await detail.refetch();
      if (refreshed.isError || refreshed.data === undefined) {
        setReview({ title: t.reviewFailed, lines: [] });
        return;
      }
      const latest = refreshed.data;
      if (!isOpenOrder(latest.order)) {
        setReview({ title: t.orders.closed, lines: [] });
        return;
      }
      const latestOpen = openBagsOf(
        latest.lines,
        pendingIssueKeysOf(issueState.current.pendingOf(t.record.issued), order.pickingOrderId),
      );
      const { kept, gone } = keepOpen(scannedBags, latestOpen);
      if (gone.length > 0 || kept.size === 0) {
        setScannedBags(() => kept);
        setReview({
          title: t.bags.changed,
          lines: gone.map((key) => openBags.find((bag) => bag.key === key)?.lot.lotNo ?? key),
        });
        return;
      }
      const sending = latestOpen.filter((bag) => kept.has(bag.key));
      const draft = toBagIssueDraft(
        latest.order,
        sending,
        issueTypeCode,
        batchIdOf(order.pickingOrderId),
        new Date(),
        worker.workerNo,
        bundled,
      );

      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        return;
      }

      await appendIssued({
        idempotencyKey: draft.idempotencyKey,
        pickingOrderId: order.pickingOrderId,
        lines: issuedLinesOf(draft),
      })
        .then(setIssuedRecords)
        .catch(() => undefined);

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        const failure =
          result?.rejected.find((each) => mine(each.entry)) ??
          issueState.current.rejected.find((each) => mine(each.entry));
        if (failure !== undefined)
          setIssueErrors(issueErrorsOf(failure.error, issuedLinesOf(draft), latest.lines));
        setOutcome('rejected');
        return;
      }

      const settled = result === null || result.remaining.some(mine) ? 'queued' : 'sent';

      const response = result?.responses.get(draft.idempotencyKey);

      const goodsIssueNo = goodsIssueNoOf(response);
      const scannedLotNos = new Set(sending.map((bag) => bag.lot.lotNo));
      const splits = splitSummaryOf(response).filter((each) => !scannedLotNos.has(each.lotNo));
      const bagsLeft = latestOpen.length - sending.length;

      setIssueNo(goodsIssueNo);
      setSplitLines(splits);
      setBundleLabels(bundled ? bundleLabelCountOf(issuedLinesOf(draft)) : 0);
      setIssuedSummary([]);
      setBagsIssued({ sent: sending.length, left: bagsLeft });

      if (settled === 'sent') {
        await queryClient.invalidateQueries({ queryKey: pickingKeys.orders() });
        await queryClient.invalidateQueries({
          queryKey: pickingKeys.order(order.pickingOrderId),
        });
        await queryClient.resetQueries({ queryKey: pickingKeys.stocks() });
      }

      finishIssue(settled, issuedLinesOf(draft), latest.lines, {
        issueNo: goodsIssueNo,
        lotsToHandle: bundled || splits.length > 0,
        bagsLeft,
        entered: `${t.bags.sent(sending.length)}${bagsLeft > 0 ? ` ${t.bags.leftAfter(bagsLeft)}` : ''}`,
      });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const unpickBags = async (
    chosen: readonly Bag[],
    text: { done: string; queued: string; rejected: string },
  ) => {
    const order = detail.data?.order;

    setFixConfirmOpen(false);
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
      const drafts = toUnpickDrafts(
        order,
        chosen,
        batchIdOf(order.pickingOrderId),
        new Date(),
        worker.workerNo,
      );

      try {
        for (const draft of drafts) await enqueue(draft);
      } catch {
        setCheckNotice({ variant: 'error', title: t.saveFailed });
        playErrorTone();
        return;
      }

      const result = await flush().catch(() => null);
      const keys = new Set(drafts.map((draft) => draft.idempotencyKey));
      const mine = (each: { idempotencyKey: string }) => keys.has(each.idempotencyKey);

      await queryClient.invalidateQueries({ queryKey: pickingKeys.order(order.pickingOrderId) });
      setFixing(false);
      setChosenBags(new Set());

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        drafts.some((draft) => isRejected(draft.idempotencyKey))
      ) {
        const reasons = [...(result?.rejected ?? []), ...issueState.current.rejected].flatMap(
          (each) => (mine(each.entry) ? reasonsOf(each.error) : []),
        );
        setCheckNotice({
          variant: 'error',
          title: reasons.length === 0 ? text.rejected : [...new Set(reasons)].join(' '),
        });
        playErrorTone();
        return;
      }

      const goneLots = new Set(
        chosen.flatMap((bag) => [bag.lot.lotNo, bag.lot.splitFromLot?.lotNo ?? bag.lot.lotNo]),
      );
      const goneLines = new Set(chosen.map((bag) => bag.line.pickingLineId));
      setScannedBags(
        (prev) => new Set([...prev].filter((key) => !chosen.some((bag) => bag.key === key))),
      );
      setSessionBags((prev) => prev.filter((bag) => !goneLots.has(bag.lotNo)));
      setSessionPicks((prev) => new Map([...prev].filter(([id]) => !goneLines.has(id))));

      if (result === null || result.remaining.some(mine)) {
        setCheckNotice({ variant: 'warning', title: text.queued });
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
      detail.isError ||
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
    setPickSaveFailed(false);

    try {
      const refreshed = await detail.refetch();
      const latestLine = refreshed.data?.lines.find(
        (each) => each.pickingLineId === line.pickingLineId,
      );
      const latestTarget = itemTargetsOf(refreshed.data?.items ?? []).find(
        (each) => each.pickingLineId === line.pickingLineId,
      );
      const lineChanged =
        latestLine === undefined ||
        latestLine.pickedQty !== line.pickedQty ||
        latestLine.lotId !== line.lotId ||
        latestLine.plannedQty !== line.plannedQty;
      if (refreshed.isError || (itemLevel ? latestTarget === undefined : lineChanged)) {
        setPickSaveFailed(true);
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
        return 'failed';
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

      try {
        await enqueue(draft);
      } catch {
        setPickSaveFailed(true);
        playErrorTone();
        return 'failed';
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      await queryClient.invalidateQueries({ queryKey: pickingKeys.order(orderId) });

      const baseText = t.pack.qty(formatPackQty(Number(sendQty)), baseUom);

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        const failure =
          result?.rejected.find((each) => mine(each.entry)) ??
          issueState.current.rejected.find((each) => mine(each.entry));
        setPickReasons(failure === undefined ? [] : reasonsOf(failure.error));
        setRejectedItem(line.itemCode ?? '');
        playErrorTone();
        return 'failed';
      }

      const queuedPick = result === null || result.remaining.some(mine);
      const saved: PickResult = queuedPick ? 'queued' : 'sent';
      const bagLotNo = foundLot.lotNo;
      setSessionBags((prev) => [
        ...prev.filter((bag) => bag.lotNo !== bagLotNo),
        { lotNo: bagLotNo, itemId: line.itemId, qtyText: baseText },
      ]);

      const pickedQty =
        byPackage && packageUnit !== null
          ? `${formatPackQty(Number(qty.trim()))}\u00a0${packageUnit.unitName}`
          : baseText;
      workResult.show({
        tone: queuedPick ? 'waiting' : 'done',
        title: `${line.itemCode ?? ''} ${pickedQty}\n${queuedPick ? t.pickDone.queued : t.pickDone.sent}`,
      });

      const entered = enteredText(
        Number(qty.trim()),
        byPackage ? PACKAGE_UNIT : BASE_UNIT,
        baseUom,
        packageUnit,
      );
      const left =
        stockNow === null || entry === null
          ? null
          : packageUnit === null
            ? qtyText(stockNow - entry.baseQty, baseUom, null)
            : t.pack.packagesWithQty(
                packageText(stockNow - entry.baseQty, packageUnit, baseUom),
                formatPackQty(stockNow - entry.baseQty),
                baseUom,
              );
      // A queued split has no authoritative line ID yet. Do not attach local totals to its source.
      if (queuedPick && alternative) {
        setScanned(null);
        setLineId(null);
        setQty('');
        return saved;
      }
      const response = result?.responses.get(draft.idempotencyKey) as
        { pickingLineId?: number } | undefined;
      const pickedLineId =
        pickPlace !== null
          ? pickedLineIdOf(response, foundLot.lotId, pickPlace.locationId)
          : (response?.pickingLineId ?? (alternative ? null : line.pickingLineId));
      if (pickedLineId === null) {
        setLineId(null);
        setScanned(null);
        setQty('');
        return saved;
      }

      setSessionPicks((prev) => {
        const next = new Map(prev);
        const was = next.get(pickedLineId);

        next.set(pickedLineId, {
          entered: [...(was?.entered ?? []), entered],
          left,
          byPackage: (was?.byPackage ?? false) || byPackage,
        });

        return next;
      });
      setLineId(null);
      setScanned(null);
      setQty('');
      setEntryUnit(PACKAGE_UNIT);
      scanField.focus({ preventScroll: true });
      return saved;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const confirm = async (bundled: boolean) => {
    const order = detail.data?.order;

    if (
      order === undefined ||
      worker === null ||
      issueTypeCode === null ||
      busy ||
      inFlight.current ||
      pendingAlternative ||
      detail.isFetching ||
      detail.isError
    ) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setBundling(bundled);
    setSaveFailed(false);

    try {
      const displayed = toIssueDraft(
        order,
        lines,
        queued,
        issueTypeCode,
        batchIdOf(order.pickingOrderId),
        new Date(),
        worker.workerNo,
        alreadyIssued,
      );
      setReview(null);
      setIssueErrors([]);
      const refreshed = await detail.refetch();
      if (refreshed.isError || refreshed.data === undefined) {
        setReview({ title: t.reviewFailed, lines: [] });
        return;
      }
      const latest = refreshed.data;
      if (needsBagCheck(openBagsOf(latest.lines))) {
        setReview({ title: t.bags.changed, lines: [] });
        return;
      }
      const state = issueState.current;
      const pendingPicks = queuedPicksOf(state.pendingOf(t.record.picked), order.pickingOrderId);
      if (pendingAlternative) return;
      const issued = issuedTotalsOf(
        latest.lines,
        issuedQtyByLine(state.issuedRecords, order.pickingOrderId, (key) =>
          state.rejected.some((each) => each.entry.idempotencyKey === key),
        ),
        state.pendingOf(t.record.issued),
        order.pickingOrderId,
      );
      const draft = toIssueDraft(
        latest.order,
        latest.lines,
        pendingPicks,
        issueTypeCode,
        batchIdOf(order.pickingOrderId),
        new Date(),
        worker.workerNo,
        issued,
        bundled,
      );
      const before = issuedLinesOf(displayed);
      const after = issuedLinesOf(draft);
      const changed =
        JSON.stringify(before) !== JSON.stringify(after) ||
        latest.order.warehouseId !== order.warehouseId ||
        latest.lines.some(
          (each) => each.held && after.some((sent) => sent.pickingLineId === each.pickingLineId),
        );
      if (!isOpenOrder(latest.order) || after.length === 0 || changed) {
        const changes = [
          ...new Set([...before, ...after].map((each) => each.pickingLineId)),
        ].flatMap((id) => {
          const oldQty = before.find((each) => each.pickingLineId === id)?.issueQty ?? 0;
          const newQty = after.find((each) => each.pickingLineId === id)?.issueQty ?? 0;
          const line =
            latest.lines.find((each) => each.pickingLineId === id) ??
            lines.find((each) => each.pickingLineId === id);
          return oldQty === newQty || line === undefined
            ? []
            : [
                `${line.itemCode ?? line.itemId} · ${line.lotNo ?? line.lotId}: ${oldQty} → ${newQty}`,
              ];
        });
        const nothingNew =
          isOpenOrder(latest.order) &&
          after.length === 0 &&
          changes.length === 0 &&
          unpickedLineCount(latest.order.itemLevel ? itemTargetsOf(latest.items) : latest.lines) >
            0;
        if (nothingNew) return;
        setReview({
          title: !isOpenOrder(latest.order)
            ? t.orders.closed
            : after.length === 0
              ? t.allIssued
              : t.reviewChanged,
          lines: [...changes, t.reviewAgain],
        });
        return;
      }

      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        return;
      }

      await appendIssued({
        idempotencyKey: draft.idempotencyKey,
        pickingOrderId: order.pickingOrderId,
        lines: issuedLinesOf(draft),
      })
        .then(setIssuedRecords)
        .catch(() => undefined);

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        const failure =
          result?.rejected.find((each) => mine(each.entry)) ??
          issueState.current.rejected.find((each) => mine(each.entry));
        if (failure !== undefined)
          setIssueErrors(issueErrorsOf(failure.error, issuedLinesOf(draft), latest.lines));
        setOutcome('rejected');
        return;
      }

      const settled = result === null || result.remaining.some(mine) ? 'queued' : 'sent';

      const summary = issuedLinesOf(draft).flatMap((each) => {
        const picked =
          each.pickingLineId === null || each.pickingLineId === undefined
            ? undefined
            : sessionPicks.get(each.pickingLineId);

        return picked === undefined || !picked.byPackage
          ? []
          : [
              {
                pickingLineId: each.pickingLineId ?? 0,
                label: picked.entered.join(' + '),
                qty: t.pack.qty(formatPackQty(each.issueQty), uomLabelOf(uoms.data, each.uomId)),
                left: picked.left,
              },
            ];
      });

      setIssuedSummary(summary);

      setBundleLabels(bundled ? bundleLabelCountOf(issuedLinesOf(draft)) : 0);

      const response = result?.responses.get(draft.idempotencyKey);

      const goodsIssueNo = goodsIssueNoOf(response);
      const splits = splitSummaryOf(response);

      setIssueNo(goodsIssueNo);
      setSplitLines(splits);

      if (settled === 'sent') {
        await queryClient.invalidateQueries({ queryKey: pickingKeys.orders() });
        await queryClient.invalidateQueries({
          queryKey: pickingKeys.order(order.pickingOrderId),
        });
        await queryClient.resetQueries({ queryKey: pickingKeys.stocks() });
      }

      finishIssue(settled, issuedLinesOf(draft), latest.lines, {
        issueNo: goodsIssueNo,
        lotsToHandle:
          bundled ||
          splits.length > 0 ||
          settled === 'queued' ||
          summary.some((each) => each.left !== null),
        entered: summary.length === 1 ? (summary[0]?.label ?? null) : null,
        bagsLeft: 0,
      });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const issueLocked =
    busy ||
    scanUnsettled ||
    waitingScans.length > 0 ||
    !loaded ||
    pendingAlternative ||
    picksUnsettled ||
    pendingUnpick ||
    detail.isFetching ||
    detail.isError ||
    !canConfirmIssue(order, lines, worker !== null, queued, queuedIssues, alreadyIssued) ||
    issueTypeCode === null;

  const unpickLocked = checkLocked || scanUnsettled || waitingScans.length > 0 || worker === null;
  const unpickRow = itemRows.find((row) => row.key === unpickItemKey);
  const unpickTargets = unpickRow === undefined ? [] : bagsOf(unpickRow);

  const bagIssueLocked =
    checkLocked || scannedOpen.length === 0 || issueTypeCode === null || worker === null;

  const requestBagIssue = (bundled: boolean) => {
    if (unscannedCount > 0) {
      setPartialBundled(bundled);
      setPartialOpen(true);
    } else {
      void issueBags(bundled);
    }
  };

  const issueNow = (bundled: boolean) => {
    if (checking) requestBagIssue(bundled);
    else void confirm(bundled);
  };

  const askRestOrIssue = (bundled: boolean) => {
    if (restToAsk.length > 0) setRestBundled(bundled);
    else issueNow(bundled);
  };

  const requestIssue = (bundled: boolean) => {
    if (bundled && overloadedCarts.length > 0) setCartOverOpen(true);
    else askRestOrIssue(bundled);
  };

  const cartOverDialog = !cartOverOpen ? null : (
    <CartOverDialog
      items={overloadedCarts.map(({ cart: over, qty: picked }) => ({
        key: over.key,
        itemCode: over.target.itemCode ?? '',
        qty: cartQtyText(over.target, picked),
        cart: cartQtyText(over.target, over.size),
      }))}
      onBack={() => {
        setCartOverOpen(false);
        scanField.focus({ preventScroll: true });
      }}
      onIssue={() => {
        setCartOverOpen(false);
        askRestOrIssue(true);
      }}
    />
  );

  const itemPackOf = (row: ItemRow): PackageUnit | null =>
    itemUnitOf(
      itemLevel
        ? { ...row, lines: lines.filter((each) => each.itemId === row.target.itemId) }
        : row,
      linePackages,
    ) ??
    itemPackages.get(row.target.itemId) ??
    null;
  const countedTextOf = (row: ItemRow, qty: number): string => {
    const counted = progressOf(qty, row.planned, uomTextOf(row.target), itemPackOf(row));

    return t.pack.qty(counted.done, counted.unitName);
  };

  const restDialog = (
    <RestDialog
      open={restBundled !== null}
      items={(restBundled === null ? [] : restToAsk).map(({ row, qty: left }) => ({
        key: row.key,
        itemCode: row.target.itemCode ?? '',
        qty: countedTextOf(row, left),
      }))}
      onKeepPicking={() => {
        setRestBundled(null);
        setChecking(false);
        setCheckNotice(null);
        scanField.focus({ preventScroll: true });
      }}
      onIssue={() => {
        const bundled = restBundled === true;
        setRestBundled(null);
        issueNow(bundled);
      }}
    />
  );

  if (outcome !== null) {
    const sourceUnits = new Set(
      splitLines.map((each) => unitOf({ lotNo: each.splitFromLotNo, itemId: each.itemId })),
    );
    const [onlyUnit = null] = sourceUnits.size === 1 ? sourceUnits : [];
    const splitLegend = t.sent.splitLegend(messages.materialUnit.source[onlyUnit ?? 'lot']);
    const nextCarts =
      outcome === 'sent' && bundling && !detail.isError && order !== null && isOpenOrder(order)
        ? carts.filter((each) => each.pickable > 0)
        : [];

    const canContinue =
      outcome === 'sent' &&
      !detail.isError &&
      order !== null &&
      isOpenOrder(order) &&
      (nextCarts.length > 0 || stillToPick || openBags.length > 0);

    return (
      <div className="picking-out">
        {outcome === 'sent' ? (
          <AlertBanner variant="success" title={bundling ? t.sent.bundleTitle : t.sent.title}>
            {issueNo === null ? null : t.sent.issueNo(issueNo)}
            {bagsIssued === null ? null : (
              <span className="picking-out__bags-sent">
                {t.bags.sent(bagsIssued.sent)}
                {bagsIssued.left > 0 ? ` ${t.bags.leftAfter(bagsIssued.left)}` : ''}
              </span>
            )}
            {bundleLabels === 0 ? null : (
              <strong className="picking-out__split-queued">
                {t.sent.bundleLabels(bundleLabels)}
              </strong>
            )}
            {bundling || splitLines.length === 0 ? null : (
              <div className="picking-out__split" role="group" aria-label={splitLegend}>
                <strong>{t.sent.splitHead(splitLines.length)}</strong>
                <span className="picking-out__line-note">{splitLegend}</span>
                {splitLines.map((each) => (
                  <div key={each.lotNo} className="picking-out__split-line">
                    <p className="picking-out__issued-row">
                      <strong>{each.itemCode}</strong>
                      <strong>{each.qty}</strong>
                    </p>
                    <span data-full-lot={each.splitFromLotNo} className="picking-out__split-from">
                      {each.splitFromLotNo}
                    </span>
                    <span data-full-lot={each.lotNo} className="picking-out__split-to">
                      {each.lotNo}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </AlertBanner>
        ) : null}
        {outcome === 'queued' ? (
          <AlertBanner variant="warning" title={t.queued.title}>
            {t.queued.description}
            {bagsIssued !== null && bundleLabels === 0 ? null : (
              <span className="picking-out__split-queued">
                {bundleLabels === 0 ? t.queued.split : t.queued.bundleLabels(bundleLabels)}
              </span>
            )}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            {issueErrors.length === 0 ? null : (
              <ul>
                {issueErrors.map((text, index) => (
                  <li key={index}>{text}</li>
                ))}
              </ul>
            )}
            <p className="picking-out__notice-action">
              <Link to="/rejections" className="screen-notice__action">
                {t.rejected.action}
              </Link>
            </p>
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' || issuedSummary.length === 0 ? null : (
          <section className="picking-out__issued" aria-label={t.pack.issuedLabel}>
            <span className="picking-out__line-note">{t.pack.issuedLabel}</span>
            {issuedSummary.map((each) => (
              <div key={each.pickingLineId} className="picking-out__issued-line">
                <p className="picking-out__issued-row">
                  <span>{each.label}</span>
                  <strong>{each.qty}</strong>
                </p>
                {each.left === null ? null : (
                  <p className="picking-out__issued-row">
                    <span>{t.pack.lotLeft}</span>
                    <strong>{each.left}</strong>
                  </p>
                )}
              </div>
            ))}
          </section>
        )}
        {outcome === 'rejected' ||
        issuedSummary.length > 0 ||
        (cartsIssued.length === 0 && nextCarts.length === 0) ? null : (
          <section className="picking-out__issued" aria-label={t.pack.issuedLabel}>
            <span className="picking-out__line-note">{t.pack.issuedLabel}</span>
            {cartsIssued.map((each) => (
              <p key={each.itemCode} className="picking-out__issued-row">
                <span>{each.itemCode}</span>
                <strong>{each.qty}</strong>
              </p>
            ))}
            {nextCarts.map((each) => (
              <p key={each.key} className="picking-out__issued-row">
                <span>
                  {nextCarts.length === 1
                    ? t.cart.left
                    : `${each.target.itemCode ?? ''} ${t.cart.left}`}
                </span>
                <strong>
                  {t.cart.leftCount(each.remainingCarts, cartQtyText(each.target, each.remaining))}
                </strong>
              </p>
            ))}
          </section>
        )}
        {!canContinue ? (
          <Button variant="filled" size="2xl" className="picking-out__wide" onClick={restart}>
            {t.another}
          </Button>
        ) : (
          <div className="picking-out__done-actions">
            <Button
              variant="filled"
              size="2xl"
              className="picking-out__wide"
              onClick={continueOrder}
            >
              {nextCarts.length > 0 ? t.cart.next : t.continueOrder}
            </Button>
            <Button variant="outlined" size="xl" className="picking-out__wide" onClick={restart}>
              {t.another}
            </Button>
          </div>
        )}
      </div>
    );
  }

  if (cancellingIssue) {
    return (
      <div className="picking-out with-bottom-action-bar">
        <IssueCancelPanel
          onRepick={(pickingOrderId) => {
            setCancellingIssue(false);
            setOrderId(pickingOrderId);
          }}
        />
      </div>
    );
  }

  if (scanPosting) {
    return (
      <div className="picking-out with-bottom-action-bar">
        <ScanPostPanel />
      </div>
    );
  }

  if (orderId === null) {
    const isEmpty = orders.isSuccess && orders.data.every((each) => each.stockAvailable === false);

    return (
      <div className={isEmpty ? 'picking-out with-bottom-action-bar' : 'picking-out'}>
        <WorkResult result={workResult} />
        <PickingOrderList
          orders={orders}
          onChoose={(pickingOrderId) => {
            workResult.clear();
            setOrderId(pickingOrderId);
          }}
          onCancelIssue={() => {
            workResult.clear();
            setCancellingIssue(true);
          }}
          scanPostEntry={
            <ScanPostEntry
              onOpen={() => {
                workResult.clear();
                setScanPosting(true);
              }}
            />
          }
        />
        {isEmpty ? (
          <RefreshBar refreshing={orders.isFetching} onRefresh={() => void orders.refetch()} />
        ) : null}
      </div>
    );
  }

  const issueTypeSection = (
    <section className="picking-out__section">
      {issueTypes.isError ? <AlertBanner variant="error" title={t.issueTypeLoadFailed} /> : null}
      {issueTypes.isSuccess && issueTypes.data.length === 0 ? (
        <AlertBanner variant="warning" title={t.noIssueType} />
      ) : null}
      {issueTypes.data === undefined ||
      issueTypes.data.length === 0 ||
      defaultIssueType !== null ? null : (
        <div className="picking-out__field">
          <label htmlFor="picking-issue-type">{t.issueTypeLabel}</label>
          <Select
            id="picking-issue-type"
            placeholder={t.issueTypePlaceholder}
            size="xl"
            value={issueTypeCode}
            onChange={(value) => {
              setIssueTypeCode(String(value));
            }}
            options={issueTypes.data.map((each) => ({ value: each.code, label: each.name }))}
          />
        </div>
      )}
      {saveFailed ? <AlertBanner variant="error" title={t.saveFailed} /> : null}
      {queuedIssues === 0 || busy ? null : <AlertBanner variant="warning" title={t.issueQueued} />}
      {detail.data === undefined ||
      !hasIssuedAllPicked(lines, alreadyIssued, queued) ? null : unpickedLines === 0 ? (
        <AlertBanner variant="info" title={t.allIssued} />
      ) : itemLevel && pickableRest.length === 0 ? (
        <AlertBanner variant="warning" title={t.allPickedNoStock} />
      ) : null}
    </section>
  );

  if (checking) {
    const bagIssueLabel =
      scannedOpen.length === 0 ? t.bags.issueNone : t.bags.issue(scannedOpen.length);

    const otherActions = [
      {
        label: cartLoaded ? t.submit : t.submitBundle,
        note: cartLoaded ? t.bags.plainNote : t.bags.bundleNote(scannedOpen.length),
        disabled: bagIssueLocked,
        onPick: () => {
          requestIssue(!cartLoaded);
        },
      },
      {
        label: t.bags.fix,
        note: t.bags.fixNote,
        disabled: busy || openBags.length === 0 || pendingUnpick,
        onPick: () => {
          setCheckNotice(null);
          setFixing(true);
        },
      },
    ];

    return (
      <div className="picking-out with-bottom-action-bar">
        <ScanZone
          field={scanField}
          label={required(t.scan.label)}
          prompt={t.bags.scanPlaceholder}
        />
        {checkNotice === null ? null : (
          <AlertBanner
            variant={checkNotice.variant}
            title={checkNotice.title}
            onDismiss={() => {
              setCheckNotice(null);
            }}
            dismissLabel={t.pickDone.close}
          />
        )}
        {pendingUnpick ? <AlertBanner variant="warning" title={t.bags.lockedUnpick} /> : null}
        {review === null ? null : (
          <AlertBanner variant="warning" title={review.title}>
            {review.lines.length === 0 ? null : (
              <ul>
                {review.lines.map((text, index) => (
                  <li key={index}>{text}</li>
                ))}
              </ul>
            )}
          </AlertBanner>
        )}
        {openBags.length === 0 ? (
          <EmptyList compact text={t.bags.noneOpen} />
        ) : (
          <BagCheck
            groups={bagGroups}
            scanned={scannedBags}
            fixing={fixing}
            chosen={chosenBags}
            onChoose={(key) => {
              setChosenBags((prev) => {
                const next = new Set(prev);
                if (next.has(key)) next.delete(key);
                else next.add(key);
                return next;
              });
            }}
          />
        )}
        {issueTypeSection}
        {fixing ? (
          <BottomActionBar
            primary={{
              label: chosenBags.size === 0 ? t.bags.fixNone : t.bags.fixProceed(chosenBags.size),
              busy,
              disabled: busy || !loaded || chosenBags.size === 0 || pendingUnpick,
              onClick: () => {
                setFixConfirmOpen(true);
              },
            }}
            secondary={{
              label: t.bags.fixCancel,
              disabled: busy,
              onClick: () => {
                setFixing(false);
                setChosenBags(new Set());
              },
            }}
          />
        ) : (
          <BottomActionBar
            prompt={scannedOpen.length === 0 ? undefined : t.bags.issueHint}
            primary={{
              label: cartLoaded ? t.submitBundle : bagIssueLabel,
              busy: busy && bundling === cartLoaded,
              disabled: bagIssueLocked,
              onClick: () => {
                requestIssue(cartLoaded);
              },
            }}
            secondary={{
              label: t.bags.more,
              busy: busy && bundling !== cartLoaded,
              disabled: otherActions.every((action) => action.disabled),
              onClick: () => {
                setMoreOpen(true);
              },
            }}
          />
        )}
        <OtherActions
          open={moreOpen}
          actions={otherActions}
          onClose={() => {
            setMoreOpen(false);
          }}
        />
        {restDialog}
        {cartOverDialog}
        <ConfirmDialog
          open={partialOpen}
          title={t.bags.partialTitle(unscannedCount)}
          cancelLabel={t.bags.keepScanning}
          proceedLabel={t.bags.issueOnly(scannedOpen.length)}
          onCancel={() => {
            setPartialOpen(false);
            scanField.focus({ preventScroll: true });
          }}
          onProceed={() => void issueBags(partialBundled)}
        >
          <p className="picking-out__note">{t.bags.partialBody(scannedOpen.length)}</p>
          <p className="picking-out__note">{t.bags.partialLeft}</p>
        </ConfirmDialog>
        <ConfirmDialog
          open={fixConfirmOpen}
          title={t.bags.fixTitle(chosenBags.size)}
          cancelLabel={t.bags.fixCancel}
          proceedLabel={t.bags.fixProceed(chosenBags.size)}
          onCancel={() => {
            setFixConfirmOpen(false);
          }}
          onProceed={() =>
            void unpickBags(
              openBags.filter((bag) => chosenBags.has(bag.key)),
              {
                done: t.bags.fixDone(chosenBags.size),
                queued: t.bags.fixQueued,
                rejected: t.bags.fixRejected,
              },
            )
          }
        >
          <ul className="picking-out__effects">
            {t.bags.fixEffects.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </ConfirmDialog>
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
  const unitPickable = matched && packageUnit !== null;
  const nextRow =
    order !== null && isOpenOrder(order)
      ? (itemRows.find((row) => row.state === 'open' && row.noStock < row.remaining) ?? null)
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
  const packedTextOf = (row: ItemRow, qty: number, uom: string): string => {
    const unit = itemPackOf(row);

    return unit === null ? t.pack.qty(formatPackQty(qty), uom) : packageText(qty, unit, uom);
  };
  const rowProgressOf = (row: ItemRow): Progress =>
    progressOf(
      row.picked + (entering && row.key === cardRow?.key ? (entry?.baseQty ?? 0) : 0),
      row.planned,
      uomTextOf(row.target),
      rowUnitOf(row),
    );
  const cardUnit = packageUnit ?? (cardRow === null ? null : itemPackOf(cardRow));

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

  const picking = line !== null && problem === null && matched && !(cartFull && qty.trim() === '');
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
  const heldLines = lines.filter((each) => lineProblemOf(each, queued) === 'held');
  const queuedLines = targets.filter((each) => queuedQtyOf(each, queued) > 0);

  const scannedItem =
    foundLot === null
      ? undefined
      : itemRows.find((row) => matchesScannedItem(row.target, foundLot));
  const itemScanNotice = (): string | null => {
    if (!itemLevel || foundLot === null || scannedLot.isError || lineId !== null) return null;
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

  const scanNotice =
    busy || scanned === null || scannedLot.isFetching || scanTargetId !== null
      ? null
      : (lifecycleNotice ??
        itemScanNotice() ??
        (lotWithoutStock ? t.scan.noStock : null) ??
        (scannedLot.isError || foundLot === null
          ? t.scan.lookupFailed
          : line === null
            ? scannedItem === undefined
              ? t.scan.notInOrder
              : t.scan.chooseLine
            : !lotMatched
              ? t.scan.mismatch(line.itemCode ?? '')
              : null));

  const scannedTitle = (
    <span className="pick-card__scanned">
      <span>{line?.itemCode ?? ''}</span>
      <span>{cardPlaceName()}</span>
    </span>
  );
  const cardStatus = (): WorkStatus | null => {
    if (scanNotice !== null) return { tone: 'error', title: scanNotice, details: [bagNotice] };
    if (pickSaveFailed) return { tone: 'error', title: t.saveFailed, details: [bagNotice] };
    if (lotMatched && lotStock.isError) return { tone: 'error', title: t.scan.stockFailed };
    if (rejectedItem !== null) {
      const reasons = pickReasons.length === 0 ? [t.pickOutcome.rejected.description] : pickReasons;
      return {
        tone: 'error',
        title: t.pickDone.rejected(rejectedItem),
        details: [reasons.join(' '), bagNotice],
      };
    }
    if (bagNotice !== null) return { tone: 'warning', title: bagNotice };
    if (cartFull && matched && !busy) return { tone: 'warning', title: t.cart.full };
    if (sessionDuplicate) return { tone: 'warning', title: t.bag.duplicate(foundLot.lotNo) };
    if (emptyFill !== null && foundLot !== null)
      return { tone: 'warning', title: t.bag.emptyFill[emptyFill](foundLot.lotNo) };
    if (checkNotice !== null)
      return {
        tone: checkNotice.variant,
        title: checkNotice.title,
      };
    if (waitingScans.length > 0)
      return {
        tone: waitingScans.length === 1 ? 'loading' : 'idle',
        title: t.bag.waiting(waitingScans.length),
      };
    if (pendingAlternative) return { tone: 'warning', title: t.scan.pending };
    if (line !== null && (entering || (busy && scanned !== null))) {
      return isOutOfSequence(line, targets, queued)
        ? { tone: 'warning', title: t.outOfSequence }
        : { tone: 'success', title: scannedTitle };
    }
    if (scanned !== null && (scannedLot.isFetching || scanTargetId !== null))
      return { tone: 'loading', title: t.scan.checking };
    if (problem === 'held') return { tone: 'warning', title: t.lines.held };
    return null;
  };
  const status = cardStatus();
  const cardShown =
    cardLine !== null ||
    (status !== null && status.tone !== 'idle' && status.tone !== 'loading') ||
    waitingScans.length > 0;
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
          cardUnit === null
            ? undefined
            : entryUnit === PACKAGE_UNIT
              ? t.pack.enterInBase(baseUom)
              : t.pack.enterInPackage(cardUnit.unitName)
        }
        onClick={() => {
          if (cardUnit === null) {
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

  return (
    <div
      ref={screenTop}
      className={
        padOpen
          ? 'picking-out with-bottom-action-bar docked-pad-open'
          : 'picking-out with-bottom-action-bar'
      }
    >
      <ScanZone field={scanField} label={required(t.scan.label)} prompt={t.scan.placeholder} />
      <WorkResult result={workResult} />

      {line !== null || loadedCarts.length === 0 ? null : (
        <ul className="list-box list-box--rows pick-carts" aria-label={t.cart.legend}>
          {loadedCarts.map((each) => (
            <li key={each.key}>
              <span className="pick-carts__item">
                <span className="pick-table__code">{each.target.itemCode ?? ''}</span>
                <strong>{cartLoadText(each)}</strong>
              </span>
              {each.order === null ? null : (
                <span className="pick-carts__order">
                  {t.cart.order(each.order.number, each.order.total)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {!cardShown ? null : (
        <WorkCard
          label={t.card.label}
          cardRef={qtySection}
          status={status}
          item={
            wrongItem !== undefined ||
            cardLine === null ||
            cardRow === null ||
            !entering ||
            scannedCard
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
            <div className="pick-card__next">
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
                <strong>{cardLine.itemCode ?? lineItemLabel(cardLine)}</strong>{' '}
                {cardLine.itemName ?? ''}
              </p>
              {factsRow}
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
                    aria-describedby={
                      qtyMessage() === undefined ? undefined : `${QTY_FIELD_ID}-error`
                    }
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
            </div>
          )}
          {cart === null || !entering ? null : (
            <p className="pick-card__cart">
              <strong>{cartLoadText(cart)}</strong>
              {cart.order === null ? null : (
                <span>{t.cart.order(cart.order.number, cart.order.total)}</span>
              )}
            </p>
          )}
        </WorkCard>
      )}

      {order !== null && !isOpenOrder(order) ? (
        <AlertBanner variant="error" title={t.orders.closed} />
      ) : null}

      {review === null ? null : (
        <AlertBanner variant="warning" title={review.title}>
          {review.lines.length === 0 ? null : (
            <ul>
              {review.lines.map((text, index) => (
                <li key={index}>{text}</li>
              ))}
            </ul>
          )}
        </AlertBanner>
      )}
      {returned.length === 0 ? null : (
        <AlertBanner variant="error" title={t.returned.title(String(returned.length))}>
          {t.returned.description}
          <ul>
            {returned
              .flatMap((record) => {
                const body = record.entry.body as { lines?: GoodsIssueLineUpsert[] };
                return Array.isArray(body?.lines)
                  ? issueErrorsOf(record.error, body.lines, lines)
                  : [];
              })
              .map((text, index) => (
                <li key={index}>{text}</li>
              ))}
          </ul>
          <p className="picking-out__notice-action">
            <Link to="/rejections" className="screen-notice__action">
              {t.rejected.action}
            </Link>
          </p>
        </AlertBanner>
      )}

      <section className="picking-out__section" aria-label={t.lines.legend}>
        <h2 className="picking-out__title picking-out__title--hidden">{t.lines.legend}</h2>
        {detail.isPending ? <ListLoading label={t.lines.loading} rows={12} /> : null}
        {detail.isError ? (
          <FailureBanner variant="error" title={failureText(detail.error, t.lines.loadFailed)} />
        ) : null}
        {detail.data !== undefined && targets.length === 0 ? (
          <AlertBanner variant="warning" title={itemLevel ? t.lines.noItems : t.lines.none} />
        ) : null}

        {targets.length === 0 ? null : (
          <ItemTable
            boxRef={lineListRef}
            rows={itemRows}
            destination={order === null ? null : destinationOf(order, t.orders.toWorkOrder)}
            currentLineId={wrongItem === undefined ? lineId : null}
            focusKey={wrongItem === undefined ? (cardRow?.key ?? null) : null}
            busy={busy}
            cancelLocked={unpickLocked}
            lotsOf={(row) =>
              bagsOf(row).map((bag) => ({
                key: bag.key,
                lotNo: bag.lot.lotNo,
                qty: packedTextOf(row, bag.qty, uomTextOf(bag.line)),
              }))
            }
            progressOf={rowProgressOf}
            issuedOf={(row) => {
              const issued = (
                itemLevel ? lines.filter((each) => each.itemId === row.target.itemId) : row.lines
              ).reduce((sum, each) => sum + ('issuedQty' in each ? (each.issuedQty ?? 0) : 0), 0);

              return issued > 0 ? packedTextOf(row, issued, uomTextOf(row.target)) : null;
            }}
            labelOf={lineItemLabel}
            placeOf={placeNameOf}
            onChoose={chooseLine}
            onCancel={openUnpick}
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
            {queuedLines.map((each) => (
              <li key={`queued-${String(each.pickingLineId)}`}>
                <span className="pick-notes__no">{each.itemCode ?? ''}</span>
                <span>{t.lines.queued(formatPackQty(queuedQtyOf(each, queued)))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {issueTypeSection}

      {detail.isPending ? null : picking ? (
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
              detail.isError ||
              lotStock.isFetching ||
              lotStock.isError ||
              stockNow === null ||
              Number(sendQty) > stockNow ||
              line === null ||
              qtyProblemOf(sendQty, line) !== null,
            onClick: () => void pick(),
          }}
        />
      ) : bagMode ? (
        <BottomActionBar
          primary={{
            label: t.bags.check,
            busy,
            lockReason:
              queuedPickCount > 0 || pendingAlternative
                ? t.bags.lockedPicks
                : pendingUnpick
                  ? t.bags.lockedUnpick
                  : undefined,
            disabled: checkLocked || scanUnsettled || waitingScans.length > 0,
            onClick: startCheck,
          }}
        />
      ) : (
        <BottomActionBar
          primary={{
            label: cartLoaded ? t.submitBundle : t.submit,
            lockReason: pendingUnpick
              ? t.bags.lockedUnpick
              : picksUnsettled
                ? t.bags.lockedPicks
                : undefined,
            busy: busy && bundling === cartLoaded,
            disabled: issueLocked,
            onClick: () => {
              requestIssue(cartLoaded);
            },
          }}
          secondary={{
            label: cartLoaded ? t.submit : t.submitBundle,
            busy: busy && bundling !== cartLoaded,
            disabled: issueLocked,
            onClick: () => {
              requestIssue(!cartLoaded);
            },
          }}
        />
      )}

      {restDialog}
      {cartOverDialog}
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
        onCancel={() => {
          setLineId(null);
          setScanned(null);
          scanField.focus({ preventScroll: true });
        }}
      />
      <UnpickDialog
        open={unpickTargets.length > 0}
        bags={unpickTargets}
        chosen={unpickKeys}
        qtyOf={(bag) => {
          const row = itemRows.find((each) => each.target.itemId === bag.line.itemId);

          return row === undefined
            ? t.pack.qty(formatPackQty(bag.qty), uomLabelOf(uoms.data, bag.line.uomId))
            : countedTextOf(row, bag.qty);
        }}
        onToggle={(key) => {
          setUnpickKeys((prev) =>
            prev.has(key)
              ? new Set([...prev].filter((each) => each !== key))
              : new Set([...prev, key]),
          );
        }}
        onCancel={closeUnpick}
        onProceed={(bags) => {
          void unpickBags(bags, {
            done: t.unpick.done(bags[0]?.line.itemCode ?? ''),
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
