import { AlertBanner, Icon, Select } from '@crefle/web-ui';
import { isMaterialItemType, materialUnitOf, type MaterialUnit } from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ChoiceCard } from '../../patterns/choice-card';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useCodeValues } from '../../patterns/code-values';
import { useLotNos, useLotPackages } from '../../patterns/lot-nos';
import { lotTail } from '../../patterns/lot-short-no';
import { LotUnit, withLotUnit } from '../../patterns/lot-unit';
import { playErrorTone } from '../../patterns/error-tone';
import { locationNameOrCode, type LocationLabelSource } from '../../patterns/location-label';
import { PUTAWAY_STAGING, WAREHOUSE_WHOLE, useLocation } from '../../patterns/locations';
import { uomLabelOf, useItemCodes, useItemLabels, useUomCodes } from '../../patterns/masters';
import { plantShortDateTime } from '../../patterns/plant-time';
import { referenceLabel } from '../../patterns/reference';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { RejectedNotice } from '../../patterns/rejected-notice';
import { rowNumberStyle } from '../../patterns/row-number';
import { useResetAfterSend } from '../../patterns/reset-after-send';
import { readCart } from '../../patterns/picking-cart';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { FitName } from '../../patterns/fit-name';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useTerminalWarehouse } from '../../patterns/terminal-warehouse';
import { useTerminalWarehouses, useTerminalWarehouseScope } from '../../patterns/this-terminal';
import { useNextScan, useWaitingScans } from '../../patterns/waiting-scans';
import { receivesTransfersWithIssues } from '../../patterns/warehouse-types';
import {
  waitingNotice,
  WorkResult,
  useWorkResult,
  workedItemsText,
} from '../../patterns/work-result';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure, useQueryErrorOf } from '../../patterns/load-failure';
import {
  formatPackQty,
  progressOf,
  type PackageUnit,
  type Progress,
} from '../../patterns/package-qty';
import { ProgressText, QtyTotal, WorkCard, type WorkStatus } from '../../patterns/work-card';
import { reasonOf } from '../outbox-rejections/record';
import { useWarehouseFacts } from '../putaway/queries';
import { TransferArrival } from '../stock-transfer/arrival';
import {
  transferWithLot,
  unfinishedTransfersKey,
  useUnfinishedTransfers,
  type UnfinishedTransfer,
} from '../stock-transfer/queries';
import { ARRIVE_LABEL, notYetArrived } from '../stock-transfer/transfer';
import {
  scannedIssueKey,
  useAlreadyReceived,
  useFindScannedIssue,
  useListedIssueIds,
  useReadIssueLines,
  useScannedGoodsIssue,
  waitingIssueKeys,
  type IssueCandidate,
  type ScannedIssue,
} from './queries';
import { parseScannedCode } from './qr-payload';
import {
  RECEIPT_LABEL,
  bundleLinesOf,
  canConfirm,
  groupUnitOf,
  receiptReasonsOf,
  hasReceived,
  isBlank,
  isPartlyReceived,
  isShort,
  isSplittable,
  knowsRemaining,
  lotTallyOf,
  needsReason,
  qtyProblemOf,
  putawayCountOf,
  queuedReceiptsFor,
  receiptGroupsOf,
  receivableLinesOf,
  receivedOf,
  receivedQtyText,
  receivesNothing,
  remainingOf,
  settlesLot,
  shortLinesOf,
  staysInTransit,
  toDraftLines,
  toReceiptDraft,
  varianceOf,
  type DraftLine,
  type ReceiptGroup,
  demandLineOf,
  lineTextOf,
  requestDateOf,
} from './receipt';
import {
  failureLinesOf,
  isFullyChecked,
  leftReceiptsOf,
  type CheckedReceipt,
  type ReceiptFailure,
} from './batch';
import { BatchDialog, cartNameOf } from './batch-dialog';
import { ReceiptCancelPanel } from './receipt-cancel-panel';
import { LineName } from './line-name';
import { PlaceMark, placeStatusOf, UndesignatedDialog, UnplacedDialog } from './place-parts';
import { placeRefusalOf, type LinePlace } from './placing';
import { confirmedCountOf, resumeLines, useSavedProgress } from './progress';
import { LotPopup, type LotTab } from './lot-popup';
import { SplitDialog } from './split-dialog';
import { usePlacing } from './use-placing';
import { WaitingIssueList } from './waiting-list';
import './screen.css';
import '../../patterns/list-box.css';
import '../../patterns/pda-table.css';

const t = messages.shopfloorReceipt;
const wr = messages.workResult;
const required = messages.common.required;

const VARIANCE_REASON = 'VARIANCE_REASON';

type GoodsIssueDestination = NonNullable<ScannedIssue['issue']['destinationWarehouse']>;

const receivedFieldId = (goodsIssueLineId: number): string =>
  `shopfloor-received-${goodsIssueLineId}`;

const destinationName = (location: LocationLabelSource & { systemRoleCode?: string | null }) =>
  location.systemRoleCode === PUTAWAY_STAGING
    ? t.issue.destinationStaging
    : location.systemRoleCode === WAREHOUSE_WHOLE
      ? t.issue.destinationWhole
      : locationNameOrCode(location);

const CANCELLED = 'CANCELLED';

const isCancelled = (issue: ScannedIssue): boolean => issue.issue.statusCode === CANCELLED;

const receivable = (issue: ScannedIssue): boolean =>
  !isCancelled(issue) &&
  (issue.kind === 'WORK_ORDER'
    ? issue.workOrderId !== null
    : issue.kind === 'REPLENISHMENT' && issue.destinationLocationId !== null);

