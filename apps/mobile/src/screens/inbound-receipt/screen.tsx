import { AlertBanner, Icon, IconButton } from '@crefle/web-ui';
import type {
  ApiError,
  InboundLot,
  InboundLotDetail,
  InboundLotMaterialLot,
  InboundLotReceiveResult,
} from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { playErrorTone } from '../../patterns/error-tone';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { currentPlantId } from '../../patterns/plant';
import { poOverQty, receivingOverQty } from '../../patterns/po-over';
import { ApiRequestError, toApiError } from '../../patterns/request';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { useScanField } from '../../patterns/use-scan-field';
import { useWorkerSession } from '../../patterns/worker-session';
import { boardOf, lotCountOf } from './board';
import { closeEach, retryableOf, type CloseFailure, type CloseProgress } from './close-all';
import { CloseProgressDialog, CloseResultDialog } from './close-all-dialogs';
import { ExpectedOrders } from './expected-orders';
import { ItemLots, ItemLotsPending } from './item-lots';
import { LastScan } from './last-scan';
import { qtyText } from './lot-format';
import {
  closeReceipt,
  inboundLotKeys,
  readInboundLot,
  lookupLabel,
  receiveLot,
  saveSupplierLotNo,
  unregisterLots,
  useClosableLots,
  useInboundLotDetails,
  useReopenableLots,
} from './queries';
import {
  RECEIVE_LABEL,
  applyReceive,
  hasErrorCode,
  isReceiving,
  pendingCountFor,
  queuedLotNoOf,
  registeredInOf,
  fullyReceivedOrderOf,
  rejectionCodeOf,
  registeredLotIdOf,
  serverMessageOf,
  toReceiveDraft,
  type ScanLine,
} from './receipt';
import { ReceiptTally } from './receipt-tally';
import { ReceiveConfirm } from './receive-confirm';
import {
  candidateOfLabel,
  type ReceiveCandidate,
  type ReceiveEntry,
  type ReceiveFields,
} from './receive-entry';
import { isStateLocked, isVersionConflict } from './reopen';
import { ReopenDialog } from './reopen-dialog';
import { useTodayCards } from './today-cards';
import { SupplierLotSheet } from './supplier-lot-sheet';
import './screen.css';

const t = messages.inboundReceipt;

let lineSeq = 0;
const nextLineId = (): string => {
  lineSeq += 1;

  return `line-${String(lineSeq)}`;
};

interface Tracked {
  key: string;
  lotNo: string;
}

const failureOf = (error: ApiError): string =>
  isVersionConflict(error)
    ? t.failures.conflict
    : isStateLocked(error)
      ? t.failures.stateLocked
      : t.failures.failed;

