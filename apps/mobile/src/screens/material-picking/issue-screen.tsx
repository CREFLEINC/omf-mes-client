import { AlertBanner, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { ActionMenu } from '../../patterns/action-menu';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { useCodeValues } from '../../patterns/code-values';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { playErrorTone } from '../../patterns/error-tone';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { useOutbox, type OutboxDraft } from '../../patterns/outbox';
import { formatPackQty } from '../../patterns/package-qty';
import { cartIdOfLabel } from '../../patterns/picking-cart';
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
  pendingCartIdsOf,
  pendingIssueKeysOf,
  scanBagOf,
  toBagIssueDraft,
  toCartIssueDraft,
  type Bag,
} from './bags';
import { cartKeyOf, isPartlyLoaded, issueCartsOf, type IssueCart } from './cart';
import { IssueCancelPanel } from './issue-cancel-panel';
import { issueErrorsOf, reasonsOf } from './issue-errors';
import { issueRowsOf } from './issue-rows';
import { IssueTable } from './issue-table';
import { IssueOutcomeView, type IssueOutcome } from './issue-outcome';
import { appendIssued, goodsIssueNoOf, splitLinesOf } from './issued-record';
import { destinationOf, NOT_SET } from './order-groups';
import {
  ISSUE_TYPE,
  batchIdOf,
  bundleLabelCountOf,
  defaultIssueTypeOf,
  isOfOrder,
  isOpenOrder,
  issuedLinesOf,
  queuedIssueCountOf,
} from './picking';
import {
  pickingKeys,
  useFindCart,
  useFindWaitingOrders,
  usePickingOrder,
  usePickingOrders,
  useQuietPickingRefresh,
} from './queries';
import { ReturnedNotice } from './returned-notice';
import { ScanCard, type ScanResult } from './scan-card';
import { ScanPostEntry, ScanPostPanel } from './scan-post-panel';
import { useScannedBags } from './scanned-bags';
import { scanBodyOf, scansOfOthers, scansToRestore, useShareScans } from './shared-scans';
import { ignoreScannerEnter } from '../../patterns/scanner-enter';
import { useBagUnpick } from './use-bag-unpick';
import { WaitingList } from './waiting-list';
import './screen.css';
import '../../patterns/screen-notice.css';

const t = messages.materialPicking;
const required = messages.common.required;

interface Notice {
  variant: 'success' | 'info' | 'warning' | 'error';
  title: string;
}

const cartLabelOf = (cart: IssueCart): string =>
  `${cart.line.itemCode ?? ''} ${t.cart.name(cart.number)}`.trim();

interface IssueJob {
  carts: IssueCart[];
  bags: Bag[];
  draft: OutboxDraft;
}