export const ShopfloorReceiptScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();
  const receivedError = useQueryErrorOf('shopfloor-receipt-existing');

  const { dismissRejected, enqueue, flush, isRejected, loaded, pendingOf, rejectionOf } =
    useOutbox();
  const { worker } = useWorkerSession();
  const queryClient = useQueryClient();
  const { client } = useApiClient();

  const [scanned, setScanned] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [rejected, setRejected] = useState(false);
  const [rejectedReason, setRejectedReason] = useState<string | null>(null);
  const workResult = useWorkResult();
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);
  const [confirmedIds, setConfirmedIds] = useState<ReadonlySet<number>>(new Set());
  const [editedIds, setEditedIds] = useState<ReadonlySet<number>>(new Set());
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [openedKey, setOpenedKey] = useState<string | null>(null);
  const [lotTab, setLotTab] = useState<LotTab>('scanned');
  const [recentIds, setRecentIds] = useState<readonly number[]>([]);
  const markRecent = (lineIds: readonly number[]) => {
    setRecentIds((current) => [...lineIds.filter((id) => !current.includes(id)), ...current]);
  };
  const [notice, setNotice] = useState<
    { kind: 'ok' | 'again'; lineIds: number[] } | { kind: 'missed'; text: string } | null
  >(null);
  const [setAside, setSetAside] = useState<string | null>(null);
  const progress = useSavedProgress();
  const touched = (line: DraftLine): boolean =>
    confirmedIds.has(line.goodsIssueLineId) || editedIds.has(line.goodsIssueLineId);
  const resolved = (line: DraftLine): boolean => touched(line) && !isBlank(line);

  const [chosenIssueId, setChosenIssueId] = useState<number | null>(null);
  const terminalWarehouseId = useTerminalWarehouseScope();
  const terminalWarehouse = useTerminalWarehouse();
  const { managed } = useTerminalWarehouses();
  const takesTransfers =
    receivesTransfersWithIssues(terminalWarehouse?.typeCode) &&
    typeof terminalWarehouseId === 'number';
  const arrivals = useUnfinishedTransfers(takesTransfers ? terminalWarehouseId : undefined);
  const [arrivedIds, setArrivedIds] = useState<ReadonlySet<number>>(new Set());
  const queuedArrivals = pendingOf(ARRIVE_LABEL);
  const waitingArrivals = notYetArrived(arrivals.data ?? [], queuedArrivals, arrivedIds);
  useResetAfterSend(queuedArrivals.length, unfinishedTransfersKey);
  useResetAfterSend(pendingOf(RECEIPT_LABEL).length, waitingIssueKeys.all);
  const [arriving, setArriving] = useState<{
    found: UnfinishedTransfer;
    firstLotId: number | null;
    nextScans?: readonly string[];
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [batch, setBatch] = useState<readonly CheckedReceipt[] | null>(null);
  const [failures, setFailures] = useState<readonly ReceiptFailure[]>([]);
  const listedIds = useListedIssueIds(terminalWarehouseId ?? null);
  const [cancellingReceipt, setCancellingReceipt] = useState(false);
  const [openedOrderId, setOpenedOrderId] = useState<number | null>(null);
  const [scanSeq, setScanSeq] = useState(0);
  const found = useScannedGoodsIssue(scanned, chosenIssueId);
  const lookup = found.data ?? null;
  const lotWithoutIssue = lookup?.kind === 'noneForLot' ? lookup.lotId : null;
  const matchedTransfer =
    lotWithoutIssue === null ? undefined : transferWithLot(waitingArrivals, lotWithoutIssue);
  const [refreshedSeq, setRefreshedSeq] = useState<number | null>(null);
  const unmatchedLot = lotWithoutIssue !== null && takesTransfers && matchedTransfer === undefined;
  const seekingTransfer = unmatchedLot && (arrivals.isPending || refreshedSeq !== scanSeq);
  const transfersUnknown = unmatchedLot && !seekingTransfer && arrivals.isError;
  const refreshArrivals = arrivals.refetch;
  useEffect(() => {
    if (!seekingTransfer) return;

    let dropped = false;
    void refreshArrivals().finally(() => {
      if (!dropped) setRefreshedSeq(scanSeq);
    });

    return () => {
      dropped = true;
    };
  }, [seekingTransfer, refreshArrivals, scanSeq]);
  const issue = lookup?.kind === 'issue' ? lookup.found : null;
  const scannedLotId = lookup?.kind === 'issue' ? lookup.scannedLotId : null;
  const uoms = useUomCodes(found.data !== undefined);
  const tracksRemaining = issue !== null && knowsRemaining(issue.lines);
  const received = useAlreadyReceived(
    issue === null || tracksRemaining ? null : issue.issue.goodsIssueId,
  );
  const cancelled = issue !== null && isCancelled(issue);
  const nothingLeft = tracksRemaining
    ? receivableLinesOf(issue.lines).length === 0
    : received === 'received';
  const remainder = tracksRemaining && isPartlyReceived(issue.lines);
  const destinationWarehouse = (issue?.issue.destinationWarehouse ??
    null) as GoodsIssueDestination | null;
  const elsewhere =
    !nothingLeft &&
    !cancelled &&
    typeof terminalWarehouseId === 'number' &&
    destinationWarehouse !== null &&
    destinationWarehouse.warehouseId !== terminalWarehouseId;
  const closed = nothingLeft || cancelled || elsewhere;

  const lotPackages = useLotPackages((issue?.lines ?? []).map((line) => line.lotId));
  const lineLotNos = new Map((issue?.lines ?? []).map((line) => [line.lotId, line.lotNo]));
  const readLotNo = useLotNos(
    (issue?.lines ?? []).filter((line) => !line.lotNo).map((line) => line.lotId),
  );
  const lotNo = (lotId: number): ReturnType<typeof readLotNo> => {
    const label = lineLotNos.get(lotId);

    return label === undefined || label === '' ? readLotNo(lotId) : { kind: 'named', label };
  };
  const reasons = useCodeValues(VARIANCE_REASON);
  const receiptReasons = receiptReasonsOf(reasons.data ?? []);
  const hasReasonOptions = reasons.isPending || receiptReasons.length > 0;

  const queuedReceipts =
    issue === null
      ? 0
      : loaded
        ? queuedReceiptsFor(pendingOf(RECEIPT_LABEL), issue.issue.goodsIssueId)
        : 1;

  const destination = useLocation(issue?.destinationLocationId ?? null);
  const placeWarehouseId =
    issue?.kind === 'REPLENISHMENT' &&
    issue.issue.inTransit === true &&
    destination.data?.systemRoleCode === PUTAWAY_STAGING
      ? destination.data.warehouseId
      : null;
  const placeable = placeWarehouseId !== null;
  const placing = usePlacing({
    warehouseId: placeWarehouseId,
    lines,
    onUnknownCode: (code) => {
      void switchTo(code);
    },
  });
  const resetPlacing = placing.reset;

  const splittable = issue !== null && tracksRemaining && isSplittable(issue.issue);
  const sendLines = splittable ? lines.filter(touched) : lines;
  const leavesSome = sendLines.length < lines.length;
  const arrivedCount = sendLines.filter(hasReceived).length;
  const splits = leavesSome && arrivedCount > 0;
  const settledBefore = lotTallyOf(issue?.lines ?? []);
  const nothingArrived = (remainder || leavesSome) && receivesNothing(sendLines);

  const ready =
    canConfirm(
      issue?.issue ?? null,
      sendLines,
      worker !== null,
      nothingLeft || received === 'checking',
      queuedReceipts,
      hasReasonOptions,
      remainder || leavesSome,
    ) &&
    issue !== null &&
    receivable(issue) &&
    !placing.checking &&
    sendLines.every((line) => resolved(line));

  const openedWithRefusal = useRef(false);
  useEffect(() => {
    if (issue === null) {
      return;
    }

    const openLines = receivableLinesOf(issue.lines);
    const resumed = resumeLines(
      progress.find(issue.issue.goodsIssueId, worker?.workerNo),
      toDraftLines(issue.lines),
    );
    setLines(resumed.lines);

    const code = scanned === null ? null : parseScannedCode(scanned);
    const bundle = scannedLotId === null && code?.kind === 'issueBundle';
    const opener = openLines.find((line) =>
      scannedLotId !== null
        ? line.lotId === scannedLotId
        : code?.kind === 'issueLine' && line.goodsIssueLineId === code.goodsIssueLineId,
    );
    const opened = bundle
      ? bundleLinesOf(openLines, code.goodsIssueLineId)
      : code?.kind === 'cart'
        ? openLines
        : opener === undefined
          ? []
          : [opener];
    const openedIds = opened.map((line) => line.goodsIssueLineId);
    const settledScan = openLines.length > 0 && scannedLotId !== null && opener === undefined;
    openedWithRefusal.current = openLines.length > 0 && (settledScan || resumed.dropped > 0);
    setConfirmedIds(new Set([...resumed.confirmedIds, ...openedIds]));
    setEditedIds(new Set(resumed.editedIds));
    setCurrentId(openedIds[0] ?? null);
    setSelectedId(null);
    setOpenedKey(null);
    setNotice(
      openedIds.length > 0
        ? { kind: 'ok', lineIds: openedIds }
        : settledScan
          ? { kind: 'missed', text: t.check.alreadyReceived }
          : resumed.dropped > 0
            ? { kind: 'missed', text: t.check.takenElsewhere(resumed.dropped) }
            : null,
    );
    if (openedIds.length > 0 && resumed.dropped > 0) {
      setSetAside(t.check.takenElsewhere(resumed.dropped));
    }
    resetPlacing(
      openedIds.filter((id) => !resumed.places.has(id)),
      resumed.places,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 전표가 바뀔 때만 다시 만든다
  }, [issue]);

  const itemCode = useItemCodes((issue?.lines ?? []).map((line) => line.itemId));
  const itemLabels = useItemLabels((issue?.lines ?? []).map((line) => line.itemId));

  const online = useOnlineStatus();

  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  const [shortOpen, setShortOpen] = useState(false);
  const [unplacedOpen, setUnplacedOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const readIssueLines = useReadIssueLines();
  const warehouseFacts = useWarehouseFacts();

  const open = (value: string) => {
    void queryClient.resetQueries({ queryKey: [...scannedIssueKey, value] });
    show(value);
  };

  const show = (value: string) => {
    setScanned(value);
    setLines([]);
    setChosenIssueId(null);
    setScanSeq((seq) => seq + 1);
    setSaveFailed(false);
    setNotice(null);
    setSetAside(null);
    setKeypadFor(null);
    workResult.clear();
  };

  const linesOfCode = (value: string): DraftLine[] => {
    const code = parseScannedCode(value);

    if (code.kind === 'cart') return value === scanned ? lines : [];
    if (code.kind === 'issueBundle') {
      return bundleLinesOf(lines, code.goodsIssueLineId);
    }

    const line = lines.find((each) => {
      if (code.kind === 'issueLine') return each.goodsIssueLineId === code.goodsIssueLineId;
      const no = lotNo(each.lotId);
      return no.kind === 'named' && no.label === value;
    });

    return line === undefined ? [] : [line];
  };

  const confirmLines = (matched: DraftLine[]) => {
    const lineIds = matched.map((line) => line.goodsIssueLineId);
    const waitingAgain = placing.addLots(lineIds);
    const again = placeable ? waitingAgain : lineIds.every((id) => confirmedIds.has(id));

    setConfirmedIds((current) => new Set([...current, ...lineIds]));
    setCurrentId(lineIds[0] ?? null);
    setSelectedId(null);
    markRecent(lineIds);
    setLotTab('scanned');
    if (placeable || !matched.some((line) => openedGroup?.lines.includes(line))) setOpenedKey(null);
    setKeypadFor(null);
    setSetAside(null);
    setNotice({ kind: again ? 'again' : 'ok', lineIds });
    signal(again || matched.some(isBlank) ? 'warn' : 'confirm');
  };

  const openIssueId = useRef<number | null>(null);
  openIssueId.current = issue?.issue.goodsIssueId ?? null;
  const [lookingUp, setLookingUp] = useState(false);
  const findScanned = useFindScannedIssue();
  const miss = (text: string) => {
    setOpenedKey(null);
    setKeypadFor(null);
    setNotice({ kind: 'missed', text });
    signal('reject');
  };
  const isArriving = async (lotId: number): Promise<boolean> => {
    if (!takesTransfers) return false;
    if (transferWithLot(waitingArrivals, lotId) !== undefined) return true;

    const fresh = await arrivals.refetch({ throwOnError: true });
    return (
      transferWithLot(notYetArrived(fresh.data ?? [], queuedArrivals, arrivedIds), lotId) !==
      undefined
    );
  };
  const switchTo = async (value: string) => {
    const from = openIssueId.current;
    if (issue === null || from === null) return;

    setLookingUp(true);
    try {
      const next = await findScanned(value);
      const arrives = next.kind === 'noneForLot' && (await isArriving(next.lotId));

      if (openIssueId.current !== from) return;
      if (next.kind === 'notFound') {
        miss(t.issue.notFound(value));
        return;
      }
      if (next.kind === 'cartNotIssued') {
        miss(t.issue.cartNotIssued(next.cartNo));
        return;
      }
      if (
        next.kind === 'issue' &&
        next.found.issue.goodsIssueId === from &&
        next.scannedLotId !== null
      ) {
        miss(t.check.alreadyReceived);
        return;
      }
      if (
        (next.kind === 'noneForLot' && !arrives) ||
        (next.kind === 'issue' && next.found.issue.goodsIssueId === from)
      ) {
        miss(t.issue.noneTitle);
        return;
      }

      const done = lines.filter(resolved).length;
      show(value);
      if (done > 0) {
        setSetAside(
          t.check.setAside(
            demandLine === null ? t.check.thisIssue : lineTextOf(demandLine),
            settledBefore.done + done,
            settledBefore.total,
          ),
        );
      }
    } catch (error) {
      if (openIssueId.current === from)
        miss(failureText(error, t.issue.loadFailed) ?? t.issue.loadFailed);
    } finally {
      setLookingUp(false);
    }
  };
  const scanCart = async (value: string, pickingCartId: number, opened: ScannedIssue['issue']) => {
    setLookingUp(true);
    try {
      const cart = await readCart(client, pickingCartId).catch(() => null);

      if (openIssueId.current !== opened.goodsIssueId) return;
      if (cart?.goodsIssueNo === opened.goodsIssueNo) confirmLines(lines);
      else await switchTo(value);
    } finally {
      setLookingUp(false);
    }
  };

  const findingScan = scanned !== null && (found.isPending || seekingTransfer);
  const openingLines =
    issue !== null &&
    !closed &&
    (destination.isLoading ||
      (lines.length === 0 && toDraftLines(issue.lines).length > 0) ||
      lines.some(
        (line) =>
          lotNo(line.lotId).kind === 'loading' ||
          !issue.lines.some((each) => each.goodsIssueLineId === line.goodsIssueLineId),
      ));
  const choosingIssue = lookup?.kind === 'pick';
  const scans = useWaitingScans();
  const { takeAll: dropWaitingScans } = scans;

  useNextScan(
    scans,
    findingScan ||
      choosingIssue ||
      openingLines ||
      matchedTransfer !== undefined ||
      arriving !== null ||
      sending ||
      batch !== null ||
      lookingUp ||
      placing.checking ||
      placing.asked !== null,
    (value) => {
      if (issue !== null && !closed) {
        const matched = linesOfCode(value);

        if (matched.length > 0) {
          confirmLines(matched);
          return;
        }

        if (value === issue.issue.goodsIssueNo) return;

        const code = parseScannedCode(value);

        if (code.kind === 'cart') {
          void scanCart(value, code.pickingCartId, issue.issue);
          return;
        }

        if (placeable && code.kind === 'issueNo') {
          setNotice((current) => (current?.kind === 'missed' ? null : current));
          void placing.scanPlace(value);
          return;
        }

        void switchTo(value);
        return;
      }

      open(value);
    },
  );

  useEffect(() => {
    if (found.isError) dropWaitingScans();
  }, [found.isError, dropWaitingScans]);

  const receiveScan = (raw: string) => {
    if (placing.checking || placing.asked !== null) {
      signal('reject');
      return;
    }

    if (choosingIssue) {
      dropWaitingScans();
      open(raw.trim());
      return;
    }

    scans.add(raw.trim());
  };
  const scanField = useScanField({ onScan: receiveScan });

  const scanMissed =
    scanned !== null &&
    found.isSuccess &&
    (found.data.kind === 'notFound' ||
      found.data.kind === 'cartNotIssued' ||
      (found.data.kind === 'noneForLot' && matchedTransfer === undefined && !seekingTransfer));

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  useEffect(() => {
    if (matchedTransfer === undefined || lotWithoutIssue === null) return;

    signal('confirm');
    setArriving({
      found: matchedTransfer,
      firstLotId: lotWithoutIssue,
      nextScans: dropWaitingScans(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 스캔한 LOT 의 이동을 찾았을 때만 연다
  }, [matchedTransfer?.transfer.stockTransferId, lotWithoutIssue, scanSeq]);

  const scanFoundKind =
    scanned !== null &&
    found.isSuccess &&
    (found.data.kind === 'issue' || found.data.kind === 'pick')
      ? found.data.kind
      : null;

  useEffect(() => {
    if (scanFoundKind !== null) {
      signal(
        cancelled || elsewhere || (scanFoundKind === 'issue' && openedWithRefusal.current)
          ? 'reject'
          : scanFoundKind === 'issue'
            ? 'confirm'
            : 'warn',
      );
    }
  }, [cancelled, elsewhere, scanFoundKind, scanSeq]);

  const dropIssue = () => {
    dropWaitingScans();
    setScanned(null);
    setChosenIssueId(null);
    setLines([]);
    setKeypadFor(null);
    setNotice(null);
    resetPlacing();
  };
  const unconfirmed = !rejected && !closed && lines.some(touched);
  useBackStep(scanned !== null && arriving === null, dropIssue);
  useBackStep(cancellingReceipt, () => {
    setCancellingReceipt(false);
  });

  const openedIssueId = issue?.issue.goodsIssueId;
  const workerNo = worker?.workerNo;
  const { places } = placing;
  const { keep: keepProgress, markQueued, forget: forgetProgress } = progress;
  useEffect(() => {
    if (openedIssueId === undefined) return;
    setFailures((current) => current.filter((each) => each.goodsIssueId !== openedIssueId));
  }, [openedIssueId]);

  useEffect(() => {
    if (!unconfirmed || issue === null || openedIssueId === undefined || workerNo === undefined)
      return;

    keepProgress({
      goodsIssueId: openedIssueId,
      workerNo,
      lines: lines.filter(
        (line) => confirmedIds.has(line.goodsIssueLineId) || editedIds.has(line.goodsIssueLineId),
      ),
      confirmedIds: [...confirmedIds],
      editedIds: [...editedIds],
      places: [...places],
      ...(receivable(issue)
        ? {
            target: {
              goodsIssueNo: issue.issue.goodsIssueNo,
              cartNo: issue.issue.pickingCart?.cartNo ?? null,
              workOrderId: issue.workOrderId,
              destinationLocationId: issue.destinationLocationId,
              lineCount: lines.length,
              settledLots: lotTallyOf(issue.lines).done,
              placeable,
            },
          }
        : {}),
    });
  }, [
    unconfirmed,
    issue,
    openedIssueId,
    workerNo,
    lines,
    confirmedIds,
    editedIds,
    places,
    placeable,
    keepProgress,
  ]);

  const openReceipts = progress.saved.filter(
    (each) =>
      each.workerNo === workerNo &&
      (each.goodsIssueId === openedIssueId ? !closed : listedIds.has(each.goodsIssueId)) &&
      !failures.some((failure) => failure.goodsIssueId === each.goodsIssueId) &&
      queuedReceiptsFor(pendingOf(RECEIPT_LABEL), each.goodsIssueId) === 0,
  );
  const checkedReceipts = loaded ? openReceipts.filter(isFullyChecked) : [];
  const lastUnfinished = openReceipts
    .filter((each) => confirmedCountOf(each) > 0 && !isFullyChecked(each))
    .at(-1);

  const spent = issue !== null && (nothingLeft || cancelled) ? issue.issue.goodsIssueId : null;
  useEffect(() => {
    if (spent !== null) forgetProgress(spent);
  }, [spent, forgetProgress]);

  const leftQueue = loaded
    ? progress.saved.filter(
        ({ queuedKey }) =>
          queuedKey !== undefined &&
          !pendingOf(RECEIPT_LABEL).some((entry) => entry.idempotencyKey === queuedKey),
      )
    : [];
  useEffect(() => {
    for (const { goodsIssueId, workerNo: owner, queuedKey } of leftQueue) {
      if (queuedKey !== undefined && isRejected(queuedKey)) markQueued(goodsIssueId, owner, null);
      else forgetProgress(goodsIssueId);
      if (issue?.issue.goodsIssueId === goodsIssueId) open(issue.issue.goodsIssueNo);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 전송 대기를 벗어난 입고가 생겼을 때만 정리한다
  }, [leftQueue.length]);

  const undoLine = (goodsIssueLineId: number) => {
    if (issue === null) return;

    const isOther = (id: number) => id !== goodsIssueLineId;
    const original = toDraftLines(issue.lines).find(
      (line) => line.goodsIssueLineId === goodsIssueLineId,
    );
    setLines((current) =>
      current.map((line) =>
        line.goodsIssueLineId === goodsIssueLineId ? (original ?? line) : line,
      ),
    );
    setConfirmedIds((current) => new Set([...current].filter(isOther)));
    setEditedIds((current) => new Set([...current].filter(isOther)));
    setRecentIds((current) => current.filter(isOther));
    placing.dropLots([goodsIssueLineId]);
    setNotice(null);
    setSetAside(null);
    setKeypadFor(null);
    if (!lines.some((line) => isOther(line.goodsIssueLineId) && touched(line))) {
      forgetProgress(issue.issue.goodsIssueId);
    }
  };

  const setReceived = (goodsIssueLineId: number, value: string) => {
    setLines((current) =>
      current.map((each) =>
        each.goodsIssueLineId === goodsIssueLineId ? { ...each, receivedQty: value } : each,
      ),
    );
    setEditedIds((current) => new Set([...current, goodsIssueLineId]));
    markRecent([goodsIssueLineId]);
  };

  const itemCodeOf = (line: DraftLine): string => referenceLabel(itemCode(line.itemId));
  const lotNoOf = (line: DraftLine): string => referenceLabel(lotNo(line.lotId));
  const lotTailOf = (line: DraftLine): string | null => {
    const state = lotNo(line.lotId);
    return state.kind === 'named' ? lotTail(state.label) : null;
  };

  const unitOf = (line: DraftLine, no: string): MaterialUnit | null =>
    materialUnitOf(no, isMaterialItemType(itemLabels.get(line.itemId)?.itemTypeCode));

  const nameOf = (line: DraftLine): string => t.lines.name(itemCodeOf(line), lotNoOf(line));
  const padHeadOf = (line: DraftLine): string =>
    t.lines.padHead(itemCodeOf(line), lotTailOf(line) ?? '');

  const lineAt = lines.findIndex((line) => line.goodsIssueLineId === keypadFor);
  const linePad = lineAt === -1 ? null : { line: lines[lineAt] as DraftLine };
  const shortLines = shortLinesOf(lines);
  const putLines = placeable ? sendLines.filter(hasReceived) : [];
  const placedLines = putLines.filter((line) => placing.places.has(line.goodsIssueLineId));
  const unplacedLines = putLines.filter((line) => !placing.places.has(line.goodsIssueLineId));
  const sourceWarehouse =
    issue === null ? undefined : warehouseFacts(issue.issue.sourceWarehouseId);
  const destinationWarehouseId = destinationWarehouse?.warehouseId;
  const leftInTransit =
    issue !== null &&
    staysInTransit(
      sourceWarehouse?.typeCode,
      destinationWarehouseId === undefined
        ? null
        : warehouseFacts(destinationWarehouseId)?.typeCode,
    );

  const restart = () => {
    setShortOpen(false);
    setSplitOpen(false);
    setUnplacedOpen(false);
    resetPlacing();
    setScanned(null);
    setChosenIssueId(null);
    setLines([]);
    setNotice(null);
    setKeypadFor(null);
    setRejected(false);
    setSaveFailed(false);
    queryClient.removeQueries({ queryKey: scannedIssueKey });
    scanField.focus();
  };

  const uomOf = (uomId: number): string => uomLabelOf(uoms.data, uomId);

  const submit = async () => {
    if (issue === null || worker === null || inFlight.current) {
      return;
    }

    if (!receivable(issue)) {
      return;
    }

    inFlight.current = true;
    setSending(true);
    setSaveFailed(false);

    try {
      const draft = toReceiptDraft(
        issue.issue,
        issue.workOrderId,
        issue.destinationLocationId,
        sendLines,
        new Date(),
        worker.workerNo,
        placing.places,
      );

      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        playErrorTone();
        return;
      }

      const result = await flush().catch(() => null);

      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      const rejection = result?.rejected.find((each) => mine(each.entry));
      const refusal =
        rejection === undefined ? null : placeRefusalOf(rejection.error, sendLines, placing.places);

      if (rejection !== undefined && refusal !== null) {
        await dismissRejected(rejection.entry.id).catch(() => undefined);
        placing.takeRefusal(refusal);
        return;
      }

      if (rejection !== undefined && splittable) {
        const fresh = await readIssueLines(issue.issue.goodsIssueId).catch(() => null);
        const takenElsewhere =
          fresh !== null &&
          sendLines.some((line) =>
            fresh.some(
              (each) =>
                each.goodsIssueLineId === line.goodsIssueLineId &&
                remainingOf(each) !== line.issuedQty,
            ),
          );

        if (takenElsewhere) {
          await dismissRejected(rejection.entry.id).catch(() => undefined);
          open(issue.issue.goodsIssueNo);
          return;
        }
      }

      const waiting = rejection === undefined && (result === null || result.remaining.some(mine));

      if (waiting) markQueued(issue.issue.goodsIssueId, worker.workerNo, draft.idempotencyKey);
      else forgetProgress(issue.issue.goodsIssueId);

      if (rejection !== undefined || isRejected(draft.idempotencyKey)) {
        const error = rejection?.error ?? rejectionOf(draft.idempotencyKey);
        setRejectedReason(error === null ? null : reasonOf(error));
        setRejected(true);
        playErrorTone();
        return;
      }

      const what = workedItemsText(
        sendLines
          .filter((line) => Number(line.receivedQty) > 0)
          .map((line) => ({
            itemId: line.itemId,
            itemCode: itemLabels.get(line.itemId)?.itemCode ?? '',
            qty: Number(line.receivedQty),
            uom: uomOf(line.uomId),
          })),
      );
      const hasPutaway = putawayCountOf(result?.responses.get(draft.idempotencyKey)) > 0;
      const done: { title: string; body?: string } =
        placedLines.length === 0
          ? { title: hasPutaway ? wr.staged(what) : wr.received(what) }
          : unplacedLines.length === 0
            ? { title: wr.stored(what) }
            : {
                title: wr.received(what),
                body: t.place.split(placedLines.length, unplacedLines.length),
              };

      const body = [
        done.body,
        splits
          ? t.split.left(
              settledBefore.done + sendLines.filter(settlesLot).length,
              settledBefore.total,
            )
          : undefined,
      ].filter((text) => text !== undefined);

      if (!waiting) queryClient.removeQueries({ queryKey: waitingIssueKeys.all });
      restart();
      workResult.show(
        waiting
          ? waitingNotice(what)
          : { tone: 'done', title: done.title, body: body.length === 0 ? null : body.join('\n') },
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const submitBatch = async (receipts: readonly CheckedReceipt[]) => {
    if (worker === null || inFlight.current) return;

    inFlight.current = true;
    setSending(true);

    try {
      const sent: { receipt: CheckedReceipt; key: string }[] = [];
      const failed: ReceiptFailure[] = [];
      const fail = (receipt: CheckedReceipt, reason: string) => {
        failed.push({ goodsIssueId: receipt.goodsIssueId, name: cartNameOf(receipt), reason });
      };

      for (const receipt of receipts) {
        const draft = toReceiptDraft(
          { goodsIssueId: receipt.goodsIssueId, goodsIssueNo: receipt.target.goodsIssueNo },
          receipt.target.workOrderId,
          receipt.target.destinationLocationId,
          receipt.lines,
          new Date(),
          worker.workerNo,
          new Map(receipt.places),
        );

        try {
          await enqueue(draft);
          sent.push({ receipt, key: draft.idempotencyKey });
        } catch {
          fail(receipt, t.saveFailed.title);
        }
      }

      const result = sent.length === 0 ? null : await flush().catch(() => null);
      const settledIds: string[] = [];
      let waiting = false;

      for (const { receipt, key } of sent) {
        const rejection = result?.rejected.find((each) => each.entry.idempotencyKey === key);
        const error = rejection?.error ?? rejectionOf(key);

        if (error !== null) {
          fail(receipt, reasonOf(error));
          if (
            rejection !== undefined &&
            placeRefusalOf(error, receipt.lines, new Map(receipt.places)) !== null
          ) {
            settledIds.push(rejection.entry.id);
          }
          continue;
        }

        if (result === null || result.remaining.some((each) => each.idempotencyKey === key)) {
          waiting = true;
          markQueued(receipt.goodsIssueId, receipt.workerNo, key);
        } else forgetProgress(receipt.goodsIssueId);
      }

      if (settledIds.length > 0) await dismissRejected(...settledIds).catch(() => undefined);

      const received = receipts.length - failed.length;

      if (!waiting) queryClient.removeQueries({ queryKey: waitingIssueKeys.all });
      setBatch(null);
      restart();
      setFailures(failed);
      workResult.show(
        failed.length > 0
          ? {
              tone: 'failed',
              title: t.batch.failed(failed.length),
              body: [
                ...failureLinesOf(failed),
                ...(received === 0
                  ? []
                  : [waiting ? t.batch.restWaiting(received) : t.batch.restDone(received)]),
              ].join('\n'),
            }
          : waiting
            ? waitingNotice(t.batch.what(received))
            : { tone: 'done', title: t.batch.done(received) },
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  if (arriving !== null) {
    return (
      <TransferArrival
        key={arriving.found.transfer.stockTransferId}
        found={arriving.found}
        firstLotId={arriving.firstLotId}
        nextScans={arriving.nextScans ?? []}
        nextLabel={t.another}
        onLeave={() => {
          setArriving(null);
          restart();
          void arrivals.refetch();
        }}
        onDone={(stockTransferId, notice) => {
          setArrivedIds((current) => new Set(current).add(stockTransferId));
          setArriving(null);
          restart();
          void arrivals.refetch();
          workResult.show(notice);
        }}
      />
    );
  }

  if (cancellingReceipt && terminalWarehouseId !== null && terminalWarehouseId !== undefined) {
    return (
      <ReceiptCancelPanel
        warehouseCode={terminalWarehouse?.code ?? null}
        warehouseId={terminalWarehouseId}
        takesTransfers={takesTransfers}
        onReceiveAgain={(goodsIssueNo) => {
          setCancellingReceipt(false);
          open(goodsIssueNo);
        }}
      />
    );
  }

  if (rejected) {
    return (
      <div className="shopfloor-receipt with-bottom-action-bar">
        <RejectedNotice title={t.rejected.title} reason={rejectedReason} />
        <BottomActionBar primary={{ label: t.another, onClick: restart }} />
      </div>
    );
  }

  const submitUnlessShort = () => {
    if (shortLines.length > 0) {
      setShortOpen(true);
      return;
    }
    void submit();
  };

  const groups = receiptGroupsOf(lines, issue?.lines ?? []);
  const demandLine = issue === null ? null : demandLineOf(issue.issue);
  const requestedOn = issue === null ? null : requestDateOf(issue.issue);
  const holdsLine = (group: ReceiptGroup, id: number | null): boolean =>
    group.lines.some((line) => line.goodsIssueLineId === id);
  const focus =
    groups.find((group) => holdsLine(group, selectedId ?? currentId)) ??
    groups.find((group) => !group.lines.every(resolved)) ??
    groups[0] ??
    null;
  const codeOf = (group: ReceiptGroup): string => referenceLabel(itemCode(group.itemId));
  const confirmedLinesOf = (group: ReceiptGroup): DraftLine[] => group.lines.filter(touched);
  const issuedSumOf = (group: ReceiptGroup): number =>
    group.lines.reduce((sum, line) => sum + line.issuedQty, 0);
  const receivedSumOf = (group: ReceiptGroup): number =>
    confirmedLinesOf(group).reduce((sum, line) => sum + receivedOf(line), 0);
  const groupProgressOf = (group: ReceiptGroup): Progress =>
    progressOf(
      group.receivedBefore + receivedSumOf(group),
      group.receivedBefore + issuedSumOf(group),
      uomOf(group.uomId),
      groupUnitOf(group, lotPackages),
    );
  const splitRowOf = (group: ReceiptGroup) => {
    const arriving = group.lines.filter((line) => sendLines.includes(line));
    const waiting = group.lines.filter((line) => !sendLines.includes(line));
    const now = arriving.reduce((sum, line) => sum + receivedOf(line), 0);
    const left = waiting.reduce((sum, line) => sum + line.issuedQty, 0);
    const unit = groupUnitOf(group, lotPackages);
    const listedUnit = groupProgressOf(group).unitName === unit?.unitName ? unit : null;
    const qty = progressOf(now, left, uomOf(group.uomId), listedUnit);
    const item = {
      key: group.key,
      itemCode: codeOf(group),
      itemName: itemLabels.get(group.itemId)?.itemName ?? '',
      unitName: qty.unitName,
    };

    return {
      now,
      left,
      receiving: { ...item, qty: qty.done },
      staying: { ...item, qty: qty.total },
    };
  };
  const splitRows = splitOpen ? groups.map(splitRowOf) : [];
  const scannedTextOf = (group: ReceiptGroup): string | null => {
    const scannedLines =
      notice === null || notice.kind === 'missed'
        ? []
        : group.lines.filter((line) => notice.lineIds.includes(line.goodsIssueLineId));
    if (scannedLines.length === 0) return null;

    const qty = scannedLines.reduce((sum, line) => sum + receivedOf(line), 0);
    return t.check.now(`${formatPackQty(qty)} ${uomOf(group.uomId)}`.trim());
  };
  const isShortGroup = (group: ReceiptGroup): boolean =>
    group.lines.every(resolved) && group.lines.some(isShort);
  const placesOf = (group: ReceiptGroup): (LinePlace | undefined)[] =>
    group.lines
      .filter(hasReceived)
      .map((line) => placing.places.get(line.goodsIssueLineId))
      .filter(
        (place, index, all) =>
          all.findIndex((each) => each?.location.locationId === place?.location.locationId) ===
          index,
      );
  const openedGroup = groups.find((group) => group.key === openedKey);
  const needsAttention = (line: DraftLine): boolean =>
    isBlank(line) || qtyProblemOf(line) !== null || (touched(line) && isShort(line));
  const attentionLinesOf = (group: ReceiptGroup): DraftLine[] =>
    group === openedGroup
      ? []
      : group.lines.filter((line) => needsAttention(line) || line.goodsIssueLineId === keypadFor);
  const cardStatus = (group: ReceiptGroup): WorkStatus => {
    const prompt = placeable ? t.place.prompt : t.issue.scanPlaceholder;
    if (saveFailed)
      return { tone: 'error', title: t.saveFailed.title, details: [t.saveFailed.description] };
    if (notice?.kind === 'missed') return { tone: 'error', title: notice.text };
    const place = placeable
      ? placeStatusOf({
          placing,
          lines,
          itemCodeOf: (itemId) => referenceLabel(itemCode(itemId)),
          uomOf,
          failureText,
        })
      : null;
    if (place !== null) return place;
    if (isShortGroup(group)) {
      const missing = progressOf(
        issuedSumOf(group) - receivedSumOf(group),
        issuedSumOf(group),
        uomOf(group.uomId),
        groupUnitOf(group, lotPackages),
      );
      return {
        tone: 'warning',
        title: t.check.short(`${missing.done} ${missing.unitName}`.trim()),
      };
    }
    if (placeable || notice === null || group.lines.some(isBlank))
      return { tone: 'idle', title: prompt };

    return notice.kind === 'again'
      ? { tone: 'warning', title: t.check.again(codeOf(group)) }
      : { tone: 'success', title: t.check.confirmed(codeOf(group)) };
  };
  const withSetAside = (status: WorkStatus): WorkStatus =>
    setAside === null || status.tone === 'error'
      ? status
      : { ...status, details: [...(status.details ?? []), setAside] };
  const doneCount = groups.filter((group) => group.lines.every(resolved)).length;
  const blankItems = groups.filter((group) => group.lines.some(isBlank)).map(codeOf);
  const lockReason =
    blankItems.length > 0
      ? t.lines.blank(blankItems.join(', '))
      : lines.some((line) => needsReason(line, hasReasonOptions))
        ? t.lines.reasonRequired
        : nothingArrived
          ? t.lines.nothingReceived
          : undefined;
  const confirmsTogether =
    checkedReceipts.length > 1 && shortLines.length === 0 && lockReason === undefined;
  const openBatch = () => {
    setKeypadFor(null);
    setBatch(checkedReceipts);
  };
  const popupRowsOf = (group: ReceiptGroup): DraftLine[] => {
    if (lotTab === 'waiting') {
      return group.lines.filter((line) => !touched(line));
    }
    const rankOf = new Map(
      [...new Set([...recentIds, ...[...confirmedIds].reverse()])].map((id, at) => [id, at]),
    );
    const rank = (line: DraftLine) => rankOf.get(line.goodsIssueLineId) ?? rankOf.size;

    return group.lines.filter(touched).sort((a, b) => rank(a) - rank(b));
  };
  const checking = issue !== null && !closed && lines.length > 0;
  const showsList =
    (scanned === null || findingScan) &&
    terminalWarehouseId !== null &&
    terminalWarehouseId !== undefined;
  const confirmsFromList = showsList && checkedReceipts.length > 0;
  const editLine = (goodsIssueLineId: number) => {
    setSelectedId(goodsIssueLineId);
    setKeypadFor(goodsIssueLineId);
    if (openedGroup !== undefined) setNotice(null);
  };
  const openGroup = (group: ReceiptGroup) => {
    setNotice(null);
    setOpenedKey(group.key);
    setLotTab(group.lines.some(touched) ? 'scanned' : 'waiting');
    setSelectedId(group.lines[0]?.goodsIssueLineId ?? null);
    setKeypadFor(null);
  };
  const closeGroup = () => {
    setOpenedKey(null);
    setKeypadFor(null);
  };
  const hasOpenLines = issue !== null && !closed && receivableLinesOf(issue.lines).length > 0;

  const renderLotRows = (line: DraftLine) => {
    const done = resolved(line);
    const problem = qtyProblemOf(line);
    const short = isShort(line);
    const limit = String(line.issuedQty);
    const splitFrom =
      issue?.lines.find((each) => each.goodsIssueLineId === line.goodsIssueLineId)
        ?.splitFromLotNo ?? null;
    const undoButton = (
      <button
        type="button"
        className="shopfloor-receipt__undo"
        aria-label={t.check.undo(lotNoOf(line))}
        onClick={() => {
          undoLine(line.goodsIssueLineId);
        }}
      >
        {!placeable ? (
          <Icon name="close" size={18} />
        ) : hasReceived(line) ? (
          <PlaceMark place={placing.places.get(line.goodsIssueLineId)} />
        ) : (
          <Icon name="check" size={20} label={t.check.done} />
        )}
      </button>
    );

    return (
      <Fragment key={line.goodsIssueLineId}>
        <tr
          className="shopfloor-receipt__lot-row"
          data-selected={line.goodsIssueLineId === keypadFor}
          data-done={done}
          data-short={short}
        >
          <td>
            {done && !placeable ? undoButton : null}
            <span className="shopfloor-receipt__lot-name">
              <span data-full-lot={lotNoOf(line)} className="shopfloor-receipt__lot">
                {lotTailOf(line) ?? lotNoOf(line)}
              </span>
              <LotUnit unit={unitOf(line, lotNoOf(line))} />
            </span>
            {splitFrom === null ? null : (
              <small className="shopfloor-receipt__split" data-full-lot={splitFrom}>
                {t.issue.splitFrom(withLotUnit(splitFrom, unitOf(line, splitFrom)))}
              </small>
            )}
          </td>
          <td className="shopfloor-receipt__received">
            {touched(line) ? (
              <label className="pda-table__field">
                <input
                  id={receivedFieldId(line.goodsIssueLineId)}
                  aria-label={t.lines.receivedLabel(nameOf(line))}
                  aria-invalid={problem === null ? undefined : true}
                  inputMode="none"
                  autoComplete="off"
                  value={line.receivedQty}
                  onChange={(event) => {
                    setReceived(line.goodsIssueLineId, event.target.value);
                  }}
                  onFocus={() => {
                    editLine(line.goodsIssueLineId);
                  }}
                  onClick={() => {
                    editLine(line.goodsIssueLineId);
                  }}
                />
                <small>
                  /{formatPackQty(line.issuedQty)} {uomOf(line.uomId)}
                </small>
              </label>
            ) : (
              <span className="shopfloor-receipt__issued-qty">
                {formatPackQty(line.issuedQty)} <small>{uomOf(line.uomId)}</small>
              </span>
            )}
          </td>
          {placeable ? (
            <td className="shopfloor-receipt__mark">
              {done ? undoButton : <span aria-label={t.check.pending} />}
            </td>
          ) : null}
        </tr>
        {problem === null && !short ? null : (
          <tr className="pda-table__diff">
            <td colSpan={placeable ? 3 : 2}>
              <div className="pda-table__diff-line">
                {problem === null ? (
                  <span className="pda-table__diff-text">
                    {t.lines.short(formatPackQty(varianceOf(line)))}
                  </span>
                ) : (
                  <p className="pda-table__problem" role="alert">
                    {problem === 'overIssued'
                      ? (remainder ? t.lines.problem.overRemaining : t.lines.problem.overIssued)(
                          limit,
                        )
                      : t.lines.problem[problem]}
                  </p>
                )}
                {short && hasReasonOptions ? (
                  <div className="pda-table__diff-reason">
                    <Select
                      aria-label={t.lines.reasonLabel(nameOf(line))}
                      placeholder={t.lines.reasonPlaceholder}
                      size="md"
                      value={line.reasonCode === '' ? null : line.reasonCode}
                      onChange={(value) => {
                        setLines((current) =>
                          current.map((each) =>
                            each.goodsIssueLineId === line.goodsIssueLineId
                              ? { ...each, reasonCode: String(value) }
                              : each,
                          ),
                        );
                      }}
                      options={receiptReasons.map((each) => ({
                        value: each.code,
                        label: each.name,
                      }))}
                    />
                  </div>
                ) : null}
              </div>
            </td>
          </tr>
        )}
      </Fragment>
    );
  };

  return (
    <div
      className={[
        'shopfloor-receipt',
        checking || confirmsFromList ? 'with-bottom-action-bar' : '',
        linePad === null ? '' : 'docked-pad-open',
      ]
        .filter((name) => name !== '')
        .join(' ')}
    >
      {online || workResult.notice !== null ? null : (
        <AlertBanner variant="warning" title={t.degraded.title}>
          {t.degraded.description}
        </AlertBanner>
      )}

      <ScanZone
        field={scanField}
        label={required(t.issue.scanLabel)}
        prompt={placeable && !closed ? t.place.prompt : t.issue.scanPlaceholder}
        checking={findingScan || lookingUp ? t.issue.loading : null}
      />

      <WorkResult result={workResult} />

      {showsList ? (
        <WaitingIssueList
          warehouseId={terminalWarehouseId}
          warehouseCode={terminalWarehouse?.code ?? null}
          resumeIssueId={lastUnfinished?.goodsIssueId ?? null}
          isQueued={(goodsIssueId) => queuedReceiptsFor(pendingOf(RECEIPT_LABEL), goodsIssueId) > 0}
          confirmedOf={(goodsIssueId, issueLines) => {
            const mine = progress.saved.find(
              (each) => each.goodsIssueId === goodsIssueId && each.workerNo === workerNo,
            );
            return mine === undefined ? 0 : confirmedCountOf(mine, issueLines);
          }}
          failures={failures}
          openedOrderId={openedOrderId}
          onOpenOrder={setOpenedOrderId}
          onOpen={(entry) => {
            open(entry.issue.goodsIssueNo);
          }}
          onCancelReceipt={() => {
            workResult.clear();
            setCancellingReceipt(true);
          }}
          onScan={(code) => {
            receiveScan(code);
            scanField.focus({ preventScroll: true });
          }}
        />
      ) : null}
      {confirmsFromList ? (
        <BottomActionBar
          primary={{
            label: t.batch.submit,
            note: t.batch.scanned(checkedReceipts.length),
            disabled: sending || findingScan,
            onClick: openBatch,
          }}
        />
      ) : null}
      {batch === null ? null : (
        <BatchDialog
          receipts={batch}
          left={leftReceiptsOf(openReceipts)}
          sending={sending}
          onBack={() => {
            setBatch(null);
          }}
          onProceed={() => {
            void submitBatch(batch);
          }}
        />
      )}

      {found.isError ? (
        <FailureBanner variant="error" title={failureText(found.error, t.issue.loadFailed)} />
      ) : null}
      {lookup?.kind === 'cartNotIssued' ? (
        <AlertBanner variant="warning" title={t.issue.cartNotIssued(lookup.cartNo)} />
      ) : null}
      {scanned !== null && lookup?.kind === 'notFound' ? (
        <AlertBanner variant="error" title={t.issue.notFound(scanned)} />
      ) : null}
      {transfersUnknown ? (
        <FailureBanner variant="error" title={failureText(arrivals.error, t.issue.loadFailed)} />
      ) : null}
      {lookup?.kind === 'noneForLot' &&
      matchedTransfer === undefined &&
      !seekingTransfer &&
      !transfersUnknown ? (
        <AlertBanner variant="error" title={t.issue.noneTitle}>
          {t.issue.noneDescription}
        </AlertBanner>
      ) : null}
      {lookup?.kind === 'pick' ? (
        <IssuePicker
          lotNo={lookup.lotNo}
          candidates={lookup.candidates}
          uomOf={(uomId) => uomLabelOf(uoms.data, uomId)}
          onChoose={setChosenIssueId}
          onCancel={() => {
            dropWaitingScans();
            setScanned(null);
            scanField.focus();
          }}
        />
      ) : null}
      {cancelled ? (
        <AlertBanner variant="error" title={t.cancelled.title}>
          {t.cancelled.description}
        </AlertBanner>
      ) : null}
      {elsewhere ? (
        <AlertBanner variant="error" title={t.elsewhere.title(destinationWarehouse.warehouseCode)}>
          {managed.some((each) => each.warehouseId === destinationWarehouse.warehouseId)
            ? t.elsewhere.switch(destinationWarehouse.warehouseCode)
            : t.elsewhere.description(terminalWarehouse?.code ?? terminalWarehouse?.name ?? '')}
        </AlertBanner>
      ) : null}
      {issue !== null && !cancelled && issue.kind === null ? (
        <AlertBanner variant="error" title={t.issue.notForShopfloor}>
          {t.issue.notForShopfloorWhy}
        </AlertBanner>
      ) : null}

      {issue === null || hasOpenLines ? null : (
        <IssueFacts
          issue={issue}
          sourceCode={sourceWarehouse?.code}
          destination={destination}
          placeable={placeable}
        />
      )}
      {issue !== null && destination.isError ? (
        <AlertBanner
          variant="warning"
          title={failureText(destination.error, t.issue.destinationOffline, {
            other: t.issue.destinationUnknown,
          })}
        />
      ) : null}

      {nothingLeft && !cancelled ? (
        tracksRemaining ? (
          <AlertBanner variant="error" title={t.nothingLeft.title}>
            {t.nothingLeft.description}
          </AlertBanner>
        ) : (
          <AlertBanner variant="error" title={t.already.title}>
            {t.already.description}
          </AlertBanner>
        )
      ) : null}
      {!closed && issue !== null && queuedReceipts > 0 && !sending && loaded ? (
        <AlertBanner variant="warning" title={t.queued.title}>
          {t.queued.description}
        </AlertBanner>
      ) : null}
      {received === 'unknown' && issue !== null && !cancelled ? (
        <AlertBanner variant="warning" title={t.unverified.title}>
          {failureText(receivedError, t.unverified.description, {
            caution: t.unverified.caution,
          })}
        </AlertBanner>
      ) : null}

      {!checking ? null : (
        <>
          {focus === null ? null : (
            <WorkCard
              label={t.check.legend}
              status={withSetAside(cardStatus(focus))}
              item={{
                code: codeOf(focus),
                name: itemLabels.get(focus.itemId)?.itemName ?? '',
                place: packTextOf(groupUnitOf(focus, lotPackages), uomOf(focus.uomId)),
                pack: scannedTextOf(focus),
              }}
            >
              <QtyTotal
                progress={groupProgressOf(focus)}
                idle={focus.receivedBefore === 0 && confirmedLinesOf(focus).length === 0}
              />
            </WorkCard>
          )}
          <section
            className="shopfloor-receipt__check"
            aria-label={issue?.issue.goodsIssueNo ?? t.lines.legend}
          >
            <h2 className="shopfloor-receipt__check-title">
              <LineName line={demandLine ?? { name: t.check.title, more: '' }} />
              <span className="shopfloor-receipt__check-meta">
                {requestedOn === null ? null : <small>{t.waiting.requestedOn(requestedOn)}</small>}
                <span>{t.check.progress(doneCount, groups.length)}</span>
              </span>
            </h2>
            <div className="list-box">
              <table className="shopfloor-receipt__table shopfloor-receipt__table--items">
                <colgroup>
                  <col />
                  <col className="shopfloor-receipt__col-received" />
                  {placeable ? <col className="shopfloor-receipt__col-check" /> : null}
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">{t.check.columns.item}</th>
                    <th scope="col" className="shopfloor-receipt__num">
                      {t.check.columns.received}
                    </th>
                    {placeable ? (
                      <th scope="col" className="shopfloor-receipt__mark">
                        {t.place.column}
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {groups.map((group) => {
                    const done = group.lines.every(resolved);
                    const places = placesOf(group);

                    return (
                      <Fragment key={group.key}>
                        <tr
                          data-current={
                            group.key === focus?.key ||
                            (placeable &&
                              placing.waitingIds.some((lineId) => holdsLine(group, lineId)))
                          }
                          data-short={isShortGroup(group)}
                          data-done={done}
                        >
                          <td className="shopfloor-receipt__item">
                            <button
                              type="button"
                              className="shopfloor-receipt__open"
                              disabled={group.lines.length === 0}
                              aria-haspopup="dialog"
                              aria-label={t.check.openItem(codeOf(group))}
                              onClick={() => {
                                openGroup(group);
                              }}
                            >
                              <span className="shopfloor-receipt__code">{codeOf(group)}</span>
                              <span className="shopfloor-receipt__name">
                                {itemLabels.get(group.itemId)?.itemName ?? ''}
                              </span>
                            </button>
                          </td>
                          <td className="shopfloor-receipt__num">
                            <ProgressText progress={groupProgressOf(group)} />
                          </td>
                          {placeable ? (
                            <td className="shopfloor-receipt__mark">
                              {!done ? (
                                <span aria-label={t.check.pending} />
                              ) : places.length === 1 ? (
                                <PlaceMark place={places[0]} />
                              ) : (
                                <Icon name="check" size={20} label={t.check.done} />
                              )}
                            </td>
                          ) : null}
                        </tr>
                        {attentionLinesOf(group).map(renderLotRows)}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {lines.some((line) => qtyProblemOf(line) === 'overIssued') ? (
            <AlertBanner
              variant="warning"
              title={remainder ? t.lines.overRemainingTitle : t.lines.overIssuedTitle}
            >
              {t.lines.overIssuedGuide}
            </AlertBanner>
          ) : null}

          <BottomActionBar
            primary={
              confirmsTogether
                ? {
                    label: t.batch.submit,
                    note: t.batch.scanned(checkedReceipts.length),
                    disabled: sending || lookingUp || placing.checking,
                    onClick: openBatch,
                  }
                : {
                    label: t.submit,
                    note: splits ? t.split.lots(arrivedCount, lines.length) : undefined,
                    disabled: !ready,
                    ...(lockReason === undefined ? {} : { lockReason }),
                    onClick: () => {
                      setKeypadFor(null);
                      if (splits) {
                        setSplitOpen(true);
                        return;
                      }
                      if (placedLines.length > 0 && unplacedLines.length > 0) {
                        setUnplacedOpen(true);
                        return;
                      }
                      submitUnlessShort();
                    },
                  }
            }
          />
        </>
      )}

      {openedGroup === undefined ? null : (
        <LotPopup
          key={openedGroup.key}
          title={codeOf(openedGroup)}
          tab={lotTab}
          counts={{
            scanned: openedGroup.lines.filter(touched).length,
            waiting: openedGroup.lines.filter((line) => !touched(line)).length,
          }}
          rows={popupRowsOf(openedGroup)}
          warning={
            notice?.kind === 'again' && !openedGroup.lines.some(isBlank)
              ? t.check.again(codeOf(openedGroup))
              : null
          }
          placeable={placeable}
          renderRow={renderLotRows}
          onTab={(next) => {
            setLotTab(next);
            setNotice(null);
            setKeypadFor(null);
          }}
          onClose={closeGroup}
        />
      )}
      <UndesignatedDialog
        placing={placing}
        itemCodeOf={(itemId) => referenceLabel(itemCode(itemId))}
      />
      <UnplacedDialog
        open={unplacedOpen}
        rows={unplacedLines.map((line) => ({
          id: line.goodsIssueLineId,
          name: padHeadOf(line),
          qty: `${receivedQtyText(line)} ${uomOf(line.uomId)}`,
        }))}
        onBack={() => {
          setUnplacedOpen(false);
        }}
        onProceed={() => {
          setUnplacedOpen(false);
          submitUnlessShort();
        }}
      />

      {splitOpen ? (
        <SplitDialog
          count={arrivedCount}
          total={lines.length}
          receiving={splitRows.filter((row) => row.now > 0).map((row) => row.receiving)}
          staying={splitRows.filter((row) => row.left > 0).map((row) => row.staying)}
          toStaging={placedLines.length > 0 && unplacedLines.length > 0}
          onBack={() => {
            setSplitOpen(false);
          }}
          onProceed={() => {
            setSplitOpen(false);
            submitUnlessShort();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={shortOpen}
        title={t.shortConfirm.title}
        cancelLabel={t.shortConfirm.back}
        proceedLabel={t.shortConfirm.proceed}
        onCancel={() => {
          setShortOpen(false);
        }}
        onProceed={() => {
          setShortOpen(false);
          void submit();
        }}
      >
        <table className="shopfloor-receipt__gaps">
          <thead>
            <tr>
              <th scope="col">{t.shortConfirm.columns.item}</th>
              <th scope="col">
                {remainder ? t.shortConfirm.columns.remaining : t.shortConfirm.columns.issued}
              </th>
              <th scope="col">{t.shortConfirm.columns.received}</th>
            </tr>
          </thead>
          <tbody>
            {shortLines.map((line) => (
              <tr key={line.goodsIssueLineId}>
                <td>{padHeadOf(line)}</td>
                <td>{`${formatPackQty(line.issuedQty)} ${uomOf(line.uomId)}`}</td>
                <td>{`${receivedQtyText(line)} ${uomOf(line.uomId)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {tracksRemaining && leftInTransit ? (
          <p className="shopfloor-receipt__note">{t.shortConfirm.again}</p>
        ) : (
          <>
            <p className="shopfloor-receipt__note">{t.shortConfirm.once}</p>
            {leftInTransit ? (
              <p className="shopfloor-receipt__note">{t.shortConfirm.left}</p>
            ) : null}
          </>
        )}
      </ConfirmDialog>

      {linePad === null ? null : (
        <DockedNumberPad
          head={padHeadOf(linePad.line)}
          fieldId={receivedFieldId(linePad.line.goodsIssueLineId)}
          value={linePad.line.receivedQty}
          onChange={(value) => {
            setReceived(linePad.line.goodsIssueLineId, value);
          }}
          onClose={() => {
            setKeypadFor(null);
          }}
          allowDecimal
          replaceOnFirstKey
        />
      )}
    </div>
  );
};

const packTextOf = (unit: PackageUnit | null, uom: string): string | null =>
  unit === null
    ? null
    : messages.materialPicking.card.pack(unit.unitName, formatPackQty(unit.qtyPerPackage), uom);

const IssueFacts = ({
  issue,
  sourceCode,
  destination,
  placeable,
}: {
  issue: ScannedIssue;
  sourceCode: string | undefined;
  destination: ReturnType<typeof useLocation>;
  placeable: boolean;
}) => {
  return (
    <section className="shopfloor-receipt__issue" aria-label={issue.issue.goodsIssueNo}>
      <p className="shopfloor-receipt__issue-no">
        {issue.issue.goodsIssueNo}
        {issue.kind === null ? null : (
          <span>
            {issue.kind === 'REPLENISHMENT' ? t.issue.kindReplenishment : t.issue.kindWorkOrder}
          </span>
        )}
      </p>
      {issue.workOrderNo !== undefined && issue.kind === 'WORK_ORDER' ? (
        <p className="shopfloor-receipt__issue-main">{t.issue.workOrder(issue.workOrderNo)}</p>
      ) : null}
      {issue.kind === 'WORK_ORDER' && issue.destinationLocationId === null ? (
        <p>{t.issue.workOrderReceipt}</p>
      ) : null}
      {issue.issueRequestNo === null ? null : (
        <p className="shopfloor-receipt__issue-main">{t.issue.requestNo(issue.issueRequestNo)}</p>
      )}
      <p className="shopfloor-receipt__issue-facts">
        {sourceCode === undefined ? null : <span>{t.issue.from(sourceCode)}</span>}
        {destination.data === undefined || placeable ? null : (
          <span>
            {t.issue.destination(
              issue.kind === 'REPLENISHMENT'
                ? destinationName(destination.data)
                : locationNameOrCode(destination.data),
            )}
          </span>
        )}
        <span>{t.issue.issuedAt(plantShortDateTime(issue.issue.issuedAt))}</span>
      </p>
      {issue.lines.length === 0 ? <p>{t.issue.empty}</p> : null}
    </section>
  );
};

const IssuePicker = ({
  lotNo,
  candidates,
  uomOf,
  onChoose,
  onCancel,
}: {
  lotNo: string;
  candidates: IssueCandidate[];
  uomOf: (uomId: number | null) => string;
  onChoose: (goodsIssueId: number) => void;
  onCancel: () => void;
}) => (
  <section className="shopfloor-receipt__pick" aria-label={t.issue.pick.title(candidates.length)}>
    <strong className="shopfloor-receipt__pick-title">
      {t.issue.pick.title(candidates.length)}
    </strong>
    <p data-full-lot={lotNo} className="shopfloor-receipt__pick-lot">
      {lotNo}
    </p>
    <p className="shopfloor-receipt__note">{t.issue.pick.description}</p>
    <ul className="list-box list-box--rows">
      {candidates.map((each, index) => (
        <li key={each.issue.goodsIssueId}>
          <CandidateCard
            candidate={each}
            oldest={index === 0}
            uom={uomOf(each.uomId)}
            onChoose={onChoose}
          />
        </li>
      ))}
    </ul>
    <Button variant="text" size="xl" onClick={onCancel}>
      {t.issue.pick.cancel}
    </Button>
  </section>
);

const CandidateCard = ({
  candidate,
  oldest,
  uom,
  onChoose,
}: {
  candidate: IssueCandidate;
  oldest: boolean;
  uom: string;
  onChoose: (goodsIssueId: number) => void;
}) => {
  const { issue } = candidate;
  const destination = useLocation(
    issue.destinationTypeCode === 'LOCATION' ? (issue.destinationId ?? null) : null,
  );

  return (
    <ChoiceCard
      icon="local_shipping"
      title={issue.goodsIssueNo}
      onClick={() => {
        onChoose(issue.goodsIssueId);
      }}
    >
      {oldest ? <span className="shopfloor-receipt__oldest">{t.issue.pick.oldest}</span> : null}
      <span>{t.issue.pick.issuedAt(plantShortDateTime(issue.issuedAt))}</span>
      <strong>{t.issue.pick.lotQty(`${String(candidate.lotQty)} ${uom}`.trim())}</strong>
      <span>
        {destination.data === undefined
          ? t.issue.pick.lines(candidate.lineCount)
          : `${t.issue.destination(locationNameOrCode(destination.data))} · ${t.issue.pick.lines(candidate.lineCount)}`}
      </span>
    </ChoiceCard>
  );
};
