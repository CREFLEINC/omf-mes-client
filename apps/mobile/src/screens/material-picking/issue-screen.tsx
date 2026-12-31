import { AlertBanner, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { useCodeValues } from '../../patterns/code-values';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { playErrorTone } from '../../patterns/error-tone';
import { FailureBanner } from '../../patterns/failure-banner';
import { ListLoading } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { formatPackQty } from '../../patterns/package-qty';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { useScanField } from '../../patterns/use-scan-field';
import { waitingNotice, WorkResult, useWorkResult } from '../../patterns/work-result';
import { useWorkerSession } from '../../patterns/worker-session';
import { BagCheck } from './bag-check';
import {
  bagGroupsOf,
  isUnpickOf,
  keepOpen,
  openBagsOf,
  pendingIssueKeysOf,
  scanBagOf,
  toBagIssueDraft,
} from './bags';
import { cartLoadsOf, overloadedCartsOf } from './cart';
import { CartOverDialog } from './cart-over-dialog';
import { IssueCancelPanel } from './issue-cancel-panel';
import { issueErrorsOf } from './issue-errors';
import { IssueOutcomeView, type IssueOutcome } from './issue-outcome';
import { appendIssued, goodsIssueNoOf, splitLinesOf } from './issued-record';
import { isItemLevel, itemTargetsOf } from './item-level';
import { itemRowsOf } from './item-rows';
import { destinationOf, NOT_SET } from './order-groups';
import { OtherActions } from './other-actions';
import {
  ISSUE_TYPE,
  batchIdOf,
  bundleLabelCountOf,
  defaultIssueTypeOf,
  isOfOrder,
  isOpenOrder,
  issuedLinesOf,
  queuedIssueCountOf,
  type PickTarget,
} from './picking';
import { pickingKeys, useFindWaitingOrders, usePickingOrder, usePickingOrders } from './queries';
import { ReturnedNotice } from './returned-notice';
import { ScanPostEntry, ScanPostPanel } from './scan-post-panel';
import { useScannedBags } from './scanned-bags';
import { ignoreScannerEnter } from './scanner-enter';
import { useBagUnpick } from './use-bag-unpick';
import { WaitingList } from './waiting-list';
import './screen.css';
import '../../patterns/screen-notice.css';

const t = messages.materialPicking;
const required = messages.common.required;

const NONE_PENDING: ReadonlyMap<number, number> = new Map();

interface Notice {
  variant: 'success' | 'info' | 'warning' | 'error';
  title: string;
}

export const MaterialIssueScreen = () => {
  useScreenTitle(t.issueScreen.title);
  const failureText = useLoadFailure();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { enqueue, flush, isRejected, loaded, pendingOf, rejected } = useOutbox();
  const { worker } = useWorkerSession();
  const findWaitingOrders = useFindWaitingOrders();
  const unpick = useBagUnpick();
  const workResult = useWorkResult();

  const [orderId, setOrderId] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<ReadonlySet<number> | null>(null);
  const [waitingScans, setWaitingScans] = useState<readonly string[]>([]);
  const [looking, setLooking] = useState(false);
  const [panel, setPanel] = useState<'cancel' | 'scanPost' | null>(null);
  const [scannedBags, setScannedBags] = useScannedBags(orderId, worker?.workerNo ?? null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [review, setReview] = useState<{ title: string; lines: string[] } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [issueTypeCode, setIssueTypeCode] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<IssueOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [bundling, setBundling] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [chosenBags, setChosenBags] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<
    'more' | 'cartOver' | 'fix' | 'partial' | 'partialBundle' | null
  >(null);
  const inFlight = useRef(false);

  const orders = usePickingOrders(true);
  const detail = usePickingOrder(orderId);
  const issueTypes = useCodeValues(ISSUE_TYPE);
  const uoms = useUomCodes(orderId !== null);

  const latest = useRef({ pendingOf, rejected, orderId });
  latest.current = { pendingOf, rejected, orderId };

  const order = detail.data?.order ?? null;
  const lines = detail.data?.lines ?? [];
  const pendingIssues = pendingOf(t.record.issued);
  const queuedIssues = queuedIssueCountOf(pendingIssues, orderId ?? -1);
  const queuedPicks = pendingOf(t.record.picked).some((entry) => isOfOrder(entry, orderId ?? -1));
  const pendingUnpick = pendingOf(t.record.unpicked).some((entry) =>
    isUnpickOf(entry, orderId ?? -1),
  );
  const openBags = openBagsOf(lines, pendingIssueKeysOf(pendingIssues, orderId ?? -1));
  const scannedOpen = openBags.filter((bag) => scannedBags.has(bag.key));
  const overloadedCarts = overloadedCartsOf(
    cartLoadsOf(
      itemRowsOf(isItemLevel(order) ? itemTargetsOf(detail.data?.items ?? []) : lines, []),
      lines,
      NONE_PENDING,
    ),
    scannedOpen,
  );
  const cartQtyText = (target: PickTarget, qty: number): string =>
    t.pack.qty(formatPackQty(qty), target.uomCode ?? uomLabelOf(uoms.data, target.uomId));

  const defaultIssueType = defaultIssueTypeOf(issueTypes.data ?? []);
  const issueType = issueTypeCode ?? defaultIssueType;

  const issueLocked =
    busy ||
    !loaded ||
    worker === null ||
    order === null ||
    !isOpenOrder(order) ||
    issueType === null ||
    scannedOpen.length === 0 ||
    waitingScans.length > 0 ||
    queuedPicks ||
    pendingUnpick ||
    queuedIssues > 0 ||
    detail.isFetching ||
    detail.isError;

  const queuedCount = [t.record.picked, t.record.issued, t.record.unpicked].reduce(
    (sum, label) => sum + pendingOf(label).length,
    0,
  );
  const lastQueued = useRef(queuedCount);
  useEffect(() => {
    const settled = queuedCount < lastQueued.current;
    lastQueued.current = queuedCount;
    if (!settled || inFlight.current) return;
    void queryClient.invalidateQueries({ queryKey: pickingKeys.orders() });
    void queryClient.invalidateQueries({ queryKey: pickingKeys.order(latest.current.orderId) });
  }, [queryClient, queuedCount]);

  const openOrder = (pickingOrderId: number | null) => {
    setOrderId(pickingOrderId);
    setCandidates(null);
    setNotice(null);
    setReview(null);
    setSaveFailed(false);
    setFixing(false);
    setChosenBags(new Set());
    setDialog(null);
  };

  const fail = (title: string) => {
    setNotice({ variant: 'error', title });
    playErrorTone();
  };

  const scanBag = (code: string) => {
    const found = scanBagOf(code, lines, openBags, scannedBags);

    if (found.kind === 'ok') {
      const keys = found.bags.map((bag) => bag.key);
      setScannedBags((prev) => new Set([...prev, ...keys]));
      setChosenBags((prev) => new Set([...prev].filter((key) => !keys.includes(key))));
      setNotice({
        variant: 'success',
        title: t.issueScreen.checked(found.bags[0]?.line.itemCode ?? ''),
      });
      signal('confirm');
      return;
    }
    if (found.kind === 'again') {
      setNotice({ variant: 'warning', title: t.bags.again });
      signal('warn');
      return;
    }
    fail(t.bags[found.kind]);
  };

  const lookUp = async (code: string) => {
    setLooking(true);
    setNotice({ variant: 'info', title: t.scan.checking });

    try {
      const found = await findWaitingOrders(code);
      if (latest.current.orderId !== null) return;

      const [first] = found;
      if (first === undefined) {
        setWaitingScans((prev) => prev.slice(1));
        fail(t.issueScreen.notWaiting);
      } else if (found.length === 1) {
        openOrder(first.pickingOrderId);
      } else {
        setCandidates(new Set(found.map((each) => each.pickingOrderId)));
        setNotice({ variant: 'warning', title: t.issueScreen.several(found.length) });
        signal('warn');
      }
    } catch {
      if (latest.current.orderId !== null) return;
      setWaitingScans([]);
      fail(t.issueScreen.lookupFailed);
    } finally {
      setLooking(false);
    }
  };

  useEffect(() => {
    const code = waitingScans[0];
    if (code === undefined || looking || busy || candidates !== null) return;
    if (orderId === null) {
      void lookUp(code);
      return;
    }
    if (detail.data === undefined || detail.isFetching || detail.isError) return;
    setWaitingScans((prev) => prev.slice(1));
    scanBag(code);
  });

  const scanField = useScanField({
    onScan: (value) => {
      const code = value.trim();
      if (code === '') return;
      workResult.clear();
      if (dialog !== null || busy) {
        playErrorTone();
        return;
      }
      if (candidates !== null) {
        setCandidates(null);
        setWaitingScans([code]);
        return;
      }
      setWaitingScans((prev) => (prev.includes(code) ? prev : [...prev, code]));
    },
  });

  const stopFixing = () => {
    setFixing(false);
    setChosenBags(new Set());
  };

  useBackStep(panel !== null, () => {
    setPanel(null);
  });
  useBackStep(orderId === null && candidates !== null, () => {
    setCandidates(null);
    setWaitingScans([]);
    setNotice(null);
  });
  useBackStep(orderId !== null && outcome === null, () => {
    if (busy) return;
    if (fixing) {
      stopFixing();
      return;
    }
    setWaitingScans([]);
    openOrder(null);
  });

  const issue = async (bundled: boolean) => {
    if (issueLocked || order === null || worker === null || issueType === null) return;
    if (inFlight.current) return;

    inFlight.current = true;
    setBusy(true);
    setBundling(bundled);
    setSaveFailed(false);
    setReview(null);
    setNotice(null);

    try {
      const refreshed = await detail.refetch();
      if (refreshed.isError || refreshed.data === undefined) {
        setReview({ title: t.reviewFailed, lines: [] });
        return;
      }
      const now = refreshed.data;
      if (!isOpenOrder(now.order)) {
        setReview({ title: t.orders.closed, lines: [] });
        return;
      }
      const nowOpen = openBagsOf(
        now.lines,
        pendingIssueKeysOf(latest.current.pendingOf(t.record.issued), order.pickingOrderId),
      );
      const { kept, gone } = keepOpen(new Set(scannedOpen.map((bag) => bag.key)), nowOpen);
      const sending = nowOpen.filter((bag) => kept.has(bag.key));
      const resized = sending.some(
        (bag) => scannedOpen.find((each) => each.key === bag.key)?.qty !== bag.qty,
      );
      if (gone.length > 0 || resized) {
        setScannedBags(() => kept);
        setReview({
          title: t.bags.changed,
          lines: gone.map((key) => openBags.find((bag) => bag.key === key)?.lot.lotNo ?? key),
        });
        return;
      }
      const draft = toBagIssueDraft(
        now.order,
        sending,
        issueType,
        batchIdOf(order.pickingOrderId),
        new Date(),
        worker.workerNo,
        bundled,
      );
      const issuedLines = issuedLinesOf(draft);

      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        return;
      }

      await appendIssued({
        idempotencyKey: draft.idempotencyKey,
        pickingOrderId: order.pickingOrderId,
        lines: issuedLines,
      }).catch(() => undefined);

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      setScannedBags(() => new Set());

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        const failure =
          result?.rejected.find((each) => mine(each.entry)) ??
          latest.current.rejected.find((each) => mine(each.entry));
        setOutcome({
          kind: 'rejected',
          errors: failure === undefined ? [] : issueErrorsOf(failure.error, issuedLines, now.lines),
        });
        return;
      }

      const kind = result === null || result.remaining.some(mine) ? 'queued' : 'sent';
      const response = result?.responses.get(draft.idempotencyKey);
      const scannedLotNos = new Set(sending.map((bag) => bag.lot.lotNo));
      const splits = splitLinesOf(response)
        .filter((each) => !scannedLotNos.has(each.lotNo))
        .map((each) => ({
          lotNo: each.lotNo,
          splitFromLotNo: each.splitFromLotNo,
          itemId: each.itemId ?? 0,
          itemCode:
            now.lines.find((line) => line.pickingLineId === each.pickingLineId)?.itemCode ?? '',
          qty: t.pack.qty(formatPackQty(each.issueQty), uomLabelOf(uoms.data, each.uomId)),
        }));

      if (kind === 'sent') {
        await queryClient.invalidateQueries({ queryKey: pickingKeys.orders() });
        await queryClient.invalidateQueries({
          queryKey: pickingKeys.order(order.pickingOrderId),
          refetchType: 'none',
        });
        await queryClient.resetQueries({ queryKey: pickingKeys.stocks() });
      }

      if (bundled || splits.length > 0) {
        setOutcome({
          kind,
          issueNo: goodsIssueNoOf(response),
          bags: sending.length,
          bundleLabels: bundled ? bundleLabelCountOf(issuedLines) : 0,
          splits,
        });
        return;
      }

      const destination = destinationOf(now.order, t.orders.toWorkOrder);
      const what = [destination === NOT_SET ? '' : destination, t.bags.count(sending.length)]
        .filter(Boolean)
        .join(' ');
      openOrder(null);
      workResult.show(
        kind === 'queued'
          ? waitingNotice(what, t.queued.description)
          : { tone: 'done', title: t.issueScreen.sent(what) },
      );
    } finally {
      inFlight.current = false;
      setBusy(false);
      scanField.focus({ preventScroll: true });
    }
  };

  const keepScanning = () => {
    setDialog(null);
    scanField.focus({ preventScroll: true });
  };

  const leftCount = openBags.length - scannedOpen.length;

  const proceedIssue = (bundled: boolean) => {
    if (bundled && overloadedCarts.length > 0) {
      setDialog('cartOver');
      return;
    }
    setDialog(null);
    void issue(bundled);
  };

  const requestIssue = (bundled: boolean) => {
    if (leftCount > 0) setDialog(bundled ? 'partialBundle' : 'partial');
    else proceedIssue(bundled);
  };

  const removeChosen = async () => {
    const chosen = openBags.filter((bag) => chosenBags.has(bag.key));
    setDialog(null);
    if (order === null || worker === null || busy || inFlight.current || pendingUnpick) return;
    if (chosen.length === 0) return;

    inFlight.current = true;
    setBusy(true);

    try {
      const result = await unpick(order, chosen, worker.workerNo);

      if (result.kind === 'unsaved') {
        fail(t.saveFailed);
        return;
      }
      stopFixing();
      await queryClient.invalidateQueries({ queryKey: pickingKeys.orders() });
      if (result.kind === 'rejected') {
        fail(result.reasons.length === 0 ? t.bags.fixRejected : result.reasons.join(' '));
        return;
      }
      setScannedBags(
        (prev) => new Set([...prev].filter((key) => !chosen.some((bag) => bag.key === key))),
      );
      if (result.kind === 'queued') {
        setNotice({ variant: 'warning', title: t.bags.fixQueued });
        signal('warn');
        return;
      }
      setNotice({ variant: 'success', title: t.bags.fixDone(chosen.length) });
      signal('confirm');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  if (outcome !== null) {
    return (
      <IssueOutcomeView
        outcome={outcome}
        onDone={() => {
          setOutcome(null);
          openOrder(null);
        }}
      />
    );
  }

  if (panel !== null) {
    return (
      <div className="picking-out with-bottom-action-bar">
        {panel === 'scanPost' ? (
          <ScanPostPanel />
        ) : (
          <IssueCancelPanel
            onRepick={(pickingOrderId) => {
              void navigate('/material-picking', { state: { pickingOrderId } });
            }}
          />
        )}
      </div>
    );
  }

  const openPanel = (next: 'cancel' | 'scanPost') => {
    workResult.clear();
    setNotice(null);
    setPanel(next);
  };

  const scanHead = (
    <>
      <ScanZone field={scanField} label={required(t.scan.label)} prompt={t.bags.scanPlaceholder} />
      <WorkResult result={workResult} />
      {notice === null ? null : (
        <AlertBanner
          variant={notice.variant}
          title={notice.title}
          onDismiss={() => {
            setNotice(null);
          }}
          dismissLabel={t.pickDone.close}
        />
      )}
    </>
  );

  if (orderId === null) {
    const isEmpty = orders.isSuccess && orders.data.length === 0;

    return (
      <div className={isEmpty ? 'picking-out with-bottom-action-bar' : 'picking-out'}>
        {scanHead}
        <WaitingList
          orders={orders}
          only={candidates}
          scanPostEntry={
            <ScanPostEntry
              onOpen={() => {
                openPanel('scanPost');
              }}
            />
          }
          onChoose={(pickingOrderId) => {
            workResult.clear();
            openOrder(pickingOrderId);
          }}
          onCancelIssue={() => {
            openPanel('cancel');
          }}
        />
        {isEmpty ? (
          <RefreshBar refreshing={orders.isFetching} onRefresh={() => void orders.refetch()} />
        ) : null}
      </div>
    );
  }

  const otherActions = [
    {
      label: t.submitBundle,
      note: t.bags.bundleNote(scannedOpen.length),
      disabled: issueLocked,
      onPick: () => {
        requestIssue(true);
      },
    },
    {
      label: t.bags.fix,
      note: t.bags.fixNote,
      disabled: busy || openBags.length === 0 || pendingUnpick || queuedPicks || queuedIssues > 0,
      onPick: () => {
        setNotice(null);
        setFixing(true);
      },
    },
  ];

  return (
    <div className="picking-out with-bottom-action-bar">
      {scanHead}
      {order !== null && !isOpenOrder(order) ? (
        <AlertBanner variant="error" title={t.orders.closed} />
      ) : null}
      {pendingUnpick ? <AlertBanner variant="warning" title={t.bags.lockedUnpick} /> : null}
      {queuedPicks ? <AlertBanner variant="warning" title={t.bags.lockedPicks} /> : null}
      {queuedIssues > 0 && !busy ? <AlertBanner variant="warning" title={t.issueQueued} /> : null}
      {review === null ? null : (
        <AlertBanner variant="warning" title={review.title}>
          {review.lines.length === 0 ? null : (
            <ul>
              {review.lines.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
        </AlertBanner>
      )}
      <ReturnedNotice rejected={rejected} pickingOrderId={orderId} lines={lines} />
      {detail.isPending ? <ListLoading label={t.issueScreen.loading} rows={12} /> : null}
      {detail.isError ? (
        <FailureBanner variant="error" title={failureText(detail.error, t.lines.loadFailed)} />
      ) : null}
      {order === null ? null : openBags.length === 0 ? (
        <EmptyList compact text={t.bags.noneOpen} />
      ) : (
        <BagCheck
          title={destinationOf(order, t.orders.toWorkOrder)}
          groups={bagGroupsOf(openBags)}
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
      </section>
      {fixing ? (
        <BottomActionBar
          primary={{
            label: chosenBags.size === 0 ? t.bags.fixNone : t.bags.fixProceed(chosenBags.size),
            busy,
            disabled: busy || !loaded || chosenBags.size === 0 || pendingUnpick,
            onClick: () => {
              setDialog('fix');
            },
          }}
          secondary={{ label: t.bags.fixCancel, disabled: busy, onClick: stopFixing }}
        />
      ) : (
        <BottomActionBar
          prompt={scannedOpen.length === 0 ? undefined : t.bags.issueHint}
          primary={{
            label: scannedOpen.length === 0 ? t.bags.issueNone : t.bags.issue(scannedOpen.length),
            busy: busy && !bundling,
            disabled: issueLocked,
            onClick: () => {
              requestIssue(false);
            },
          }}
          secondary={{
            label: t.bags.more,
            busy: busy && bundling,
            disabled: otherActions.every((action) => action.disabled),
            onClick: () => {
              setDialog('more');
            },
          }}
        />
      )}
      <OtherActions
        open={dialog === 'more'}
        actions={otherActions}
        onClose={() => {
          setDialog(null);
        }}
      />
      <ConfirmDialog
        open={dialog === 'partial' || dialog === 'partialBundle'}
        title={t.bags.partialTitle(leftCount)}
        cancelLabel={t.bags.issueOnly(scannedOpen.length)}
        proceedLabel={t.bags.keepScanning}
        onCancel={() => {
          proceedIssue(dialog === 'partialBundle');
        }}
        onProceed={keepScanning}
        onClose={keepScanning}
        onKeyDown={ignoreScannerEnter}
      >
        <p className="picking-out__note">{t.bags.partialBody(scannedOpen.length)}</p>
        <p className="picking-out__note">{t.bags.partialLeft}</p>
      </ConfirmDialog>
      {dialog !== 'cartOver' ? null : (
        <CartOverDialog
          items={overloadedCarts.map(({ cart, qty }) => ({
            key: cart.key,
            itemCode: cart.target.itemCode ?? '',
            qty: cartQtyText(cart.target, qty),
            cart: cartQtyText(cart.target, cart.size),
          }))}
          onBack={keepScanning}
          onIssue={() => {
            setDialog(null);
            void issue(true);
          }}
        />
      )}
      <ConfirmDialog
        open={dialog === 'fix'}
        title={t.bags.fixTitle(chosenBags.size)}
        cancelLabel={t.bags.fixCancel}
        proceedLabel={t.bags.fixProceed(chosenBags.size)}
        onCancel={() => {
          setDialog(null);
        }}
        onProceed={() => void removeChosen()}
      >
        <ul className="picking-out__effects">
          {t.bags.fixEffects.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </ConfirmDialog>
    </div>
  );
};