export const InboundReceiptScreen = () => {
  useScreenTitle(t.title);
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const failureText = useLoadFailure();
  const outbox = useOutbox();
  const { worker } = useWorkerSession();
  const workerNo = worker?.workerNo ?? null;

  const plantId = currentPlantId();
  const closable = useClosableLots(plantId);
  const reopenable = useReopenableLots(plantId);

  const [cards, setCards, carriedIds] = useTodayCards();
  const [doneOpen, setDoneOpen] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null);
  const [expectedOpen, setExpectedOpen] = useState(false);
  const lastOkId = useRef<number | null>(null);
  const [line, setLine] = useState<ScanLine | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [reopening, setReopening] = useState<InboundLot | null>(null);
  const [tracked, setTracked] = useState<Tracked[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [closing, setClosing] = useState<
    { kind: 'all' } | { kind: 'one'; detail: InboundLotDetail } | null
  >(null);
  const [closeProgress, setCloseProgress] = useState<CloseProgress | null>(null);
  const [closeResult, setCloseResult] = useState<{
    closedCount: number;
    failures: CloseFailure[];
  } | null>(null);
  const [unregistering, setUnregistering] = useState<{
    detail: InboundLotDetail;
    lot: InboundLotMaterialLot;
  } | null>(null);
  const [sheet, setSheet] = useState<{
    detail: InboundLotDetail;
    lot: InboundLotMaterialLot;
  } | null>(null);
  const [sheetSaving, setSheetSaving] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<ReceiveCandidate | null>(null);
  const confirmingRef = useRef<ReceiveCandidate | null>(null);
  const [confirmWarning, setConfirmWarning] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [padOpen, setPadOpen] = useState(false);

  const cardIds = cards.map((card) => card.inboundLotId);
  const details = useInboundLotDetails(
    viewId === null || cardIds.includes(viewId) ? cardIds : [...cardIds, viewId],
  );
  const pending = outbox.loaded ? outbox.pendingOf(RECEIVE_LABEL) : [];
  const detailOf = (inboundLotId: number): InboundLotDetail | undefined =>
    details.get(inboundLotId)?.data;
  const loadedDetails = [...details.values()].flatMap((each) =>
    each.data === undefined ? [] : [each.data],
  );
  const board = boardOf({
    cardIds,
    carriedIds,
    details: loadedDetails,
    closable: closable.data ?? [],
    reopenable: reopenable.data ?? [],
  });
  const overItems = board.mine.filter((lot) => receivingOverQty(lot) > 0).length;
  const viewed = viewId === null ? undefined : detailOf(viewId);
  const viewedHere = viewId !== null && !board.others.some((lot) => lot.inboundLotId === viewId);
  const closingOver =
    closing === null || closing.kind === 'all' ? 0 : receivingOverQty(closing.detail);

  const refreshLists = (): void => {
    void queryClient.invalidateQueries({ queryKey: inboundLotKeys.lists });
  };

  const leaveView = (): void => {
    if (viewed !== undefined && !isReceiving(viewed)) refreshLists();
    setViewId(null);
  };

  useBackStep(viewId !== null, leaveView);
  useBackStep(expectedOpen, () => {
    setExpectedOpen(false);
  });

  const closeConfirm = (): void => {
    confirmingRef.current = null;
    setConfirming(null);
    setConfirmWarning(null);
    setPadOpen(false);
  };

  useBackStep(confirming !== null && !registering, closeConfirm);

  const pairPendingOf = (detail: InboundLotDetail): number =>
    pendingCountFor(pending, { itemCode: detail.itemCode, supplierCode: detail.supplierCode });

  const pushLine = (next: ScanLine): void => {
    setLine(next);
    setExpectedOpen(false);
    setNotice(null);
    setFailure(null);
  };

  const showNotice = (text: string): void => {
    setNotice(text);
    setLine(null);
    setFailure(null);
  };

  const showFailure = (error: ApiError): void => {
    playErrorTone();
    setFailure(failureOf(error));
    setNotice(null);
    setLine(null);
  };

  const dismiss = (
    <IconButton
      className="receive__dismiss"
      icon="close"
      size="sm"
      aria-label={t.scan.dismiss}
      onClick={() => {
        setNotice(null);
      }}
    />
  );

  const openItem = (inboundLotId: number): void => {
    setNotice(null);
    setFailure(null);
    setViewId(inboundLotId);
  };

  const refreshCard = (inboundLotId: number): void => {
    void queryClient.invalidateQueries({ queryKey: inboundLotKeys.detail(inboundLotId) });
  };

  const apply = (
    result: InboundLotReceiveResult,
    lotNo: string,
    queued = false,
    entry: ReceiveEntry | null = null,
  ): void => {
    setCards((previous) => applyReceive(previous, result));

    for (const lot of result.inboundLots) {
      refreshCard(lot.inboundLotId);

      if (lot.autoClosedInboundLotNo !== null) {
        const closed = cards.find((card) => card.inboundLotNo === lot.autoClosedInboundLotNo);
        if (closed !== undefined) refreshCard(closed.inboundLotId);
        refreshLists();
      }
    }

    const first = result.inboundLots[0];

    if (first === undefined || queued) return;

    const newItem = lastOkId.current !== null && lastOkId.current !== first.inboundLotId;
    const lot = first.lots.find((each) => each.lotNo === lotNo) ?? null;
    lastOkId.current = first.inboundLotId;
    const overQty = poOverQty(first.receivedQty, first.openPoQty);

    signal(newItem || overQty > 0 ? 'warn' : 'confirm');
    setViewId(null);
    setDoneOpen(false);
    pushLine({
      kind: 'ok',
      id: nextLineId(),
      lotNo,
      inboundLotId: first.inboundLotId,
      lotId: lot?.lotId ?? null,
      qty: lot?.lotQty ?? null,
      boxCount: lot?.boxCount ?? entry?.boxCount ?? null,
      labelShort: entry?.short ?? null,
      labelOver: entry?.over ?? null,
      autoClosed: result.inboundLots.some((each) => each.autoClosedInboundLotNo !== null),
      overQty,
    });
  };

  const duplicate = (lotNo: string, inboundLotId: number): void => {
    const detail = detailOf(inboundLotId);

    signal('warn');
    setViewId(null);
    setDoneOpen(detail !== undefined && !isReceiving(detail));
    pushLine({ kind: 'duplicate', id: nextLineId(), lotNo, inboundLotId });
  };

  const rejectLineOf = (lotNo: string, error: ApiError): ScanLine => {
    const code = rejectionCodeOf(error);
    const base = { kind: 'reject' as const, id: nextLineId(), lotNo };

    if (code === 'VOIDED') {
      return { ...base, reason: t.reject.voided, body: null };
    }
    if (code === 'ALREADY_RECEIVED') {
      const where = registeredInOf(loadedDetails, lotNo, error);

      return {
        ...base,
        reason: t.reject.alreadyReceived,
        body: where === null ? null : t.reject.alreadyReceivedIn(where.receiving),
      };
    }
    if (code === 'NOT_MATERIAL_LOT') {
      return { ...base, reason: t.reject.notMaterialLot, body: null };
    }
    if (code === 'PURCHASE_ORDER_FULLY_RECEIVED') {
      const purchaseOrderNo = fullyReceivedOrderOf(error);

      return {
        ...base,
        reason: t.reject.poFullyReceived,
        body: purchaseOrderNo === null ? null : t.reject.poFullyReceivedIn(purchaseOrderNo),
      };
    }

    return { ...base, reason: t.reject.refused, body: serverMessageOf(error) ?? t.reject.failed };
  };

  const reject = (lotNo: string, cause: unknown): void => {
    const error = toApiError(cause);
    const known =
      rejectionCodeOf(error) === 'ALREADY_RECEIVED'
        ? registeredLotIdOf(loadedDetails, lotNo)
        : null;

    if (known !== null) {
      duplicate(lotNo, known);

      return;
    }
    playErrorTone();
    setViewId(null);
    pushLine(rejectLineOf(lotNo, error));
  };

  const queue = async (
    lotNo: string,
    key: string,
    now: Date,
    fields: ReceiveFields,
  ): Promise<void> => {
    if (workerNo === null) return;

    try {
      await outbox.enqueue(toReceiveDraft(lotNo, now, key, workerNo, fields));
      setTracked((previous) => [...previous, { key, lotNo }]);
      signal('warn');
      pushLine({ kind: 'offline', id: nextLineId(), lotNo });
    } catch {
      playErrorTone();
      pushLine({
        kind: 'reject',
        id: nextLineId(),
        lotNo,
        reason: t.reject.refused,
        body: t.offline.queueFailed,
      });
    }
  };

  const register = async (lotNo: string, entry: ReceiveEntry | null): Promise<void> => {
    if (workerNo === null) return;

    const key = createIdempotencyKey();
    const now = new Date();
    const fields = entry?.fields ?? {};

    if (!online) {
      await queue(lotNo, key, now, fields);

      return;
    }

    try {
      apply(await receiveLot(client, lotNo, now, key, workerNo, fields), lotNo, false, entry);
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.apiError.kind === 'network') {
        await queue(lotNo, key, now, fields);
      } else {
        reject(lotNo, cause);
      }
    }
  };

  const registerConfirmed = async (entry: ReceiveEntry): Promise<void> => {
    const candidate = confirmingRef.current;

    if (candidate === null || registering) return;

    setRegistering(true);
    try {
      await register(candidate.lotNo, entry);
    } finally {
      setRegistering(false);
      closeConfirm();
    }
  };

  const scan = async (raw: string): Promise<void> => {
    const lotNo = raw.trim();

    if (lotNo === '' || workerNo === null) return;

    const open = confirmingRef.current;

    if (open !== null) {
      if (open.lotNo !== lotNo) {
        playErrorTone();
        setConfirmWarning(t.confirm.busy);
      }

      return;
    }

    const known = registeredLotIdOf(loadedDetails, lotNo);

    if (known !== null) {
      duplicate(lotNo, known);

      return;
    }

    if (pending.some((entry) => queuedLotNoOf(entry) === lotNo)) {
      playErrorTone();
      pushLine({
        kind: 'reject',
        id: nextLineId(),
        lotNo,
        reason: t.reject.alreadyQueued,
        body: null,
      });

      return;
    }

    const looked = online && plantId !== null ? await lookupLabel(client, plantId, lotNo) : null;

    if (looked !== null && (!looked.receivable || !looked.countedByBox)) {
      await register(lotNo, null);

      return;
    }

    const candidate = looked?.candidate ?? candidateOfLabel(lotNo);

    if (candidate === null) {
      await register(lotNo, null);

      return;
    }

    confirmingRef.current = candidate;
    setConfirming(candidate);
    setConfirmWarning(null);
    setViewId(null);
    setExpectedOpen(false);
    setNotice(null);
    setFailure(null);
  };

  const submitScan = useScanQueue(scan);
  const scanField = useScanField({ onScan: submitScan });

  const pendingKeys = new Set(pending.map((entry) => entry.idempotencyKey));
  const settled = outbox.loaded ? tracked.filter((each) => !pendingKeys.has(each.key)) : [];
  const settledSignature = settled.map((each) => each.key).join(',');

  useEffect(() => {
    if (settled.length === 0) return;

    let registered = 0;
    let rejected = 0;

    for (const each of settled) {
      const response = outbox.responseOf(each.key) as InboundLotReceiveResult | undefined;

      if (response !== undefined) {
        registered += 1;
        apply(response, each.lotNo, true);
      } else if (outbox.isRejected(each.key)) {
        rejected += 1;
      }
    }

    const done = new Set(settled.map((each) => each.key));
    setTracked((previous) => previous.filter((each) => !done.has(each.key)));
    if (registered + rejected > 0) {
      showNotice(t.offline.flushed(registered + rejected, registered, rejected));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 빠진 건의 열쇠가 바뀔 때만 돈다
  }, [settledSignature]);

  const unregister = async (
    detail: InboundLotDetail,
    lot: InboundLotMaterialLot,
  ): Promise<void> => {
    if (workerNo === null) return;

    setUnregistering(null);
    setBusyId(detail.inboundLotId);
    try {
      const after = await unregisterLots(
        client,
        detail.inboundLotId,
        [lot.lotId],
        detail.versionNo,
        workerNo,
      );

      if (after.statusCode === 'VOIDED') {
        setCards((previous) =>
          previous.filter((card) => card.inboundLotId !== detail.inboundLotId),
        );
        setViewId((previous) => (previous === detail.inboundLotId ? null : previous));
      }
      showNotice(t.unregistered.done(detail.itemCode, detail.itemName));
    } catch (cause) {
      setViewId(null);
      showFailure(toApiError(cause));
    } finally {
      setBusyId(null);
      refreshCard(detail.inboundLotId);
      refreshLists();
    }
  };

  const undo = (inboundLotId: number, lotId: number): void => {
    const detail = detailOf(inboundLotId);
    const lot = detail?.lots.find((each) => each.lotId === lotId);

    if (detail !== undefined && lot !== undefined) void unregister(detail, lot);
  };

  const close = async (detail: InboundLotDetail): Promise<void> => {
    if (workerNo === null) return;

    setClosing(null);
    setBusyId(detail.inboundLotId);
    try {
      await closeReceipt(client, detail.inboundLotId, detail.versionNo, workerNo);
      showNotice(
        t.closeDialog.toastOne(detail.itemCode, detail.itemName, detail.inspectionRequired),
      );
    } catch (cause) {
      setViewId(null);
      showFailure(toApiError(cause));
    } finally {
      setBusyId(null);
      refreshCard(detail.inboundLotId);
      refreshLists();
    }
  };

  const keepClosed = (lot: InboundLot): void => {
    const queryKey = inboundLotKeys.detail(lot.inboundLotId);

    queryClient.setQueryData<InboundLotDetail>(queryKey, (previous) =>
      previous === undefined ? previous : { ...previous, ...lot },
    );
    void queryClient.invalidateQueries({ queryKey, refetchType: 'none' });
  };

  const closeAll = async (targets: readonly InboundLot[], closedBefore: number): Promise<void> => {
    if (workerNo === null) return;

    setClosing(null);
    setCloseResult(null);
    setBusyId(-1);
    try {
      const { closed, failures } = await closeEach({
        targets,
        close: (lot) => closeReceipt(client, lot.inboundLotId, lot.versionNo, workerNo),
        reread: (lot) => readInboundLot(client, lot.inboundLotId),
        onProgress: setCloseProgress,
      });
      const closedCount = closedBefore + closed.length;

      for (const lot of closed) keepClosed(lot);
      for (const { lot } of failures) refreshCard(lot.inboundLotId);
      if (failures.length === 0) {
        showNotice(t.closeDialog.toastAll(closedCount));
      } else {
        playErrorTone();
        setCloseResult({ closedCount, failures });
      }
    } finally {
      setCloseProgress(null);
      setBusyId(null);
      refreshLists();
    }
  };

  const saveSheet = async (lotIds: number[], supplierLotNo: string | null): Promise<void> => {
    if (sheet === null || workerNo === null) return;

    const { detail, lot } = sheet;

    setSheetSaving(true);
    setSheetError(null);
    try {
      await saveSupplierLotNo(client, detail.inboundLotId, lotIds, supplierLotNo, workerNo);
      setSheet(null);
      showNotice(
        supplierLotNo === null
          ? t.sheet.cleared(lotIds.length)
          : t.sheet.saved(supplierLotNo, lotIds.length),
      );
      refreshCard(detail.inboundLotId);
    } catch (cause) {
      const error = toApiError(cause);

      if (hasErrorCode(error, 'RANGE')) {
        setSheetError(t.sheet.tooLong);
      } else if (error.kind === 'stateLocked') {
        setSheet(null);
        playErrorTone();
        setViewId(null);
        pushLine({ kind: 'closed', id: nextLineId(), lotNo: lot.lotNo });
        refreshCard(detail.inboundLotId);
      } else {
        setSheetError(serverMessageOf(error) ?? t.sheet.failed);
      }
    } finally {
      setSheetSaving(false);
    }
  };

  const pendingLotNos = pending.flatMap((entry) => {
    const lotNo = queuedLotNoOf(entry);

    return lotNo === null ? [] : [lotNo];
  });

  const allLock = !online
    ? t.close.blockedOffline
    : pending.length > 0
      ? t.close.blockedPending(pending.length)
      : null;
  const viewedLock =
    viewed === undefined
      ? null
      : !online
        ? t.close.blockedOffline
        : pairPendingOf(viewed) > 0
          ? t.close.blockedPending(pairPendingOf(viewed))
          : null;
  const reopenLock = online ? null : t.reopen.blockedOffline;
  const listError = closable.error ?? reopenable.error;
  const working = busyId !== null;
  const lineDetail =
    line?.kind === 'ok' || line?.kind === 'duplicate' ? detailOf(line.inboundLotId) : undefined;

  return (
    <div
      className={[
        'receive',
        confirming === null ? '' : 'with-bottom-action-bar',
        padOpen ? 'docked-pad-open' : '',
      ]
        .filter((name) => name !== '')
        .join(' ')}
    >
      <ScanZone field={scanField} label={t.scan.label} prompt={t.scan.prompt} />

      {confirming === null ? null : (
        <ReceiveConfirm
          key={confirming.lotNo}
          candidate={confirming}
          busy={registering}
          warning={confirmWarning}
          onPadOpen={setPadOpen}
          onRegister={(entry) => {
            void registerConfirmed(entry);
          }}
          onCancel={closeConfirm}
        />
      )}

      <div
        className="receive__result"
        role="status"
        aria-label={t.scan.results}
        hidden={confirming !== null}
      >
        {failure !== null ? (
          <AlertBanner variant="error" title={failure} />
        ) : notice !== null ? (
          <p className="receive__notice">
            <span>{notice}</span>
            {dismiss}
          </p>
        ) : line === null || expectedOpen ? null : (
          <LastScan
            key={line.id}
            line={line}
            detail={lineDetail}
            canUndo={
              line.kind === 'ok' &&
              line.lotId !== null &&
              lineDetail !== undefined &&
              isReceiving(lineDetail) &&
              online &&
              !working
            }
            onUndo={() => {
              if (line.kind === 'ok' && line.lotId !== null) undo(line.inboundLotId, line.lotId);
            }}
            onDismiss={() => {
              setLine(null);
            }}
          />
        )}
      </div>

      {confirming !== null ? null : expectedOpen && plantId !== null ? (
        <ExpectedOrders plantId={plantId} onScan={submitScan} />
      ) : (
        <>
          {pendingLotNos.length === 0 ? null : (
            <section
              className="receive__pending"
              aria-label={t.offline.title(pendingLotNos.length)}
            >
              <p className="receive__pending-head">
                <strong>{t.offline.title(pendingLotNos.length)}</strong>
              </p>
              <ul>
                {pendingLotNos.map((lotNo) => (
                  <li key={lotNo}>
                    <span data-full-lot={lotNo} className="receive__pending-no">
                      {lotNo}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {plantId === null ? <AlertBanner variant="warning" title={t.noPlant} /> : null}
          {listError === null || !online ? null : (
            <FailureBanner variant="error" title={failureText(listError, t.tally.loadFailed)}>
              <Button variant="outlined" size="lg" onClick={refreshLists}>
                {t.tally.retry}
              </Button>
            </FailureBanner>
          )}

          {plantId === null ? null : (
            <button
              type="button"
              className="receive__expected"
              onClick={() => {
                setNotice(null);
                setFailure(null);
                setExpectedOpen(true);
              }}
            >
              {t.expected.title}
              <Icon name="chevron_right" size={20} />
            </button>
          )}

          <ReceiptTally
            board={board}
            doneOpen={doneOpen}
            onDoneOpen={setDoneOpen}
            currentId={line?.kind === 'ok' ? line.inboundLotId : null}
            duplicateId={line?.kind === 'duplicate' ? line.inboundLotId : null}
            focusKey={line?.kind === 'ok' || line?.kind === 'duplicate' ? line.id : null}
            unsettled={closable.isFetching || closable.isError}
            onOpen={openItem}
            closeLock={allLock}
            closing={busyId === -1}
            onCloseAll={() => {
              setClosing({ kind: 'all' });
            }}
            reopenLock={reopenLock}
            onReopen={(lot) => {
              setNotice(null);
              setFailure(null);
              setReopening(lot);
            }}
          />
        </>
      )}

      {viewId === null || viewed !== undefined ? null : (
        <ItemLotsPending
          failure={
            details.get(viewId)?.isError === true
              ? (failureText(details.get(viewId)?.error, t.tally.loadFailed) ?? t.tally.loadFailed)
              : null
          }
          onRetry={() => {
            refreshCard(viewId);
          }}
          onDismiss={leaveView}
        />
      )}

      {viewed === undefined ||
      sheet !== null ||
      closing !== null ||
      unregistering !== null ? null : (
        <ItemLots
          detail={viewed}
          editable={isReceiving(viewed) && viewedLock === null && !working}
          closeLock={viewedLock}
          closing={busyId === viewed.inboundLotId}
          onUnregister={(lot) => {
            if (viewedHere) void unregister(viewed, lot);
            else setUnregistering({ detail: viewed, lot });
          }}
          onEditSupplierLot={(lot) => {
            setSheetError(null);
            setSheet({ detail: viewed, lot });
          }}
          onCloseItem={() => {
            setClosing({ kind: 'one', detail: viewed });
          }}
          onDismiss={leaveView}
        />
      )}

      {unregistering === null ? null : (
        <ConfirmDialog
          open
          title={t.unregisterDialog.title}
          cancelLabel={t.unregisterDialog.cancel}
          proceedLabel={t.unregisterDialog.proceed}
          onCancel={() => {
            setUnregistering(null);
          }}
          onProceed={() => {
            void unregister(unregistering.detail, unregistering.lot);
          }}
        >
          <p data-full-lot={unregistering.lot.lotNo} className="receive-sheet__lot">
            {unregistering.lot.lotNo}
          </p>
          <p>
            {t.unregisterDialog.body(
              qtyText(unregistering.lot.lotQty, unregistering.detail.uomCode),
            )}
          </p>
          {unregistering.detail.lots.length === 1 ? (
            <AlertBanner variant="warning" title={t.unregisterDialog.last} />
          ) : null}
        </ConfirmDialog>
      )}

      {reopening === null || workerNo === null ? null : (
        <ReopenDialog
          key={reopening.inboundLotId}
          target={reopening}
          receiving={[...board.mine, ...board.others]}
          workerNo={workerNo}
          onReopened={() => {
            setReopening(null);
            showNotice(t.reopenDialog.done(reopening.itemCode, reopening.itemName));
            refreshCard(reopening.inboundLotId);
            refreshLists();
          }}
          onBlocked={refreshLists}
          onFailed={(error) => {
            setReopening(null);
            showFailure(error);
            refreshCard(reopening.inboundLotId);
            refreshLists();
          }}
          onOpenReceiving={(inboundLotId) => {
            setReopening(null);
            setDoneOpen(false);
            openItem(inboundLotId);
          }}
          onDismiss={() => {
            setReopening(null);
          }}
        />
      )}

      <ConfirmDialog
        open={closing !== null}
        title={
          closing === null
            ? ''
            : closing.kind === 'all'
              ? t.closeDialog.summaryAll(board.mine.length, lotCountOf(board.mine))
              : t.closeDialog.titleOne(closing.detail.itemName)
        }
        cancelLabel={t.closeDialog.cancel}
        proceedLabel={t.closeDialog.confirm}
        onCancel={() => {
          setClosing(null);
        }}
        onProceed={() => {
          if (closing === null) return;
          if (closing.kind === 'all') void closeAll(board.mine, 0);
          else void close(closing.detail);
        }}
      >
        {closing === null ? null : closing.kind === 'all' ? (
          <>
            {board.others.length === 0 ? null : <p>{t.closeDialog.others(board.others.length)}</p>}
            {overItems === 0 ? null : <p>{t.closeDialog.overAll(overItems)}</p>}
          </>
        ) : (
          <>
            <p>{closing.detail.supplierName}</p>
            <p>
              {t.closeDialog.summaryOne(
                closing.detail.lotCount,
                qtyText(closing.detail.receivedQty, closing.detail.uomCode),
              )}
            </p>
            {closingOver === 0 ? null : (
              <>
                <p>
                  {t.closeDialog.openPo(qtyText(closing.detail.openPoQty, closing.detail.uomCode))}
                </p>
                <p className="receive-close__over">
                  {t.closeDialog.over(qtyText(closingOver, closing.detail.uomCode))}
                </p>
                <p>{t.closeDialog.overNote}</p>
              </>
            )}
          </>
        )}
      </ConfirmDialog>

      {closeProgress === null ? null : <CloseProgressDialog progress={closeProgress} />}

      {closeResult === null ? null : (
        <CloseResultDialog
          closedCount={closeResult.closedCount}
          failures={closeResult.failures}
          online={online}
          onRetry={() => {
            void closeAll(retryableOf(closeResult.failures), closeResult.closedCount);
          }}
          onDismiss={() => {
            setCloseResult(null);
          }}
        />
      )}

      {sheet === null ? null : (
        <SupplierLotSheet
          detail={sheet.detail}
          lot={sheet.lot}
          saving={sheetSaving}
          fieldError={sheetError}
          onCancel={() => {
            setSheet(null);
          }}
          onSave={(lotIds, value) => {
            void saveSheet(lotIds, value);
          }}
        />
      )}
    </div>
  );
};
