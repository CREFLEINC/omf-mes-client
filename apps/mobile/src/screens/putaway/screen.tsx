import { IconButton, AlertBanner, Chip, Icon, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { useAdvanceTo } from '../../patterns/advance-to';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { EmptyList } from '../../patterns/empty-list';
import { Button } from '../../patterns/button';
import { playErrorTone } from '../../patterns/error-tone';
import { ListLoading } from '../../patterns/list-loading';
import { StickyListHead } from '../../patterns/sticky-list-head';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { matchingItemsOf } from '../../patterns/matching-items';
import { signal } from '../../patterns/scan-feedback';
import { uomLabelOf, useItemCodes, useItemLabels, useUomCodes } from '../../patterns/masters';
import { referenceLabel } from '../../patterns/reference';
import { useOutbox } from '../../patterns/outbox';
import { RejectedNotice } from '../../patterns/rejected-notice';
import { useScanField } from '../../patterns/use-scan-field';
import { ScanZone } from '../../patterns/scan-zone';
import { TASK_FACTS, TaskRoute } from '../../patterns/task-facts';
import { QtyAmount, WorkCard } from '../../patterns/work-card';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { useWorkerId } from '../../patterns/workers';
import { locationNameOrCode } from '../../patterns/location-label';
import {
  useLocationByCode,
  useLocationNameOf,
  useLocations,
  type Location,
} from '../../patterns/locations';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import {
  putawayKeys,
  useFindTasksByLot,
  useInboundLotDetails,
  useLookupPendingLot,
  usePendingLots,
  usePutawayTasks,
  useTaskLotNo,
} from './queries';
import {
  errorCodesOf,
  groupPendingLots,
  rejectionTextOf,
  reasonTextOf,
  type PendingLot,
  type PendingLotGroup,
  type PendingLotLookup,
} from './direct';
import { PendingLotPanel, type DirectRecorded, type DirectSummary } from './pending-lot-panel';
import { PendingLotPick } from './pending-lot-pick';
import { PendingLotTable } from './pending-lot-table';
import { PutAwayPlace } from './put-away-place';
import {
  ANYWHERE,
  MATCHED,
  NOT_ALLOWED,
  allowedSummaryOf,
  canComplete,
  lotMatches,
  scansLocation,
  toOutboxDraft,
  verdictOf,
  type AllowedNameOf,
  type PutawayTask,
  movedNoteOf,
  originOf,
} from './putaway';
import './screen.css';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';

const t = messages.putaway;
const d = messages.putaway.direct;
const required = messages.common.required;

type Outcome = 'queued' | 'sent' | 'rejected';

interface Registered {
  key: string;
  lotNo: string;
  itemCode: string;
  placeName: string;
  qty: string;
  outcome: Outcome;
  note: string | null;
  mode?: string | null;
  reason?: string | null;
  lines?: string[];
  count?: { done: number; total: number };
}

type LotLookup =
  | { code: string; kind: 'finding' | 'failed' | 'notLot' | 'none' }
  | { code: string; kind: 'many'; lotNo: string; tasks: PutawayTask[] }
  | { code: string; kind: 'reason'; reasonCode: string; putAway: PendingLotLookup['putAway'] };

type OpenedLot = PendingLotLookup & {
  lot: PendingLot;
  more: PendingLot[];
  nextScans: readonly string[];
};

export const PutawayScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { enqueue, flush, isRejected } = useOutbox();
  const { worker } = useWorkerSession();

  const [task, setTask] = useState<PutawayTask | null>(null);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [confirmedOutside, setConfirmedOutside] = useState(false);
  const [scannedLot, setScannedLot] = useState<string | null>(null);
  const [scanSeq, setScanSeq] = useState(0);
  const [registered, setRegistered] = useState<Registered[]>([]);
  const [byLot, setByLot] = useState(false);
  const [lookup, setLookup] = useState<LotLookup | null>(null);
  const [pendingLot, setPendingLot] = useState<OpenedLot | null>(null);
  const [pickGroup, setPickGroup] = useState<PendingLotGroup | null>(null);
  const [itemTerm, setItemTerm] = useState<string | null>(null);
  const lookupPendingLot = useLookupPendingLot();
  const [lastRecorded, setLastRecorded] = useState<Registered | null>(null);
  const lookupSeq = useRef(0);
  const findingCode = useRef<string | null>(null);
  const nextScans = useRef<string[]>([]);
  const findTasksByLot = useFindTasksByLot();
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);
  const locationSection = useRef<HTMLElement | null>(null);
  const lotSection = useRef<HTMLElement | null>(null);

  const workerId = useWorkerId(worker?.workerNo ?? null);
  const tasks = usePutawayTasks(workerId.data ?? null);
  const pendingLots = usePendingLots(workerId.data ?? null);
  const pendingGroups =
    pendingLots.data === undefined ? [] : groupPendingLots(pendingLots.data.items);
  const shownGroups = matchingItemsOf(pendingGroups, itemTerm ?? '');
  const lotsLoading =
    worker !== null && !workerId.isError && workerId.data !== null && pendingLots.isPending;
  const inboundLotOf = useInboundLotDetails(
    pendingGroups.flatMap((group) =>
      group.inboundLotId === undefined ? [] : [group.inboundLotId],
    ),
  );
  const pendingMembership = pendingLots.data?.items
    .map((lot) => lot.lotId)
    .sort((a, b) => a - b)
    .join(',');
  const previousMembership = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (pendingMembership === undefined) return;
    const previous = previousMembership.current;
    previousMembership.current = pendingMembership;
    if (previous !== undefined && previous !== pendingMembership) {
      void queryClient.invalidateQueries({ queryKey: putawayKeys.inboundLots });
    }
  }, [pendingMembership, queryClient]);

  const locations = useLocations(task?.warehouseId ?? null);
  const byCode = useLocationByCode(task?.warehouseId ?? null, scanned);
  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);
  const shownTasks = lookup?.kind === 'many' ? lookup.tasks : (tasks.data ?? []);
  const itemIds = [...(tasks.data ?? []), ...(lookup?.kind === 'many' ? lookup.tasks : [])].map(
    (each) => each.itemId,
  );
  const itemLabels = useItemLabels(itemIds);
  const itemCode = useItemCodes(itemIds, (item) =>
    messages.common.reference.named(item.itemName, item.itemCode),
  );
  const lotNo = useTaskLotNo(task?.lotId ?? null);

  const listedNameOf = useLocationNameOf(
    shownTasks.flatMap((each) => each.allowedLocations.slice(0, 1).map((one) => one.locationId)),
  );
  const placeOf = (locationId: number | null | undefined): string => {
    const found = locations.data?.find((each) => each.locationId === locationId);

    return found === undefined ? '' : locationNameOrCode(found);
  };
  const allowedNameOf: AllowedNameOf = (allowed) =>
    placeOf(allowed.locationId) || listedNameOf(allowed);

  const location: Location | null =
    pickedId === null
      ? (byCode.data ?? null)
      : (locations.data?.find((each) => each.locationId === pickedId) ?? null);

  const verdict = task === null || location === null ? null : verdictOf(task, location);

  const outsideUnconfirmed = verdict === NOT_ALLOWED && !confirmedOutside;

  const locationSettled =
    location !== null &&
    (verdict === MATCHED || verdict === ANYWHERE || (verdict === NOT_ALLOWED && confirmedOutside));

  const ready = canComplete({
    task,
    location,
    lotNo: lotNo.data ?? null,
    scannedLot,
    hasWorker: worker !== null,
    confirmedOutside,
  });

  const locationBlocked =
    scanned !== null && ((byCode.isSuccess && byCode.data === null) || verdict === NOT_ALLOWED);

  useEffect(() => {
    if (locationBlocked) {
      playErrorTone();
    }
  }, [locationBlocked, scanSeq]);

  const locationAccepted =
    !byLot &&
    scanned !== null &&
    location !== null &&
    (verdict === MATCHED || verdict === ANYWHERE);

  useEffect(() => {
    if (locationAccepted) {
      signal('confirm');
    }
  }, [locationAccepted, scanSeq]);

  const scanResolved =
    task !== null &&
    scansLocation(task, locations.data) &&
    scanned !== null &&
    location !== null &&
    !outsideUnconfirmed;

  const rescanButton = (
    <Button variant="outlined" size="lg" onClick={() => rescanLocation()}>
      {t.location.rescan}
    </Button>
  );
  const lotMatched = scannedLot !== null && lotMatches(lotNo.data ?? null, scannedLot);

  const verdictClass = (withAction: boolean): string =>
    withAction ? 'putaway__verdict putaway__verdict--action' : 'putaway__verdict';

  const toTemporaryPutaway = () => {
    void navigate('/temporary-putaway', { state: { task } });
  };

  const rescanLocation = () => {
    setScanned(null);
    setPickedId(null);
    setConfirmedOutside(false);
  };

  const scanLocation = (code: string) => {
    setScanned(code);
    setScanSeq((seq) => seq + 1);
    setPickedId(null);
    setConfirmedOutside(false);
  };

  const clearScans = () => {
    setPickedId(null);
    setScanned(null);
    setConfirmedOutside(false);
    setScannedLot(null);
  };

  const openTask = (each: PutawayTask, lotNoFromList: string | null) => {
    setTask(each);
    clearScans();
    setSaveFailed(false);
    setLastRecorded(null);
    setByLot(lotNoFromList !== null);
    if (lotNoFromList !== null) {
      queryClient.setQueryData(putawayKeys.lotNo(each.lotId), lotNoFromList);
      setScannedLot(lotNoFromList);
    }
  };

  const closeTask = () => {
    setTask(null);
    setByLot(false);
    clearScans();
  };

  const openLot = async (code: string, more: PendingLot[] = []) => {
    if (code === '') {
      return;
    }

    lookupSeq.current += 1;
    const seq = lookupSeq.current;
    setLastRecorded(null);
    setLookup({ code, kind: 'finding' });

    const settle = (next: LotLookup) => {
      setLookup(next);
      playErrorTone();
    };

    let checked: PendingLotLookup;
    try {
      checked = await lookupPendingLot(code);
    } catch {
      if (seq === lookupSeq.current) {
        settle({ code, kind: 'failed' });
      }
      return;
    }

    if (seq !== lookupSeq.current) {
      return;
    }

    if (!checked.found) {
      settle({ code, kind: 'notLot' });
      return;
    }

    if (checked.eligible && checked.lot !== undefined) {
      setLookup(null);
      setPendingLot({
        ...checked,
        lot: checked.lot,
        more,
        nextScans: nextScans.current.splice(0),
      });
      signal('confirm');
      return;
    }

    const reasonCode = checked.reasonCode ?? 'NOT_INBOUND';
    if (reasonCode !== 'HAS_TASK' && reasonCode !== 'NOT_INBOUND') {
      settle({ code, kind: 'reason', reasonCode, putAway: checked.putAway });
      return;
    }

    let found: Awaited<ReturnType<typeof findTasksByLot>>;
    try {
      found = await findTasksByLot(code);
    } catch {
      if (seq === lookupSeq.current) {
        settle({ code, kind: 'failed' });
      }
      return;
    }

    if (seq !== lookupSeq.current) {
      return;
    }

    const [only, ...rest] = found.tasks;
    if (found.lotNo === null) {
      settle({ code, kind: 'notLot' });
    } else if (only === undefined) {
      settle(
        reasonCode === 'NOT_INBOUND'
          ? { code, kind: 'reason', reasonCode, putAway: undefined }
          : { code, kind: 'none' },
      );
    } else if (rest.length === 0) {
      setLookup(null);
      openTask(only, found.lotNo);
      signal('confirm');
      const place = nextScans.current.splice(0).at(-1);
      if (place !== undefined) scanLocation(place);
    } else {
      setLookup({ code, kind: 'many', lotNo: found.lotNo, tasks: found.tasks });
      signal('warn');
    }
  };

  const lookUpLot = async (code: string, more: PendingLot[] = []): Promise<void> => {
    if (code === '') return;

    findingCode.current = code;
    const finding = openLot(code, more);
    const seq = lookupSeq.current;
    await finding;
    if (seq !== lookupSeq.current) return;

    findingCode.current = null;
    const next = nextScans.current.shift();
    if (next !== undefined) await lookUpLot(next);
  };

  const scanListLot = (code: string): void => {
    if (findingCode.current === null) {
      void lookUpLot(code);
      return;
    }
    if (code !== '' && code !== findingCode.current && !nextScans.current.includes(code)) {
      nextScans.current.push(code);
    }
  };

  const openGroup = (group: PendingLotGroup) => {
    const [only, ...rest] = group.lots;

    if (only === undefined) {
      return;
    }

    if (rest.length === 0) {
      void lookUpLot(only.lotNo);
      return;
    }

    setPickGroup(group);
  };

  const directRecorded = async (recorded: DirectRecorded[], summary: DirectSummary) => {
    setRegistered((prev) => [...prev, ...recorded]);
    setLastRecorded(summary);
    setPendingLot(null);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: putawayKeys.pendingLots(workerId.data ?? null) }),
      queryClient.invalidateQueries({ queryKey: putawayKeys.tasks(workerId.data ?? null) }),
      queryClient.invalidateQueries({ queryKey: putawayKeys.inboundLots }),
    ]);
  };

  const listLotField = useScanField({
    onScan: (value) => {
      scanListLot(value.trim());
    },
  });

  const locationField = useScanField({
    onScan: (value) => {
      scanLocation(value.trim());
    },
  });

  const lotField = useScanField({
    onScan: (value) => {
      const taken = value.trim();
      setScannedLot(taken);

      if (lotMatches(lotNo.data ?? null, taken)) {
        signal('confirm');
      } else {
        playErrorTone();
      }
    },
  });

  useAdvanceTo(task !== null, locationSection);
  useAdvanceTo(locationSettled, lotSection);

  useBackStep(task !== null && locationSettled, clearScans);
  useBackStep(task !== null && !locationSettled, closeTask);
  useBackStep(task === null && pendingLot === null && lookup?.kind === 'many', () => {
    setLookup(null);
  });
  useBackStep(pickGroup !== null, () => {
    setPickGroup(null);
  });

  const complete = async () => {
    if (task === null || location === null || worker === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    const entry = toOutboxDraft(task, location, new Date(), worker.workerNo);
    const row = {
      key: entry.idempotencyKey,
      lotNo: lotNo.data ?? '',
      itemCode: itemLabels.get(task.itemId)?.itemCode ?? '',
      placeName: locationNameOrCode(location),
      qty: `${String(task.taskQty)} ${uomOf(task.uomId)}`,
    };

    try {
      try {
        await enqueue(entry);
      } catch {
        setSaveFailed(true);
        playErrorTone();
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === entry.idempotencyKey;

      const outcome: Outcome =
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(entry.idempotencyKey)
          ? 'rejected'
          : result === null || result.remaining.some(mine)
            ? 'queued'
            : 'sent';

      const note =
        outcome === 'sent'
          ? movedNoteOf(task, result?.responses.get(entry.idempotencyKey), uomOf(task.uomId))
          : null;
      const rejection = result?.rejected.find((each) => mine(each.entry));
      const reason =
        outcome === 'rejected' && rejection !== undefined
          ? rejectionTextOf(errorCodesOf(rejection.error))
          : null;
      if (outcome === 'rejected') {
        playErrorTone();
      } else {
        signal(outcome === 'sent' ? 'confirm' : 'warn');
      }

      setRegistered((prev) => [...prev, { ...row, outcome, note, reason }]);
      setLastRecorded({ ...row, outcome, note, reason });
      setLookup(null);

      await queryClient.invalidateQueries({ queryKey: putawayKeys.tasks(workerId.data ?? null) });
      closeTask();
    } finally {
      inFlight.current = false;
    }
  };

  useEffect(() => {
    if (byLot && ready) {
      void complete();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 판정이 서거나 다시 스캔했을 때만 돈다
  }, [byLot, ready, scanSeq, pickedId]);

  const taskFields = (each: PutawayTask, extra?: ReactNode) => (
    <div className="putaway__task-main">
      {each.originCode === 'REPLENISHMENT_RECEIPT' || each.originCode === 'MATERIAL_RETURN' ? (
        <p className="putaway__origin">{`${t.tasks.originLabel} ${originOf(each)}`}</p>
      ) : null}
      <dl className={`putaway__task-fields ${TASK_FACTS}`}>
        <div>
          <dt>{t.tasks.itemLabel}</dt>
          <dd>
            <strong>{referenceLabel(itemCode(each.itemId))}</strong>
          </dd>
        </div>
        <div>
          <dt>{t.tasks.taskNoLabel}</dt>
          <dd>{each.putawayTaskNo}</dd>
        </div>
        <div>
          <dt>{t.tasks.qtyLabel}</dt>
          <dd>{`${String(each.taskQty)} ${uomOf(each.uomId)}`}</dd>
        </div>
        {extra}
      </dl>
    </div>
  );

  const allowedField = (each: PutawayTask) => (
    <div>
      <dt>{t.tasks.allowedLabel}</dt>
      <dd>{allowedSummaryOf(each, allowedNameOf) ?? t.tasks.anywhere}</dd>
    </div>
  );

  const recordLock =
    task === null || ready
      ? undefined
      : !locationSettled
        ? t.locked.location
        : !lotMatched
          ? t.locked.lot
          : undefined;

  const failed = registered.filter((each) => each.outcome === 'rejected');
  const doneRow = (each: Registered) => (
    <li key={each.key}>
      <Icon
        name={each.outcome === 'rejected' ? 'error' : 'check_circle'}
        size={20}
        className="putaway__done-icon"
      />
      <span data-full-lot={each.lotNo} className="putaway__scanned">
        {t.done.row(each.lotNo, each.placeName, each.qty)}
        {each.note === null || each.mode !== undefined ? null : (
          <span className="putaway__moved-note">{each.note}</span>
        )}
      </span>
      <span className="putaway__done-chips">
        {each.mode === undefined || each.mode === null ? null : <Chip>{each.mode}</Chip>}
        {each.outcome === 'rejected' ? (
          <Chip status="error">{t.rejected.title}</Chip>
        ) : each.outcome === 'queued' ? (
          <Chip status="warning">{t.queued.title}</Chip>
        ) : (
          <Chip status="success">{t.sent.title}</Chip>
        )}
      </span>
    </li>
  );

  const dismissLookup = {
    onDismiss: () => {
      setLookup(null);
    },
    dismissLabel: t.result.close,
  };

  return (
    <div className="putaway with-bottom-action-bar">
      {pendingLot !== null && worker !== null ? (
        <PendingLotPanel
          key={pendingLot.lot.lotId}
          found={pendingLot}
          more={pendingLot.more}
          nextScans={pendingLot.nextScans}
          workerNo={worker.workerNo}
          onClose={() => setPendingLot(null)}
          onRecorded={(recorded, summary) => void directRecorded(recorded, summary)}
        />
      ) : task === null ? (
        <section className="putaway__section">
          {workerId.data === null || workerId.isError ? null : (
            <ScanZone
              field={listLotField}
              label={t.lotScan.label}
              prompt={d.lotScanPrompt}
              checking={lookup?.kind === 'finding' ? d.finding : null}
            />
          )}
          {workerId.isError ? (
            <FailureBanner
              variant="error"
              title={failureText(workerId.error, t.worker.loadFailed)}
            />
          ) : null}
          {workerId.isSuccess && workerId.data === null ? (
            <AlertBanner variant="warning" title={t.worker.notFound(worker?.workerNo ?? '')} />
          ) : null}

          {tasks.isError ? (
            <FailureBanner variant="error" title={failureText(tasks.error, t.tasks.loadFailed)} />
          ) : null}
          {lastRecorded === null ? null : (
            <AlertBanner
              variant={
                lastRecorded.outcome === 'rejected'
                  ? 'error'
                  : lastRecorded.outcome === 'queued'
                    ? 'info'
                    : 'success'
              }
              title={
                lastRecorded.outcome === 'rejected'
                  ? lastRecorded.count !== undefined && lastRecorded.count.done > 0
                    ? d.partial(
                        lastRecorded.placeName,
                        lastRecorded.count.done,
                        lastRecorded.count.total,
                      )
                    : t.result.rejected(lastRecorded.placeName)
                  : lastRecorded.outcome === 'queued'
                    ? t.result.queued(lastRecorded.placeName)
                    : t.result.sent(lastRecorded.placeName)
              }
              onDismiss={() => {
                setLastRecorded(null);
              }}
              dismissLabel={t.result.close}
            >
              <span className="putaway__verdict-line">
                {t.result.item(lastRecorded.itemCode, lastRecorded.qty)}
              </span>
              {lastRecorded.reason === undefined || lastRecorded.reason === null ? null : (
                <span className="putaway__verdict-line">{lastRecorded.reason}</span>
              )}
              {(lastRecorded.lines ?? []).map((line) => (
                <span key={line} className="putaway__verdict-line">
                  {line}
                </span>
              ))}
              {lastRecorded.note === null || lastRecorded.mode !== undefined ? null : (
                <span className="putaway__verdict-line">{lastRecorded.note}</span>
              )}
            </AlertBanner>
          )}
          {lookup?.kind === 'failed' ? (
            <AlertBanner variant="error" title={d.findFailed} {...dismissLookup}>
              <span className="putaway__verdict-line putaway__scanned">{lookup.code}</span>
            </AlertBanner>
          ) : null}
          {lookup?.kind === 'reason' ? (
            <AlertBanner
              className="putaway__verdict"
              variant="error"
              title={reasonTextOf(lookup.reasonCode) ?? lookup.reasonCode}
              {...dismissLookup}
            >
              {lookup.putAway === undefined ? null : <PutAwayPlace putAway={lookup.putAway} />}
            </AlertBanner>
          ) : null}
          {lookup?.kind === 'notLot' ? (
            <AlertBanner variant="error" title={t.lotScan.notLot} {...dismissLookup}>
              <span className="putaway__verdict-line putaway__scanned">{lookup.code}</span>
            </AlertBanner>
          ) : null}
          {lookup?.kind === 'none' ? (
            <AlertBanner
              className="putaway__verdict"
              variant="error"
              title={t.lotScan.none}
              {...dismissLookup}
            >
              <span className="putaway__verdict-line">{t.lotScan.noneHint}</span>
            </AlertBanner>
          ) : null}
          {lookup?.kind === 'many' ? (
            <AlertBanner
              className="putaway__verdict putaway__verdict--action"
              variant="info"
              title={t.lotScan.many(String(lookup.tasks.length))}
              action={
                <Button variant="outlined" size="lg" onClick={() => setLookup(null)}>
                  {t.lotScan.showAll}
                </Button>
              }
            >
              <span data-full-lot={lookup.lotNo} className="putaway__scanned">
                {lookup.lotNo}
              </span>
            </AlertBanner>
          ) : null}

          {lookup?.kind === 'many' ? null : (
            <>
              {pendingLots.isError ? (
                <FailureBanner
                  variant="error"
                  title={failureText(pendingLots.error, d.lotsLoadFailed)}
                />
              ) : null}
              {!lotsLoading && pendingGroups.length === 0 ? null : (
                <>
                  <StickyListHead term={itemTerm}>
                    <div className="item-filter__title">
                      <h2 className="list-title">
                        {d.lotsLegend}
                        {lotsLoading ? null : (
                          <span className="list-title__count">
                            {d.count(
                              String(
                                shownGroups.reduce((sum, group) => sum + group.lots.length, 0),
                              ),
                            )}
                          </span>
                        )}
                      </h2>
                      <ItemFilterButton term={itemTerm} onTerm={setItemTerm} />
                    </div>
                    {itemTerm === null ? null : (
                      <ItemSearch
                        term={itemTerm}
                        onTerm={setItemTerm}
                        onScan={(lotNo) => {
                          void lookUpLot(lotNo);
                        }}
                      />
                    )}
                  </StickyListHead>
                  {shownGroups.length === 0 && !lotsLoading ? (
                    <p className="putaway__note">{messages.common.itemFilter.noMatch}</p>
                  ) : (
                    <PendingLotTable
                      groups={shownGroups}
                      loading={lotsLoading}
                      detailOf={inboundLotOf}
                      onOpen={openGroup}
                    />
                  )}
                  {pickGroup === null ? null : (
                    <PendingLotPick
                      group={pickGroup}
                      onPick={(picked) => {
                        setPickGroup(null);
                        const [first, ...rest] = picked;
                        if (first !== undefined) {
                          void lookUpLot(first.lotNo, rest);
                        }
                      }}
                      onDismiss={() => {
                        setPickGroup(null);
                      }}
                    />
                  )}
                </>
              )}
              {tasks.isSuccess &&
              tasks.data.length === 0 &&
              pendingLots.isSuccess &&
              pendingLots.data.items.length === 0 ? (
                <EmptyList text={d.none} />
              ) : null}
              {tasks.data === undefined || tasks.data.length === 0 ? null : (
                <h2>{d.tasksLegend}</h2>
              )}
            </>
          )}

          <ul className="list-box list-box--rows">
            {shownTasks.map((each) => (
              <li key={each.putawayTaskId}>
                <button
                  type="button"
                  className="putaway__task"
                  onClick={() => {
                    const lotNoFromList = lookup?.kind === 'many' ? lookup.lotNo : null;
                    setLookup(null);
                    openTask(each, lotNoFromList);
                  }}
                >
                  {taskFields(each, allowedField(each))}
                  <Icon name="chevron_right" size={24} className="putaway__chevron" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <WorkCard
            label={itemLabels.get(task.itemId)?.itemCode ?? referenceLabel(itemCode(task.itemId))}
            status={{
              tone: 'idle',
              title: byLot || !locationSettled ? t.location.legend : t.lot.legend,
            }}
            action={
              <IconButton icon="list" size="md" aria-label={t.tasks.change} onClick={closeTask} />
            }
            item={{
              code: itemLabels.get(task.itemId)?.itemCode ?? referenceLabel(itemCode(task.itemId)),
              name: itemLabels.get(task.itemId)?.itemName ?? '',
              lot:
                lotNo.data === undefined ? null : (
                  <span data-full-lot={lotNo.data}>{t.lot.expected(lotNo.data)}</span>
                ),
            }}
          >
            <QtyAmount qty={task.taskQty} unitName={uomOf(task.uomId)} />
            <TaskRoute
              from={
                placeOf(task.fromLocationId) === ''
                  ? undefined
                  : t.tasks.from(placeOf(task.fromLocationId))
              }
              to={
                allowedSummaryOf(task, allowedNameOf) === null
                  ? undefined
                  : t.tasks.allowed(allowedSummaryOf(task, allowedNameOf) ?? '')
              }
              missing={t.tasks.anywhere}
            />
            {task.allowedLocations.length < 2 ? null : (
              <p className="putaway__note">
                {t.tasks.allowedAll(task.allowedLocations.map(allowedNameOf).join(', '))}
              </p>
            )}
          </WorkCard>

          {!byLot || scannedLot === null ? null : (
            <section className="putaway__section">
              <h2 className="putaway__step-title">
                <span className="putaway__step-badge" aria-hidden="true">
                  1
                </span>
                {t.lotScan.legend}
              </h2>
              <AlertBanner
                className={verdictClass(false)}
                variant="success"
                title={<span data-full-lot={scannedLot}>{scannedLot}</span>}
              >
                {t.lotScan.fromList}
              </AlertBanner>
            </section>
          )}

          <section className="putaway__section" ref={locationSection}>
            <h2 className="putaway__step-title">
              <span className="putaway__step-badge" aria-hidden="true">
                {byLot ? 2 : 1}
              </span>
              {t.location.legend}
            </h2>
            {locations.isPending ? <ListLoading label={t.location.loading} /> : null}
            {locations.isError ? (
              <FailureBanner
                variant="error"
                title={failureText(locations.error, t.location.loadFailed)}
              />
            ) : null}
            {locations.isSuccess && locations.data.length === 0 ? (
              <AlertBanner variant="warning" title={t.location.none} />
            ) : null}

            {scansLocation(task, locations.data) ? (
              scanResolved ? null : (
                <>
                  <ScanZone
                    inline
                    field={locationField}
                    label={required(t.location.scanLabel)}
                    prompt={t.location.scanPlaceholder}
                    error={
                      scanned !== null && byCode.isSuccess && byCode.data === null
                        ? t.location.notFound(scanned)
                        : undefined
                    }
                  />
                  {byCode.isError ? (
                    <FailureBanner
                      variant="error"
                      title={failureText(byCode.error, t.location.loadFailed)}
                    />
                  ) : null}
                </>
              )
            ) : locations.data === undefined ? null : (
              <div className="putaway__field">
                <label htmlFor="putaway-location">{required(t.location.pickLabel)}</label>
                <Select
                  id="putaway-location"
                  placeholder={t.location.pickPlaceholder}
                  size="xl"
                  value={pickedId === null ? null : String(pickedId)}
                  onChange={(value) => {
                    setScanned(null);
                    setPickedId(Number(value));
                  }}
                  options={locations.data
                    .filter(
                      (each) =>
                        task.allowedLocations.length === 0 ||
                        task.allowedLocations.some((one) => one.locationId === each.locationId),
                    )
                    .map((each) => ({
                      value: String(each.locationId),
                      label: locationNameOrCode(each),
                    }))}
                />
              </div>
            )}

            {location === null ? null : (
              <>
                {verdict === MATCHED ? (
                  <AlertBanner
                    className={verdictClass(scanResolved)}
                    variant="success"
                    title={locationNameOrCode(location)}
                    action={scanResolved ? rescanButton : undefined}
                  >
                    {t.verdict.matched}
                  </AlertBanner>
                ) : null}

                {verdict === NOT_ALLOWED ? (
                  <AlertBanner
                    className="putaway__verdict putaway__verdict--action"
                    variant={confirmedOutside ? 'info' : 'warning'}
                    title={locationNameOrCode(location)}
                    action={
                      confirmedOutside ? (
                        rescanButton
                      ) : (
                        <Button variant="outlined" size="lg" onClick={toTemporaryPutaway}>
                          {t.verdict.temporaryMove}
                        </Button>
                      )
                    }
                  >
                    {confirmedOutside ? (
                      <span className="putaway__verdict-line">{t.verdict.outsideConfirmed}</span>
                    ) : (
                      <>
                        <span className="putaway__verdict-line">
                          {messages.putaway.direct.verdict.UNDESIGNATED}
                        </span>
                        <span className="putaway__verdict-line">
                          {t.verdict.notAllowed(allowedSummaryOf(task, allowedNameOf) ?? '')}
                        </span>
                        <span className="putaway__verdict-line">
                          {messages.putaway.direct.notYetRecorded}
                        </span>
                      </>
                    )}
                  </AlertBanner>
                ) : null}

                {verdict === ANYWHERE ? (
                  <AlertBanner
                    className={verdictClass(scanResolved)}
                    variant="info"
                    title={locationNameOrCode(location)}
                    action={scanResolved ? rescanButton : undefined}
                  >
                    {t.verdict.anywhere}
                  </AlertBanner>
                ) : null}
              </>
            )}
          </section>

          {byLot || !locationSettled ? null : (
            <section className="putaway__section" ref={lotSection}>
              <h2 className="putaway__step-title">
                <span className="putaway__step-badge" aria-hidden="true">
                  2
                </span>
                {t.lot.legend}
              </h2>
              {lotNo.isError ? (
                <FailureBanner variant="error" title={failureText(lotNo.error, t.lot.loadFailed)} />
              ) : null}
              {lotMatched ? null : (
                <ScanZone
                  inline
                  field={lotField}
                  label={required(t.lot.scanLabel)}
                  prompt={t.lot.scanPlaceholder}
                  checking={lotNo.isPending ? t.lot.loading : null}
                />
              )}

              {scannedLot === null ? null : lotMatched ? (
                <AlertBanner
                  className={verdictClass(true)}
                  variant="success"
                  title={<span data-full-lot={scannedLot}>{scannedLot}</span>}
                  action={
                    <Button
                      variant="outlined"
                      size="lg"
                      onClick={() => {
                        setScannedLot(null);
                      }}
                    >
                      {t.lot.rescan}
                    </Button>
                  }
                >
                  {t.lot.matched}
                </AlertBanner>
              ) : (
                <AlertBanner
                  className={verdictClass(false)}
                  variant="error"
                  title={<span data-full-lot={scannedLot}>{scannedLot}</span>}
                >
                  {t.lot.mismatch}
                </AlertBanner>
              )}
            </section>
          )}

          {saveFailed || worker === null ? (
            <section className="putaway__section">
              {saveFailed ? (
                <AlertBanner variant="error" title={t.saveFailed.title}>
                  {t.saveFailed.description}
                </AlertBanner>
              ) : null}
            </section>
          ) : null}
        </>
      )}

      {failed.length === 0 ? null : (
        <section className="putaway__section">
          <h2>{t.rejected.count(String(failed.length))}</h2>
          <ul className="putaway__done">{failed.map(doneRow)}</ul>
          <RejectedNotice title={t.rejected.title} />
        </section>
      )}

      {task !== null && location !== null && outsideUnconfirmed ? (
        <BottomActionBar
          primary={{
            label: messages.putaway.direct.confirmUndesignated,
            onClick: () => setConfirmedOutside(true),
          }}
          secondary={{ label: messages.putaway.direct.rescan, onClick: rescanLocation }}
        />
      ) : task === null && pendingLot !== null ? null : task === null ? (
        <BottomActionBar
          secondary={{
            label: t.historyLink,
            onClick: () => void navigate('/putaway-history'),
          }}
        />
      ) : byLot ? (
        <BottomActionBar
          prompt={
            <p
              className={
                task.allowedLocations.length > 0
                  ? 'putaway__auto-note'
                  : 'putaway__auto-note putaway__auto-note--risk'
              }
            >
              <Icon
                name={task.allowedLocations.length > 0 ? 'barcode_scanner' : 'warning'}
                size={20}
              />
              <span>
                {task.allowedLocations.length > 0 ? t.lotScan.auto : t.lotScan.autoAnywhere}
              </span>
            </p>
          }
        />
      ) : (
        <BottomActionBar
          primary={{
            label: t.record1,
            disabled: !ready,
            lockReason: recordLock,
            onClick: () => void complete(),
          }}
        />
      )}
    </div>
  );
};
