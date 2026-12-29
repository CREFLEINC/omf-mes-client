import { AlertBanner, Icon, Select } from '@crefle/web-ui';
import { isMaterialItemType, materialUnitOf, type MaterialUnit } from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ChoiceCard } from '../../patterns/choice-card';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useCodeValues } from '../../patterns/code-values';
import { useLotNos } from '../../patterns/lot-nos';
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
import { signal } from '../../patterns/scan-feedback';
import { ScanReplaceDialog } from '../../patterns/scan-replace-dialog';
import { ScanZone } from '../../patterns/scan-zone';
import { FitName } from '../../patterns/fit-name';
import { useScanField, type ScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useTerminalWarehouse } from '../../patterns/terminal-warehouse';
import { useTerminalWarehouseScope } from '../../patterns/this-terminal';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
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
import { formatPackQty } from '../../patterns/package-qty';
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
  useScannedGoodsIssue,
  waitingIssueKeys,
  type IssueCandidate,
  type ScannedIssue,
} from './queries';
import { parseScannedCode } from './qr-payload';
import {
  RECEIPT_LABEL,
  blankLineNumbers,
  bundleLinesOf,
  canConfirm,
  hasReceived,
  isBlank,
  isPartlyReceived,
  isShort,
  knowsRemaining,
  needsReason,
  qtyProblemOf,
  putawayCountOf,
  queuedReceiptsFor,
  receivableLinesOf,
  receivedQtyText,
  receivedTotalText,
  receivesNothing,
  shortLinesOf,
  staysInTransit,
  toDraftLines,
  toReceiptDraft,
  varianceOf,
  type DraftLine,
} from './receipt';
import { ReceiptCancelPanel } from './receipt-cancel-panel';
import { PlaceBandView, PlaceMark, UndesignatedDialog, UnplacedDialog } from './place-parts';
import { placeRefusalOf } from './placing';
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

  const { dismissRejected, enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const { worker } = useWorkerSession();
  const queryClient = useQueryClient();

  const [scanned, setScanned] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [rejected, setRejected] = useState(false);
  const workResult = useWorkResult();
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);
  const [confirmedIds, setConfirmedIds] = useState<ReadonlySet<number>>(new Set());
  const [editedIds, setEditedIds] = useState<ReadonlySet<number>>(new Set());
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{
    kind: 'ok' | 'again';
    lineIds: number[];
    bundle: boolean;
  } | null>(null);
  const [replaceWith, setReplaceWith] = useState<string | null>(null);
  const touched = (line: DraftLine): boolean =>
    confirmedIds.has(line.goodsIssueLineId) || editedIds.has(line.goodsIssueLineId);
  const resolved = (line: DraftLine): boolean => touched(line) && !isBlank(line);

  const [chosenIssueId, setChosenIssueId] = useState<number | null>(null);
  const terminalWarehouseId = useTerminalWarehouseScope();
  const takesTransfers =
    receivesTransfersWithIssues(useTerminalWarehouse()?.typeCode) &&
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
  } | null>(null);
  const [cancellingReceipt, setCancellingReceipt] = useState(false);
  const found = useScannedGoodsIssue(scanned, chosenIssueId);
  const lookup = found.data ?? null;
  const lotWithoutIssue = lookup?.kind === 'noneForLot' ? lookup.lotId : null;
  const matchedTransfer =
    lotWithoutIssue === null ? undefined : transferWithLot(waitingArrivals, lotWithoutIssue);
  const seekingTransfer = lotWithoutIssue !== null && takesTransfers && arrivals.isPending;
  const transfersUnknown = lotWithoutIssue !== null && takesTransfers && arrivals.isError;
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
  const closed = nothingLeft || cancelled;

  const lotNo = useLotNos((issue?.lines ?? []).map((line) => line.lotId));
  const reasons = useCodeValues(VARIANCE_REASON);
  const hasReasonOptions = reasons.isPending || (reasons.data ?? []).length > 0;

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
  const askReplace = (value: string) => {
    setReplaceWith(value);
    signal('warn');
  };
  const placing = usePlacing({
    warehouseId: placeWarehouseId,
    lines,
    onUnknownCode: askReplace,
  });
  const resetPlacing = placing.reset;

  const ready =
    canConfirm(
      issue?.issue ?? null,
      lines,
      worker !== null,
      nothingLeft || received === 'checking',
      queuedReceipts,
      hasReasonOptions,
      remainder,
    ) &&
    issue !== null &&
    receivable(issue) &&
    !placing.checking &&
    lines.every((line) => resolved(line));

  useEffect(() => {
    if (issue === null) {
      return;
    }

    const openLines = receivableLinesOf(issue.lines);
    setLines(toDraftLines(issue.lines));

    const code = scanned === null ? null : parseScannedCode(scanned);
    const bundle = scannedLotId === null && code?.kind === 'issueBundle';
    const opener = openLines.find((line) =>
      scannedLotId !== null
        ? line.lotId === scannedLotId
        : code?.kind === 'issueLine' && line.goodsIssueLineId === code.goodsIssueLineId,
    );
    const opened = bundle
      ? bundleLinesOf(openLines, code.goodsIssueLineId)
      : opener === undefined
        ? []
        : [opener];
    const openedIds = opened.map((line) => line.goodsIssueLineId);
    setConfirmedIds(new Set(openedIds));
    setEditedIds(new Set());
    setCurrentId(openedIds[0] ?? null);
    setSelectedId(null);
    setNotice(openedIds.length === 0 ? null : { kind: 'ok', lineIds: openedIds, bundle });
    resetPlacing(openedIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 전표가 바뀔 때만 다시 만든다
  }, [issue]);

  const itemCode = useItemCodes((issue?.lines ?? []).map((line) => line.itemId));
  const itemLabels = useItemLabels((issue?.lines ?? []).map((line) => line.itemId));

  const online = useOnlineStatus();

  const [scanSeq, setScanSeq] = useState(0);
  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  const [shortOpen, setShortOpen] = useState(false);
  const [unplacedOpen, setUnplacedOpen] = useState(false);
  const warehouseFacts = useWarehouseFacts();

  const open = (value: string) => {
    setScanned(value);
    setChosenIssueId(null);
    setScanSeq((seq) => seq + 1);
    setSaveFailed(false);
    setNotice(null);
    setKeypadFor(null);
    workResult.clear();
  };

  const linesOfCode = (value: string): { matched: DraftLine[]; bundle: boolean } => {
    const code = parseScannedCode(value);

    if (code.kind === 'issueBundle') {
      return { matched: bundleLinesOf(lines, code.goodsIssueLineId), bundle: true };
    }

    const line = lines.find((each) => {
      if (code.kind === 'issueLine') return each.goodsIssueLineId === code.goodsIssueLineId;
      const no = lotNo(each.lotId);
      return no.kind === 'named' && no.label === value;
    });

    return { matched: line === undefined ? [] : [line], bundle: false };
  };

  const confirmLines = (matched: DraftLine[], bundle: boolean) => {
    const lineIds = matched.map((line) => line.goodsIssueLineId);
    const waitingAgain = placing.addLots(lineIds);
    const again = placeable ? waitingAgain : lineIds.every((id) => confirmedIds.has(id));

    setConfirmedIds((current) => new Set([...current, ...lineIds]));
    setCurrentId(lineIds[0] ?? null);
    setNotice({ kind: again ? 'again' : 'ok', lineIds, bundle });
    signal(again || matched.some(isBlank) ? 'warn' : 'confirm');
  };

  const scanField = useScanField({
    onScan: (raw) => {
      const value = raw.trim();

      if (placing.checking || placing.asked !== null) {
        signal('reject');
        return;
      }

      if (issue !== null && !closed) {
        const { matched, bundle } = linesOfCode(value);

        if (matched.length > 0) {
          confirmLines(matched, bundle);
          return;
        }

        if (value === issue.issue.goodsIssueNo) return;

        if (placeable && parseScannedCode(value).kind === 'issueNo') {
          void placing.scanPlace(value);
          return;
        }

        askReplace(value);
        return;
      }

      open(value);
    },
  });

  const replaceField: ScanField = {
    ...scanField,
    pending: replaceWith,
    applied: scanned,
    acceptPending: () => {
      const next = replaceWith;
      setReplaceWith(null);
      if (next !== null) open(next);
    },
    dismissPending: () => {
      setReplaceWith(null);
    },
  };

  const scanMissed =
    scanned !== null &&
    found.isSuccess &&
    (found.data.kind === 'notFound' ||
      (found.data.kind === 'noneForLot' && matchedTransfer === undefined && !seekingTransfer));

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  useEffect(() => {
    if (matchedTransfer === undefined || lotWithoutIssue === null) return;

    signal('confirm');
    setArriving({ found: matchedTransfer, firstLotId: lotWithoutIssue });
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
      signal(cancelled ? 'reject' : scanFoundKind === 'issue' ? 'confirm' : 'warn');
    }
  }, [cancelled, scanFoundKind, scanSeq]);

  const dropIssue = () => {
    setScanned(null);
    setChosenIssueId(null);
    setLines([]);
    setKeypadFor(null);
    setNotice(null);
    resetPlacing();
  };
  // 이미 입고된 전표는 받을 수 없어 지울 작업이 없다 — 나갈 때 확인 창을 띄우지 않는다(omf-all-around#500).
  const unsaved = !rejected && !closed && lines.some(touched);
  useBackStep((issue !== null || lookup?.kind === 'pick') && !unsaved, dropIssue);
  const unsavedGuard = useUnsavedGuard(unsaved, dropIssue);
  useBackStep(cancellingReceipt, () => {
    setCancellingReceipt(false);
  });

  const setReceived = (goodsIssueLineId: number, value: string) => {
    setLines((current) =>
      current.map((each) =>
        each.goodsIssueLineId === goodsIssueLineId ? { ...each, receivedQty: value } : each,
      ),
    );
    setEditedIds((current) => new Set([...current, goodsIssueLineId]));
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
  const putLines = placeable ? lines.filter(hasReceived) : [];
  const placedLines = putLines.filter((line) => placing.places.has(line.goodsIssueLineId));
  const unplacedLines = putLines.filter((line) => !placing.places.has(line.goodsIssueLineId));
  const sourceWarehouse =
    issue === null ? undefined : warehouseFacts(issue.issue.sourceWarehouseId);
  const destinationWarehouseId = (
    issue?.issue.destinationWarehouse as GoodsIssueDestination | null | undefined
  )?.warehouseId;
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
    setSaveFailed(false);

    try {
      const draft = toReceiptDraft(
        issue.issue,
        issue.workOrderId,
        issue.destinationLocationId,
        lines,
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
        rejection === undefined ? null : placeRefusalOf(rejection.error, lines, placing.places);

      if (rejection !== undefined && refusal !== null) {
        await dismissRejected(rejection.entry.id).catch(() => undefined);
        placing.takeRefusal(refusal);
        return;
      }

      if (rejection !== undefined || isRejected(draft.idempotencyKey)) {
        setRejected(true);
        playErrorTone();
        return;
      }

      const waiting = result === null || result.remaining.some(mine);

      const what = workedItemsText(
        lines
          .filter((line) => Number(line.receivedQty) > 0)
          .map((line) => ({
            itemId: line.itemId,
            itemCode: itemLabels.get(line.itemId)?.itemCode ?? '',
            qty: Number(line.receivedQty),
            uom: uomOf(line.uomId),
          })),
      );
      const hasPutaway = putawayCountOf(result?.responses.get(draft.idempotencyKey)) > 0;
      const done =
        placedLines.length === 0
          ? { title: hasPutaway ? wr.staged(what) : wr.received(what) }
          : unplacedLines.length === 0
            ? { title: wr.stored(what) }
            : {
                title: wr.received(what),
                body: t.place.split(placedLines.length, unplacedLines.length),
              };

      queryClient.removeQueries({ queryKey: waitingIssueKeys.all });
      restart();
      workResult.show(waiting ? waitingNotice(what) : { tone: 'done', ...done });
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
        <RejectedNotice title={t.rejected.title} />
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

  const doneCount = lines.filter((line) => resolved(line)).length;
  const noticeLines =
    notice === null ? [] : lines.filter((line) => notice.lineIds.includes(line.goodsIssueLineId));
  const noticeLine = noticeLines[0];
  const noticeTitle = (line: DraftLine): string => {
    if (notice?.kind === 'again') return t.check.again(itemCodeOf(line));

    return notice?.bundle === true
      ? t.check.confirmedBundle(
          itemCodeOf(line),
          noticeLines.length,
          `${receivedTotalText(noticeLines)} ${uomOf(line.uomId)}`.trim(),
        )
      : t.check.confirmed(itemCodeOf(line), `${line.receivedQty} ${uomOf(line.uomId)}`.trim());
  };
  const blankNumbers = blankLineNumbers(lines);
  const checking = issue !== null && !closed && lines.length > 0;
  const editLine = (goodsIssueLineId: number) => {
    setSelectedId(goodsIssueLineId);
    setKeypadFor(goodsIssueLineId);
  };

  return (
    <div
      className={[
        'shopfloor-receipt',
        checking ? 'with-bottom-action-bar' : '',
        linePad === null ? '' : 'docked-pad-open',
      ]
        .filter((name) => name !== '')
        .join(' ')}
    >
      {online ? null : (
        <AlertBanner variant="warning" title={t.degraded.title}>
          {t.degraded.description}
        </AlertBanner>
      )}

      <ScanZone
        field={scanField}
        label={required(t.issue.scanLabel)}
        prompt={placeable && !closed ? t.place.prompt : t.issue.scanPlaceholder}
      />

      <WorkResult result={workResult} />

      {scanned === null && terminalWarehouseId !== null && terminalWarehouseId !== undefined ? (
        <WaitingIssueList
          warehouseId={terminalWarehouseId}
          isQueued={(goodsIssueId) => queuedReceiptsFor(pendingOf(RECEIPT_LABEL), goodsIssueId) > 0}
          arrivals={takesTransfers ? arrivals : null}
          transfers={takesTransfers ? waitingArrivals : []}
          warehouseCodeOf={(warehouseId) => warehouseFacts(warehouseId)?.code}
          onOpen={(entry) => {
            if (entry.kind === 'issue') open(entry.issue.goodsIssueNo);
            else {
              workResult.clear();
              setArriving({ found: entry.found, firstLotId: null });
            }
          }}
          onCancelReceipt={() => {
            workResult.clear();
            setCancellingReceipt(true);
          }}
        />
      ) : null}

      {placeable && checking ? (
        <PlaceBandView
          placing={placing}
          lines={lines}
          itemCodeOf={(itemId) => referenceLabel(itemCode(itemId))}
          uomOf={uomOf}
        />
      ) : null}
      {placeable ||
      notice === null ||
      noticeLine === undefined ||
      noticeLines.some(isBlank) ||
      closed ? null : (
        <AlertBanner
          variant={notice.kind === 'ok' ? 'success' : 'info'}
          title={noticeTitle(noticeLine)}
          onDismiss={() => {
            setNotice(null);
          }}
          dismissLabel={t.check.close}
        />
      )}

      {scanned !== null && (found.isPending || seekingTransfer) ? (
        <p role="status">{t.issue.loading}</p>
      ) : null}
      {found.isError ? (
        <FailureBanner variant="error" title={failureText(found.error, t.issue.loadFailed)} />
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
      {issue !== null && !cancelled && issue.kind === null ? (
        <AlertBanner variant="error" title={t.issue.notForShopfloor}>
          {t.issue.notForShopfloorWhy}
        </AlertBanner>
      ) : null}

      {issue === null ? null : (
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
            <p className="shopfloor-receipt__issue-main">
              {t.issue.requestNo(issue.issueRequestNo)}
            </p>
          )}
          {remainder && !closed ? (
            <p className="shopfloor-receipt__remainder">{t.issue.remainder}</p>
          ) : null}
          <p className="shopfloor-receipt__issue-facts">
            {sourceWarehouse === undefined ? null : (
              <span>{t.issue.from(sourceWarehouse.code)}</span>
            )}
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
          {destination.isError ? (
            <p className="shopfloor-receipt__note">
              {failureText(destination.error, t.issue.destinationOffline, {
                other: t.issue.destinationUnknown,
              })}
            </p>
          ) : null}
          {issue.lines.length === 0 ? <p>{t.issue.empty}</p> : null}
        </section>
      )}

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
      {!closed && issue !== null && queuedReceipts > 0 && loaded ? (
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
          <section className="shopfloor-receipt__check" aria-label={t.check.legend}>
            <h2 className="shopfloor-receipt__check-title">
              {t.check.progress(doneCount, lines.length)}
            </h2>
            <div className="list-box">
              <table
                className={
                  placeable
                    ? 'shopfloor-receipt__table shopfloor-receipt__table--place'
                    : 'shopfloor-receipt__table'
                }
                style={rowNumberStyle(lines.length)}
              >
                <colgroup>
                  <col className="shopfloor-receipt__col-no" />
                  <col />
                  <col className="shopfloor-receipt__col-issued" />
                  <col className="shopfloor-receipt__col-field" />
                  <col className="shopfloor-receipt__col-check" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="shopfloor-receipt__no">
                      {t.check.columns.no}
                    </th>
                    <th scope="col">{t.check.columns.item}</th>
                    <th scope="col" className="shopfloor-receipt__num">
                      {remainder ? t.check.columns.remaining : t.check.columns.issued}
                    </th>
                    <th scope="col" className="shopfloor-receipt__num">
                      {t.check.columns.received}
                    </th>
                    <th scope="col" className="shopfloor-receipt__mark">
                      {placeable ? t.place.column : t.check.columns.check}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, index) => {
                    const done = resolved(line);
                    const label = itemLabels.get(line.itemId);
                    const problem = qtyProblemOf(line);
                    const short = isShort(line);
                    const limit = String(line.issuedQty);
                    const splitFrom =
                      issue.lines.find((each) => each.goodsIssueLineId === line.goodsIssueLineId)
                        ?.splitFromLotNo ?? null;

                    return (
                      <Fragment key={line.goodsIssueLineId}>
                        <tr
                          data-current={
                            placeable
                              ? placing.waitingIds.includes(line.goodsIssueLineId)
                              : line.goodsIssueLineId === currentId
                          }
                          data-selected={line.goodsIssueLineId === selectedId}
                          data-done={done}
                        >
                          <td className="shopfloor-receipt__no">{index + 1}</td>
                          <td className="shopfloor-receipt__item">
                            <button
                              type="button"
                              className="shopfloor-receipt__open"
                              aria-label={t.check.open(nameOf(line))}
                              onClick={() => {
                                editLine(line.goodsIssueLineId);
                                document
                                  .getElementById(receivedFieldId(line.goodsIssueLineId))
                                  ?.focus();
                              }}
                            >
                              <span className="shopfloor-receipt__code">{itemCodeOf(line)}</span>
                              {lotTailOf(line) === null ? null : (
                                <>
                                  <span
                                    data-full-lot={lotNoOf(line)}
                                    className="shopfloor-receipt__lot"
                                  >
                                    {lotTailOf(line)}
                                  </span>
                                  <LotUnit unit={unitOf(line, lotNoOf(line))} />
                                </>
                              )}
                              {label === undefined ? null : (
                                <FitName
                                  className="shopfloor-receipt__name"
                                  text={label.itemName}
                                  min={9}
                                  lines={1}
                                />
                              )}
                            </button>
                          </td>
                          <td className="shopfloor-receipt__num">
                            {formatPackQty(line.issuedQty)}
                            <small>{uomOf(line.uomId)}</small>
                          </td>
                          <td className="shopfloor-receipt__received">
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
                            </label>
                          </td>
                          <td className="shopfloor-receipt__mark">
                            {done && placeable && hasReceived(line) ? (
                              <PlaceMark place={placing.places.get(line.goodsIssueLineId)} />
                            ) : done ? (
                              <Icon name="check_circle" size={22} label={t.check.done} />
                            ) : (
                              <span aria-label={t.check.pending}>-</span>
                            )}
                          </td>
                        </tr>
                        {splitFrom === null ? null : (
                          <tr className="pda-table__note">
                            <td />
                            <td colSpan={4} data-full-lot={splitFrom}>
                              {t.issue.splitFrom(withLotUnit(splitFrom, unitOf(line, splitFrom)))}
                            </td>
                          </tr>
                        )}
                        {problem === null && !short ? null : (
                          <tr className="pda-table__diff">
                            <td />
                            <td colSpan={4}>
                              <div className="pda-table__diff-line">
                                {problem === null ? (
                                  <span className="pda-table__diff-text">
                                    {t.lines.short(String(varianceOf(line)))}
                                  </span>
                                ) : (
                                  <p className="pda-table__problem" role="alert">
                                    {problem === 'overIssued'
                                      ? (remainder
                                          ? t.lines.problem.overRemaining
                                          : t.lines.problem.overIssued)(limit)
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
                                      options={(reasons.data ?? []).map((each) => ({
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
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {saveFailed ? (
            <AlertBanner variant="error" title={t.saveFailed.title}>
              {t.saveFailed.description}
            </AlertBanner>
          ) : null}
          {blankNumbers.length > 0 ? (
            <p className="shopfloor-receipt__note">{t.lines.blank(blankNumbers.join(', '))}</p>
          ) : null}
          {lines.some((line) => needsReason(line, hasReasonOptions)) ? (
            <p className="shopfloor-receipt__note">{t.lines.reasonRequired}</p>
          ) : null}
          {remainder && receivesNothing(lines) ? (
            <p className="shopfloor-receipt__note">{t.lines.nothingReceived}</p>
          ) : null}
          {lines.some((line) => qtyProblemOf(line) === 'overIssued') ? (
            <AlertBanner
              variant="warning"
              title={remainder ? t.lines.overRemainingTitle : t.lines.overIssuedTitle}
            >
              {t.lines.overIssuedGuide}
            </AlertBanner>
          ) : null}

          <BottomActionBar
            primary={{
              label: t.submit,
              disabled: !ready,
              onClick: () => {
                setKeypadFor(null);
                if (placedLines.length > 0 && unplacedLines.length > 0) {
                  setUnplacedOpen(true);
                  return;
                }
                submitUnlessShort();
              },
            }}
          />
        </>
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

      <ScanReplaceDialog field={replaceField} />
      {unsavedGuard}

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