export const MaterialIssueScreen = () => {
  useScreenTitle(t.issueScreen.title);
  const failureText = useLoadFailure();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { dismissRejected, enqueue, flush, isRejected, loaded, pendingOf, rejected } = useOutbox();
  const { worker } = useWorkerSession();
  const findWaitingOrders = useFindWaitingOrders();
  const findCart = useFindCart();
  const unpick = useBagUnpick();
  const workResult = useWorkResult();

  const [orderId, setOrderId] = useState<number | null>(null);
  const [issuedOrderId, setIssuedOrderId] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<ReadonlySet<number> | null>(null);
  const [waitingScans, setWaitingScans] = useState<readonly string[]>([]);
  const [looking, setLooking] = useState(false);
  const [panel, setPanel] = useState<'cancel' | 'scanPost' | null>(null);
  const [scannedBags, setScannedBags, hasKeptScans] = useScannedBags(
    orderId,
    worker?.workerNo ?? null,
  );
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [review, setReview] = useState<{ title: string; lines: string[] } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [issueTypeCode, setIssueTypeCode] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<IssueOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [bundling, setBundling] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [chosenBags, setChosenBags] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<'more' | 'fix' | 'partial' | 'partialBundle' | null>(null);
  const inFlight = useRef(false);

  const orders = usePickingOrders(true);
  const detail = usePickingOrder(orderId);
  const issueTypes = useCodeValues(ISSUE_TYPE);
  const uoms = useUomCodes(orderId !== null);

  const latest = useRef({ pendingOf, rejected, orderId });
  latest.current = { pendingOf, rejected, orderId };

  const order = detail.data?.order ?? null;
  const isClosed = order !== null && !isOpenOrder(order);
  const lines = detail.data?.lines ?? [];
  const pendingIssues = pendingOf(t.record.issued);
  const queuedIssues = queuedIssueCountOf(pendingIssues, orderId ?? -1);
  const queuedPicks = pendingOf(t.record.picked).some((entry) => isOfOrder(entry, orderId ?? -1));
  const pendingUnpick = pendingOf(t.record.unpicked).some((entry) =>
    isUnpickOf(entry, orderId ?? -1),
  );
  const pendingCarts = pendingCartIdsOf(pendingIssues, orderId ?? -1);
  const openBags = openBagsOf(lines, pendingIssueKeysOf(pendingIssues, orderId ?? -1)).filter(
    (bag) => bag.lot.cart == null || !pendingCarts.has(bag.lot.cart.pickingCartId),
  );
  const carts = issueCartsOf(openBags);
  const looseBags = openBags.filter((bag) => bag.lot.cart == null);
  const chosenCarts = carts.filter((cart) => scannedBags.has(cartKeyOf(cart.id)));
  const scannedLoose = looseBags.filter((bag) => scannedBags.has(bag.key));
  const issueScans = detail.data?.issueScans ?? [];
  const scannedElsewhere = scansOfOthers(issueScans);
  const everyScanned = new Set([...scannedBags, ...scannedElsewhere]);
  const leftCount = looseBags.filter((bag) => !everyScanned.has(bag.key)).length;
  const rows = issueRowsOf(carts, looseBags, scannedBags, scannedElsewhere);
  const scannedRow =
    scanResult?.tone === 'success'
      ? (rows.find((row) => row.keys.includes(scanResult.key)) ?? null)
      : null;
  const sendingOf = (cartCount: number, bagCount: number): string => {
    const cartsText = t.cart.count(cartCount);
    const bagsText = t.bags.count(bagCount);
    if (cartCount === 0) return bagsText;
    return bagCount === 0 ? cartsText : t.cart.with(cartsText, bagsText);
  };
  const sendingText = sendingOf(chosenCarts.length, scannedLoose.length);
  const leftText = sendingOf(
    carts.filter((cart) => !everyScanned.has(cartKeyOf(cart.id))).length,
    leftCount,
  );

  const defaultIssueType = defaultIssueTypeOf(issueTypes.data ?? []);
  const issueType = issueTypeCode ?? defaultIssueType;

  const issueLocked =
    busy ||
    !loaded ||
    worker === null ||
    order === null ||
    !isOpenOrder(order) ||
    issueType === null ||
    (chosenCarts.length === 0 && scannedLoose.length === 0) ||
    waitingScans.length > 0 ||
    queuedPicks ||
    pendingUnpick ||
    queuedIssues > 0 ||
    detail.isFetching;

  useQuietPickingRefresh(
    orderId,
    detail.data === undefined ||
      busy ||
      looking ||
      fixing ||
      dialog !== null ||
      panel !== null ||
      outcome !== null ||
      waitingScans.length > 0 ||
      queuedPicks ||
      pendingUnpick ||
      queuedIssues > 0,
  );

  const openLabels = new Map([
    ...carts.map((cart) => [cartKeyOf(cart.id), cartLabelOf(cart)] as const),
    ...looseBags.map((bag) => [bag.key, bag.lot.lotNo] as const),
  ]);
  const restorable = hasKeptScans
    ? []
    : [...scansToRestore(issueScans, worker?.workerNo ?? null)].filter((key) =>
        openLabels.has(key),
      );
  const restoreKey = loaded ? restorable.join() : '';
  useEffect(() => {
    if (restoreKey === '') return;
    setScannedBags((prev) => new Set([...restorable, ...prev]));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 되살릴 스캔이 달라질 때만 넣는다
  }, [restoreKey]);
  useShareScans({
    pickingOrderId: orderId,
    workerNo: worker?.workerNo ?? null,
    body: scanBodyOf(scannedLoose, chosenCarts),
    ready: loaded && detail.data !== undefined && restorable.length === 0,
    scans: issueScans,
  });
  const seenLabels = useRef(new Map<string, string>());
  const takenKeys =
    detail.data === undefined || detail.isFetching || busy || queuedIssues > 0 || pendingUnpick
      ? []
      : [...scannedBags].filter((key) => !openLabels.has(key));
  const takenKey = takenKeys.join();
  useEffect(() => {
    if (takenKeys.length === 0) return;
    setScannedBags((prev) => new Set([...prev].filter((key) => !takenKeys.includes(key))));
    setReview({
      title: t.bags.takenElsewhere,
      lines: takenKeys.flatMap((key) => seenLabels.current.get(key) ?? []),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 빠진 자재가 달라질 때만 알린다
  }, [takenKey]);
  useEffect(() => {
    for (const [key, label] of openLabels) seenLabels.current.set(key, label);
  });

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
    setIssuedOrderId(null);
    setCandidates(null);
    setScanResult(null);
    setNotice(null);
    setReview(null);
    setSaveFailed(false);
    setFixing(false);
    setChosenBags(new Set());
    setDialog(null);
  };

  const finishedElsewhere =
    isClosed &&
    orderId !== null &&
    issuedOrderId === orderId &&
    scannedBags.size === 0 &&
    !busy &&
    outcome === null;

  useEffect(() => {
    if (finishedElsewhere) openOrder(null);
  }, [finishedElsewhere]);

  const fail = (title: string) => {
    setNotice({ variant: 'error', title });
    playErrorTone();
  };

  const showScan = (result: ScanResult) => {
    setNotice(null);
    setScanResult(result);
    if (result.tone === 'success') signal('confirm');
    else if (result.tone === 'warning') signal('warn');
    else playErrorTone();
  };

  const failScan = (title: string, lotNo: string | null = null) => {
    showScan({ tone: 'error', title, lotNo });
  };

  const needsMoreLoad = (cart: IssueCart): boolean => {
    const load = cart.bags[0]?.lot.cart;
    const item = detail.data?.items.find((each) => each.itemId === cart.line.itemId);

    return load != null && isPartlyLoaded(load) && !load.closed && (item?.remainingQty ?? 0) > 0;
  };

  const scanCart = async (pickingCartId: number) => {
    const cart = carts.find((each) => each.id === pickingCartId);

    if (cart !== undefined) {
      if (everyScanned.has(cartKeyOf(cart.id))) {
        showScan({ tone: 'warning', title: t.cart.again, lotNo: null });
        return;
      }
      if (needsMoreLoad(cart)) {
        showScan({
          tone: 'error',
          title: t.cart.partlyLoaded,
          lotNo: null,
          pickItemCode: cart.line.itemCode ?? '',
        });
        return;
      }
      setScannedBags((prev) => new Set([...prev, cartKeyOf(cart.id)]));
      showScan({ tone: 'success', key: cartKeyOf(cart.id), lotNo: null });
      return;
    }

    setLooking(true);
    setNotice({ variant: 'info', title: t.scan.checking });

    try {
      const { statusCode, pickingOrderId } = await findCart(pickingCartId);
      if (latest.current.orderId !== orderId) return;
      if (statusCode !== 'READY') {
        failScan(statusCode === 'ISSUED' ? t.cart.issued : t.cart.voided);
      } else if (pickingOrderId !== orderId) {
        failScan(t.cart.otherOrder);
      } else {
        void detail.refetch();
        failScan(t.cart.scanAgain);
      }
    } catch {
      if (latest.current.orderId === orderId) failScan(t.cart.lookupFailed);
    } finally {
      setNotice(null);
      setLooking(false);
    }
  };

  const scanBag = (code: string) => {
    const pickingCartId = cartIdOfLabel(code);
    if (pickingCartId !== null) {
      void scanCart(pickingCartId);
      return;
    }
    if (
      openBags.some(
        ({ lot }) => lot.cart != null && (lot.lotNo === code || lot.splitFromLot?.lotNo === code),
      ) &&
      !looseBags.some(({ lot }) => lot.lotNo === code)
    ) {
      failScan(t.cart.useLabel, code);
      return;
    }

    const found = scanBagOf(code, lines, looseBags, everyScanned);

    if (found.kind === 'ok') {
      const keys = found.bags.map((bag) => bag.key);
      setScannedBags((prev) => new Set([...prev, ...keys]));
      setChosenBags((prev) => new Set([...prev].filter((key) => !keys.includes(key))));
      showScan({ tone: 'success', key: keys[0] ?? '', lotNo: code });
      return;
    }
    if (found.kind === 'again') {
      showScan({ tone: 'warning', title: t.bags.again, lotNo: code });
      return;
    }
    failScan(t.bags[found.kind], code);
  };

  const lookUp = async (code: string) => {
    setLooking(true);
    setNotice({ variant: 'info', title: t.scan.checking });

    try {
      const pickingCartId = cartIdOfLabel(code);
      if (pickingCartId !== null) {
        const { statusCode, pickingOrderId } = await findCart(pickingCartId);
        if (latest.current.orderId !== null) return;
        if (statusCode === 'READY') {
          openOrder(pickingOrderId);
        } else {
          setWaitingScans((prev) => prev.slice(1));
          fail(statusCode === 'ISSUED' ? t.cart.issued : t.cart.voided);
        }
        return;
      }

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
    if (detail.data === undefined || detail.isFetching) return;
    setWaitingScans((prev) => prev.slice(1));
    scanBag(code);
  });

  const receiveScan = (value: string) => {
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
    if (orderId !== null && detail.isError && !detail.isFetching) void detail.refetch();
    setWaitingScans((prev) => (prev.includes(code) ? prev : [...prev, code]));
  };
  const scanField = useScanField({ onScan: receiveScan });
  const scanFromSearch = (code: string) => {
    receiveScan(code);
    scanField.focus({ preventScroll: true });
  };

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
  useBackStep(dialog === 'more', () => {
    setDialog(null);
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
    setScanResult(null);

    try {
      const refreshed = await detail.refetch();
      if (refreshed.isError || refreshed.data === undefined) {
        setReview({ title: t.reviewFailed, lines: [] });
        return;
      }
      const now = refreshed.data;
      if (!isOpenOrder(now.order)) {
        playErrorTone();
        return;
      }
      const nowOpen = openBagsOf(
        now.lines,
        pendingIssueKeysOf(latest.current.pendingOf(t.record.issued), order.pickingOrderId),
      );
      const nowCarts = issueCartsOf(nowOpen);
      const goneCarts = chosenCarts.filter(
        (cart) => nowCarts.find((each) => each.id === cart.id)?.qty !== cart.qty,
      );
      const { kept, gone } = keepOpen(
        new Set(scannedLoose.map((bag) => bag.key)),
        nowOpen.filter((bag) => bag.lot.cart == null),
      );
      const sending = nowOpen.filter((bag) => kept.has(bag.key));
      const resized = sending.some(
        (bag) => scannedLoose.find((each) => each.key === bag.key)?.qty !== bag.qty,
      );
      if (gone.length > 0 || resized || goneCarts.length > 0) {
        const keptCarts = chosenCarts.filter((cart) => !goneCarts.includes(cart));
        setScannedBags(() => new Set([...kept, ...keptCarts.map((cart) => cartKeyOf(cart.id))]));
        setReview({
          title: t.bags.changed,
          lines: [
            ...goneCarts.map((cart) => t.cart.name(cart.number)),
            ...gone.map((key) => openBags.find((bag) => bag.key === key)?.lot.lotNo ?? key),
          ],
        });
        return;
      }
      const batchId = batchIdOf(order.pickingOrderId);
      const jobs: IssueJob[] = [];
      if (chosenCarts.length > 0) {
        jobs.push({
          carts: chosenCarts,
          bags: [],
          draft: toCartIssueDraft(
            now.order,
            chosenCarts.map((cart) => cart.id),
            batchId,
            new Date(),
            worker.workerNo,
          ),
        });
      }
      if (sending.length > 0) {
        jobs.push({
          carts: [],
          bags: sending,
          draft: toBagIssueDraft(
            now.order,
            sending,
            issueType,
            batchId,
            new Date(),
            worker.workerNo,
            bundled,
          ),
        });
      }
      const saved: IssueJob[] = [];

      for (const job of jobs) {
        try {
          await enqueue(job.draft);
        } catch {
          setSaveFailed(true);
          break;
        }
        saved.push(job);
        if (job.bags.length === 0) continue;
        await appendIssued({
          idempotencyKey: job.draft.idempotencyKey,
          pickingOrderId: order.pickingOrderId,
          lines: issuedLinesOf(job.draft),
        }).catch(() => undefined);
      }
      if (saved.length === 0) return;

      const result = await flush().catch(() => null);
      const keyOf = (job: IssueJob) => job.draft.idempotencyKey;
      const destination = destinationOf(now.order, t.orders.toWorkOrder);
      const whatOf = (some: IssueJob[]) =>
        [
          destination === NOT_SET ? '' : destination,
          sendingOf(
            some.reduce((sum, job) => sum + job.carts.length, 0),
            some.reduce((sum, job) => sum + job.bags.length, 0),
          ),
        ]
          .filter(Boolean)
          .join(' ');
      const savedKeys = new Set(
        saved.flatMap((job) => [
          ...job.carts.map((cart) => cartKeyOf(cart.id)),
          ...job.bags.map((bag) => bag.key),
        ]),
      );

      setScannedBags((prev) => new Set([...prev].filter((key) => !savedKeys.has(key))));

      const sentJobs = saved.filter((job) => result?.responses.has(keyOf(job)) === true);
      const isWaiting = saved.some((job) =>
        result?.remaining.some((each) => each.idempotencyKey === keyOf(job)),
      );
      const kind = result === null || isWaiting ? 'queued' : 'sent';

      if (kind === 'sent' || sentJobs.length > 0) {
        await queryClient.invalidateQueries({ queryKey: pickingKeys.orders() });
        await queryClient.invalidateQueries({
          queryKey: pickingKeys.order(order.pickingOrderId),
          refetchType: chosenCarts.length > 0 ? 'active' : 'none',
        });
        await queryClient.resetQueries({ queryKey: pickingKeys.stocks() });
      }

      const rejectedJobs = saved.filter(
        (job) =>
          result?.rejected.some((each) => each.entry.idempotencyKey === keyOf(job)) === true ||
          isRejected(keyOf(job)),
      );

      if (rejectedJobs.length > 0) {
        const failures = [...(result?.rejected ?? []), ...latest.current.rejected];
        const returnedCarts = rejectedJobs.flatMap((job) => job.carts);
        const returnedBags = rejectedJobs.flatMap((job) => job.bags);
        const rescan = (carts: IssueCart[], bags: Bag[]) => {
          setScannedBags(
            (prev) =>
              new Set([
                ...prev,
                ...carts.map((cart) => cartKeyOf(cart.id)),
                ...bags.map((bag) => bag.key),
              ]),
          );
        };
        const after = await detail.refetch();
        const left =
          after.isError || after.data === undefined ? null : openBagsOf(after.data.lines);

        if (left !== null) {
          const leftCarts = issueCartsOf(left);
          const keptCarts = returnedCarts.filter(
            (cart) => leftCarts.find((each) => each.id === cart.id)?.qty === cart.qty,
          );
          const keptBags = returnedBags.filter(
            (bag) => left.find((each) => each.key === bag.key)?.qty === bag.qty,
          );
          const taken = [
            ...returnedCarts.filter((cart) => !keptCarts.includes(cart)).map(cartLabelOf),
            ...returnedBags.filter((bag) => !keptBags.includes(bag)).map((bag) => bag.lot.lotNo),
          ];

          if (taken.length > 0) {
            rescan(keptCarts, keptBags);
            await dismissRejected(
              ...failures
                .filter((each) =>
                  rejectedJobs.some((job) => keyOf(job) === each.entry.idempotencyKey),
                )
                .map((each) => each.entry.id),
            ).catch(() => undefined);
            setReview({ title: t.bags.takenElsewhere, lines: taken });
            if (sentJobs.length > 0) {
              workResult.show({ tone: 'done', title: t.issueScreen.sent(whatOf(sentJobs)) });
            }
            return;
          }
        }
        rescan(returnedCarts, returnedBags);
        setOutcome({
          kind: 'rejected',
          sent: sentJobs.length === 0 ? null : whatOf(sentJobs),
          errors: [
            ...new Set(
              rejectedJobs.flatMap((job) => {
                const failure = failures.find((each) => each.entry.idempotencyKey === keyOf(job));
                if (failure === undefined) return [];
                return job.carts.length > 0
                  ? reasonsOf(failure.error)
                  : issueErrorsOf(failure.error, issuedLinesOf(job.draft), now.lines);
              }),
            ),
          ],
        });
        return;
      }

      const looseJob = saved.find((job) => job.bags.length > 0);
      const response = looseJob === undefined ? null : result?.responses.get(keyOf(looseJob));
      const scannedLotNos = new Set(looseJob?.bags.map((bag) => bag.lot.lotNo));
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

      if (looseJob !== undefined && (bundled || splits.length > 0)) {
        setOutcome({
          kind,
          issueNo: goodsIssueNoOf(response),
          bags: looseJob.bags.length,
          bundleLabels: bundled ? bundleLabelCountOf(issuedLinesOf(looseJob.draft)) : 0,
          splits: bundled ? [] : splits,
        });
        return;
      }

      const stays =
        chosenCarts.length > 0 &&
        (saved.length < jobs.length ||
          nowCarts.length > chosenCarts.length ||
          nowOpen.some((bag) => bag.lot.cart == null && !savedKeys.has(bag.key)));
      const what = whatOf(saved);
      if (stays) setIssuedOrderId(order.pickingOrderId);
      else openOrder(null);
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

  const requestIssue = (bundled: boolean) => {
    if (scannedLoose.length > 0 && leftCount > 0) {
      setDialog(bundled ? 'partialBundle' : 'partial');
    } else {
      void issue(bundled);
    }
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
            onRepick={(pickingOrderId, itemCodes) => {
              void navigate('/material-picking', { state: { pickingOrderId, itemCodes } });
            }}
            onReissue={(pickingOrderId) => {
              setPanel(null);
              openOrder(pickingOrderId);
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
          onScan={scanFromSearch}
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

  const uomOf = (uomId: number) => uomLabelOf(uoms.data, uomId);
  const listedOrder = orders.data?.find((each) => each.pickingOrderId === orderId);
  const otherActions = [
    {
      icon: 'inventory_2',
      label: t.submitBundle,
      disabled: issueLocked || scannedLoose.length === 0,
      onSelect: () => {
        requestIssue(true);
      },
    },
    {
      icon: 'edit',
      label: t.bags.fix,
      disabled: busy || openBags.length === 0 || pendingUnpick || queuedPicks || queuedIssues > 0,
      onSelect: () => {
        setNotice(null);
        setScanResult(null);
        setFixing(true);
      },
    },
  ];

  return (
    <div className="picking-out picking-out--issue with-bottom-action-bar">
      {scanHead}
      <ScanCard result={scanResult} row={scannedRow} uomOf={uomOf}>
        {scanResult?.tone !== 'error' || scanResult.pickItemCode === undefined ? null : (
          <Link
            to="/material-picking"
            state={{ pickingOrderId: orderId, itemCodes: [scanResult.pickItemCode] }}
            className="screen-notice__action"
          >
            {t.cart.toPicking}
          </Link>
        )}
      </ScanCard>
      {isClosed ? <AlertBanner variant="error" title={t.orders.closed} /> : null}
      {pendingUnpick && !busy ? (
        <AlertBanner variant="warning" title={t.bags.lockedUnpick} />
      ) : null}
      {queuedPicks && !busy ? <AlertBanner variant="warning" title={t.bags.lockedPicks} /> : null}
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
      {detail.isError ? (
        <FailureBanner variant="error" title={failureText(detail.error, t.lines.loadFailed)} />
      ) : null}
      {order !== null && openBags.length === 0 ? (
        isClosed ? null : (
          <EmptyList compact text={t.bags.noneOpen} />
        )
      ) : fixing ? (
        <BagCheck
          groups={bagGroupsOf(openBags)}
          scanned={everyScanned}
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
      ) : detail.isPending || order !== null ? (
        <IssueTable
          order={order ?? listedOrder ?? null}
          rows={rows}
          loading={detail.isPending}
          currentKey={scannedRow?.key ?? null}
          uomOf={uomOf}
          onInfoClosed={() => {
            scanField.focus({ preventScroll: true });
          }}
          onScan={scanFromSearch}
        />
      ) : null}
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
            label: t.bags.fixSubmit,
            note: chosenBags.size === 0 ? undefined : t.bags.fixCount(chosenBags.size),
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
          primary={{
            label: t.bags.issue,
            note: chosenCarts.length + scannedLoose.length === 0 ? undefined : sendingText,
            busy: busy && !bundling,
            disabled: issueLocked,
            onClick: () => {
              requestIssue(false);
            },
          }}
          secondary={{
            label: t.bags.more,
            menuOpen: dialog === 'more',
            busy: busy && bundling,
            disabled: otherActions.every((action) => action.disabled),
            onClick: () => {
              setDialog('more');
            },
          }}
        />
      )}
      {dialog === 'more' ? (
        <ActionMenu
          aboveBottomBar
          label={t.bags.more}
          items={otherActions}
          onClose={() => {
            setDialog(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={dialog === 'partial' || dialog === 'partialBundle'}
        title={t.bags.partialTitle(leftText)}
        cancelLabel={t.bags.issue}
        cancelNote={t.bags.partialCount(
          scannedLoose.length,
          looseBags.length,
          chosenCarts.length,
          carts.length,
        )}
        proceedLabel={t.bags.keepScanning}
        onCancel={() => {
          setDialog(null);
          void issue(dialog === 'partialBundle');
        }}
        onProceed={keepScanning}
        onClose={keepScanning}
        onKeyDown={ignoreScannerEnter}
      >
        <p className="picking-out__note">{t.bags.partialBody(sendingText)}</p>
        <p className="picking-out__note">{t.bags.partialLeft}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'fix'}
        title={t.bags.fixTitle(chosenBags.size)}
        cancelLabel={t.bags.fixCancel}
        proceedLabel={t.bags.fixSubmit}
        proceedNote={t.bags.fixCount(chosenBags.size)}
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
