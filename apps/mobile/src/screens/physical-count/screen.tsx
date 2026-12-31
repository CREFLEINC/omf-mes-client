import { AlertBanner, IconButton, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { playErrorTone } from '../../patterns/error-tone';
import { ItemPicker } from '../../patterns/item-picker';
import { ListLoading, LoadingRows } from '../../patterns/list-loading';
import { lotLabelOf, shortLotNos } from '../../patterns/lot-short-no';
import { useOnlineStatus } from '../../patterns/online-status';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { ScanZone } from '../../patterns/scan-zone';
import { useCodeValues } from '../../patterns/code-values';
import { formatPackQty } from '../../patterns/package-qty';
import { locationNameOrCode, type LocationLabelSource } from '../../patterns/location-label';
import {
  WAREHOUSE_WHOLE,
  isDividingLocation,
  useLocationNameOf,
  useZones,
  wholeOf,
  type Location,
} from '../../patterns/locations';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { referenceFromQuery, referenceLabel, type ReferenceState } from '../../patterns/reference';
import { RejectedNotice } from '../../patterns/rejected-notice';
import { rowNumberStyle } from '../../patterns/row-number';
import { useOutbox } from '../../patterns/outbox';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { leaveWith, useUnsavedGuard } from '../../patterns/unsaved-guard';
import { waitingNotice, WorkResult, useWorkResult } from '../../patterns/work-result';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import {
  useBookQtyAtEntry,
  useCountLines,
  useCountSummary,
  useFindCode,
  useOpenCounts,
  useReloadCountLines,
  useUncountedLocations,
  useWarehouseNames,
} from './queries';
import type { LotRefusal } from './lot-guard';
import { countRejectionText } from './server-refusal';
import {
  COUNT_LABEL,
  canSubmit,
  countedLines,
  diffOf,
  needsReason,
  qtyProblemOf,
  showsReason,
  queuedForLocationOf,
  hasUnsentEntry,
  isSameStock,
  mergeLines,
  toCountDraft,
  uncountedPlanned,
  type DraftLine,
  type InventoryCountLineReplace,
  type LineEdits,
} from './count';
import './screen.css';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

const t = messages.physicalCount;
const wr = messages.workResult;
const VARIANCE_REASON = 'VARIANCE_REASON';
const INVENTORY_COUNT_TYPE = 'INVENTORY_COUNT_TYPE';
const SHOWN_LOCATIONS = 4;
const PAGE_LINES = 100;

type Outcome = { kind: 'partly'; left: number } | { kind: 'rejected'; reason: string | null };

type Notice =
  { kind: 'scan-error'; text: string } | { kind: 'lot-added'; lotNo: string } | { kind: 'recheck' };

const qtyFieldId = (key: string): string => `physical-count-qty-${key}`;

export const PhysicalCountScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const { worker } = useWorkerSession();

  const [countId, setCountId] = useState<number | null>(null);
  const [at, setAt] = useState<Location | null>(null);
  const [edits, setEdits] = useState<LineEdits>({});
  const [added, setAdded] = useState<DraftLine[]>([]);
  const [keypadFor, setKeypadFor] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [addingItem, setAddingItem] = useState(false);
  const addedSeq = useRef(0);
  const online = useOnlineStatus();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const workResult = useWorkResult();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [looking, setLooking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);
  const linesTop = useRef<HTMLElement | null>(null);

  const counts = useOpenCounts();
  const count = (counts.data ?? []).find((each) => each.inventoryCountId === countId) ?? null;
  const planned = useCountLines(countId, at?.locationId ?? null);
  const reload = useReloadCountLines();
  const findCode = useFindCode();
  const findBookQtyAtEntry = useBookQtyAtEntry();
  const lines = useMemo(
    () => mergeLines(planned.data ?? [], edits, added),
    [planned.data, edits, added],
  );

  const latest = useRef({ countId, at, edits, added });
  latest.current = { countId, at, edits, added };

  const [scanSeq, setScanSeq] = useState(0);
  const signaledSeq = useRef(0);
  const plannedCount = planned.isSuccess ? planned.data.length : null;

  useEffect(() => {
    if (at === null || signaledSeq.current === scanSeq) {
      return;
    }

    if (planned.isError) {
      signaledSeq.current = scanSeq;
      playErrorTone();
      return;
    }

    if (plannedCount !== null) {
      signaledSeq.current = scanSeq;
      signal(plannedCount === 0 ? 'warn' : 'confirm');
    }
  }, [scanSeq, at, planned.isError, plannedCount]);
  const reasons = useCodeValues(VARIANCE_REASON);
  const summary = useCountSummary(countId);
  const remaining = useUncountedLocations(countId);
  const shownRemaining = (remaining.data ?? []).slice(0, SHOWN_LOCATIONS);
  const locationNameOf = useLocationNameOf(
    at === null ? shownRemaining.map((each) => each.locationId) : [],
  );

  const zones = useZones(count?.warehouseId ?? null);
  const divided = (zones.data ?? []).some(isDividingLocation);
  const whole = divided ? null : wholeOf(zones.data ?? []);
  const placeNameOf = (place: LocationLabelSource & Pick<Location, 'systemRoleCode'>): string => {
    if (!place.systemRoleCode) return locationNameOrCode(place);

    return divided && place.systemRoleCode === WAREHOUSE_WHOLE
      ? t.location.unassigned
      : t.location.systemPlace[place.systemRoleCode];
  };
  const systemPlaces = (zones.data ?? []).filter(
    (zone) =>
      zone.systemRoleCode &&
      (zone.locationId === whole?.locationId ||
        (remaining.data ?? []).some((each) => each.locationId === zone.locationId)),
  );
  const onlyPlace =
    whole !== null && !remaining.isPending && systemPlaces.length === 1 ? whole : null;

  useEffect(() => {
    if (onlyPlace !== null && at === null) {
      setAt(onlyPlace);
    }
  }, [onlyPlace, at]);

  const warehouses = useWarehouseNames();
  const warehouseOf = referenceFromQuery(warehouses, (name: string) => name);
  const countTypes = useCodeValues(INVENTORY_COUNT_TYPE);
  const typeOf = (code: string): ReferenceState => {
    if (countTypes.isError) return { kind: 'failed' };
    if (countTypes.isPending) return { kind: 'loading' };
    const found = (countTypes.data ?? []).find((value) => value.code === code);

    return found === undefined ? { kind: 'unknown' } : { kind: 'named', label: found.name };
  };

  const uoms = useUomCodes(countId !== null);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  const queuedForLocation =
    countId === null || at === null
      ? 0
      : loaded
        ? queuedForLocationOf(pendingOf(COUNT_LABEL), countId, at.locationId)
        : 1;

  const isReady = (current: DraftLine[]): boolean =>
    count !== null &&
    canSubmit(
      at,
      current,
      worker !== null,
      queuedForLocation,
      count,
      (reasons.data ?? []).map((reason) => reason.code),
    );

  const ready = planned.data !== undefined && isReady(lines);

  const clearDraft = () => {
    setEdits({});
    setAdded([]);
    setKeypadFor(null);
    setPage(0);
    setNotice(null);
    setSaveFailed(false);
    setOutcome(null);
  };

  const moveTo = (place: Location) => {
    clearDraft();
    setAt(place);
  };

  const openLine = (key: string, index: number) => {
    setPage(Math.floor(index / PAGE_LINES));
    setKeypadFor(key);
  };

  const addLine = (
    place: Location,
    stock: Pick<DraftLine, 'itemId' | 'lotId' | 'uomId' | 'itemCode' | 'lotNo'>,
  ) => {
    const known = lines.findIndex((line) => isSameStock(line, stock));

    if (known !== -1) {
      openLine((lines[known] as DraftLine).key, known);
      return;
    }

    addedSeq.current += 1;
    const key = `added-${String(addedSeq.current)}`;

    setAdded((current) => [
      ...current,
      {
        ...stock,
        key,
        inventoryCountLineId: null,
        locationId: place.locationId,
        systemQty: count?.blindCount === true ? null : 0,
        recountBookQty: count?.blindCount === true ? null : 0,
        counted: false,
        previousQty: null,
        previousCountedAt: null,
        previousReasonCode: null,
        qty: '',
        reasonCode: '',
        enteredAt: null,
      },
    ]);
    openLine(key, lines.length);
  };

  const refusalText = (refusal: LotRefusal, lotNo: string): string => {
    const refused = t.scan.refused;
    switch (refusal.kind) {
      case 'waiting':
        return refused.waiting(lotNo);
      case 'voided':
        return refused.voided(lotNo);
      case 'itemType':
        return refused.itemType(
          t.scan.itemTypes[refusal.itemTypeCode] ?? refusal.itemTypeCode,
          lotNo,
        );
      case 'otherWarehouse':
        return refused.otherWarehouse(
          refusal.warehouseIds.map((id) => warehouses.data?.get(id) ?? String(id)).join(', '),
          lotNo,
        );
      case 'noStock':
        return refused.noStock(lotNo);
      case 'stockFailed':
        return refused.stockFailed;
    }
  };

  const refuseScan = (text: string) => {
    setNotice({ kind: 'scan-error', text });
    playErrorTone();
  };

  const takeCode = useScanQueue(async (code) => {
    if (count === null || inFlight.current) {
      return;
    }

    setNotice(null);

    if (at !== null && code === at.locationCode) {
      setScanSeq((seq) => seq + 1);
      return;
    }

    const known = lines.findIndex((line) => line.lotNo === code);

    if (known !== -1) {
      openLine((lines[known] as DraftLine).key, known);
      signal('confirm');
      return;
    }

    setLooking(true);
    const found = await findCode(count.warehouseId, code, at !== null && planned.data !== undefined)
      .catch(() => null)
      .finally(() => {
        setLooking(false);
      });

    if (
      inFlight.current ||
      latest.current.countId !== countId ||
      latest.current.at?.locationId !== at?.locationId
    ) {
      return;
    }

    if (found === null) {
      refuseScan(t.scan.failed);
      return;
    }

    if (found.kind === 'location') {
      leaveWith(() => {
        moveTo(found.location);
        setScanSeq((seq) => seq + 1);
      });
      return;
    }

    if (at === null) {
      refuseScan(found.kind === 'none' ? t.location.notFound(code) : t.scan.placeFirst);
      return;
    }

    if (found.kind === 'none') {
      refuseScan(t.scan.notFound(code));
      return;
    }

    if (planned.data === undefined) {
      refuseScan(t.scan.waitLines);
      return;
    }

    if (found.refusal !== null) {
      refuseScan(refusalText(found.refusal, found.lot.lotNo));
      return;
    }

    addLine(at, {
      itemId: found.lot.itemId,
      lotId: found.lot.lotId,
      uomId: found.lot.uomId,
      itemCode: found.itemCode,
      lotNo: found.lot.lotNo,
    });
    setNotice({ kind: 'lot-added', lotNo: found.lot.lotNo });
    signal('warn');
  });

  const scanField = useScanField({
    onScan: (value) => {
      workResult.clear();
      takeCode(value.trim());
    },
  });

  useBackStep(addingItem, () => {
    setAddingItem(false);
  });
  useBackStep(!addingItem && keypadFor !== null, () => {
    setKeypadFor(null);
  });
  const leaveLocation = () => {
    clearDraft();
    setAt(null);

    if (onlyPlace !== null) {
      setCountId(null);
      return;
    }

    void remaining.refetch();
    void summary.refetch();
  };
  const atLocation = countId !== null && at !== null;
  const innermost = !addingItem && keypadFor === null;
  const unsaved = outcome === null && atLocation && lines.some(hasUnsentEntry);
  useBackStep(innermost && atLocation && !unsaved, leaveLocation);
  const unsavedGuard = useUnsavedGuard(unsaved, leaveLocation, { back: innermost });
  useBackStep(innermost && countId !== null && at === null, () => {
    setNotice(null);
    setCountId(null);
  });

  const nameOf = (line: DraftLine): string => t.lines.name(line.itemCode, line.lotNo ?? '');

  const keypadAt = lines.findIndex((line) => line.key === keypadFor);
  const keypad = keypadAt === -1 ? null : { at: keypadAt, line: lines[keypadAt] as DraftLine };

  const lotShorts = useMemo(
    () =>
      shortLotNos(
        lines.map((line) => line.lotNo).filter((lotNo): lotNo is string => lotNo !== null),
      ),
    [lines],
  );
  const pageCount = Math.max(1, Math.ceil(lines.length / PAGE_LINES));
  const shownPage = Math.min(page, pageCount - 1);
  const firstShown = shownPage * PAGE_LINES;
  const showSystem = count?.blindCount !== true;

  const setQty = (line: DraftLine, qty: string) => {
    const enteredAt = new Date().toISOString();
    const keepsReason =
      count === null || needsReason(count, { ...line, qty, systemQty: line.recountBookQty });

    setEdits((current) => ({
      ...current,
      [line.key]: {
        qty,
        reasonCode: keepsReason ? line.reasonCode : '',
        enteredAt,
        bookQtyAtEntry: null,
      },
    }));

    if (count === null || count.blindCount || line.inventoryCountLineId === null || !online) {
      return;
    }

    findBookQtyAtEntry(count.inventoryCountId, line, (bookQtyAtEntry) => {
      setEdits((current) => {
        const edit = current[line.key];

        return edit?.enteredAt === enteredAt
          ? { ...current, [line.key]: { ...edit, bookQtyAtEntry } }
          : current;
      });
    });
  };

  const setReason = (line: DraftLine, reasonCode: string) => {
    setEdits((current) => ({
      ...current,
      [line.key]: {
        qty: line.qty,
        enteredAt: line.enteredAt,
        bookQtyAtEntry: current[line.key]?.bookQtyAtEntry ?? null,
        reasonCode,
      },
    }));
  };

  const turnPage = (next: number) => {
    setKeypadFor(null);
    setPage(next);
    linesTop.current?.scrollIntoView?.({ block: 'start' });
  };

  const keepCounting = async () => {
    if (count === null || at === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaving(true);

    try {
      const rows = await reload(count.inventoryCountId, at.locationId);
      const next = rows.findIndex((row) => !row.counted);

      clearDraft();
      setPage(Math.floor(Math.max(next, 0) / PAGE_LINES));
    } catch {
      refuseScan(t.location.loadFailed);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  const submit = async () => {
    if (count === null || at === null || worker === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaving(true);
    setSaveFailed(false);
    setNotice(null);

    try {
      const rows = online
        ? await reload(count.inventoryCountId, at.locationId).catch(() => planned.data)
        : planned.data;
      const current = mergeLines(rows ?? [], latest.current.edits, latest.current.added);

      if (!isReady(current)) {
        const unexplained = current.findIndex(
          (line) => needsReason(count, line) && line.reasonCode === '',
        );

        setPage(Math.floor(Math.max(unexplained, 0) / PAGE_LINES));
        setNotice({ kind: 'recheck' });
        playErrorTone();
        return;
      }

      const draft = toCountDraft(
        count,
        at.locationId,
        current,
        new Date(),
        worker.workerNo,
        placeNameOf(at),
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

      if (rejection !== undefined || isRejected(draft.idempotencyKey)) {
        const sent = (draft.body as InventoryCountLineReplace).lines;
        const lotNoAt = (index: number) => {
          const lotId = sent[index]?.lotId;
          return current.find((line) => line.lotId === lotId)?.lotNo ?? null;
        };

        setOutcome({
          kind: 'rejected',
          reason: rejection === undefined ? null : countRejectionText(rejection.error, lotNoAt),
        });
        playErrorTone();
        return;
      }

      const held = result === null || result.remaining.some(mine);

      const left = uncountedPlanned(current);

      if (!held && left > 0) {
        setOutcome({ kind: 'partly', left });
        signal('confirm');
        return;
      }

      const place = placeNameOf(at);

      leaveLocation();
      workResult.show(held ? waitingNotice(place) : { tone: 'done', title: wr.counted(place) });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  };

  if (addingItem) {
    return (
      <>
        {unsavedGuard}
        <ItemPicker
          onPick={(picked) => {
            setAddingItem(false);

            if (at !== null) {
              addLine(at, {
                itemId: picked.itemId,
                lotId: null,
                uomId: picked.baseUomId,
                itemCode: picked.itemCode,
                lotNo: null,
              });
            }
          }}
          onCancel={() => {
            setAddingItem(false);
          }}
        />
      </>
    );
  }

  if (outcome !== null) {
    const next = { label: onlyPlace === null ? t.another : t.backToPlans, onClick: leaveLocation };

    return (
      <div className="physical-count with-bottom-action-bar">
        {outcome.kind === 'partly' ? (
          <AlertBanner variant="success" title={t.sent.partlyTitle}>
            {t.sent.left(formatPackQty(outcome.left))}
          </AlertBanner>
        ) : (
          <>
            <RejectedNotice title={t.rejected.title} />
            {outcome.reason === null ? null : (
              <p className="physical-count__reason">{outcome.reason}</p>
            )}
          </>
        )}
        {notice?.kind === 'scan-error' ? <AlertBanner variant="error" title={notice.text} /> : null}
        {outcome.kind === 'rejected' ? (
          <BottomActionBar primary={next} />
        ) : (
          <BottomActionBar
            primary={{ label: t.keepCounting, busy: saving, onClick: () => void keepCounting() }}
            secondary={next}
          />
        )}
      </div>
    );
  }

  if (count === null) {
    const open = counts.data ?? [];
    const loading =
      counts.isPending || (counts.isSuccess && counts.isFetching && open.length === 0);

    return (
      <div className="physical-count">
        {unsavedGuard}
        <WorkResult result={workResult} />
        <section className="physical-count__section">
          <h2 className="list-title">
            {t.plan.legend}
            {open.length === 0 ? null : <span className="list-title__count">{open.length}</span>}
          </h2>
          {counts.isError ? (
            <FailureBanner variant="error" title={failureText(counts.error, t.plan.loadFailed)} />
          ) : null}
          {!loading && counts.isSuccess && open.length === 0 ? (
            <EmptyList text={t.plan.none} />
          ) : null}
          {open.length === 0 && !loading ? null : (
            <div className="list-box">
              <table className="pda-table" style={rowNumberStyle(open.length)}>
                <colgroup>
                  <col className="pda-table__col-no" />
                  <col />
                  <col className="physical-count__col-type" />
                  <col className="physical-count__col-planned" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="pda-table__no">
                      {t.plan.rowNo}
                    </th>
                    <th scope="col">{t.plan.noLabel}</th>
                    <th scope="col">{t.plan.typeLabel}</th>
                    <th scope="col">{t.plan.plannedLabel}</th>
                  </tr>
                </thead>
                {loading ? <LoadingRows label={t.plan.loading} columns={4} /> : null}
                <tbody>
                  {open.map((each, index) => {
                    const pick = () => {
                      workResult.clear();
                      setCountId(each.inventoryCountId);
                    };

                    return (
                      <tr key={each.inventoryCountId} data-open="true" onClick={pick}>
                        <td className="pda-table__no">{index + 1}</td>
                        <td>
                          <button
                            type="button"
                            className="pda-table__open"
                            onClick={(event) => {
                              event.stopPropagation();
                              pick();
                            }}
                          >
                            <span className="pda-table__code">{each.inventoryCountNo}</span>
                            <span className="pda-table__sub">
                              {referenceLabel(warehouseOf(each.warehouseId))}
                            </span>
                          </button>
                        </td>
                        <td>{referenceLabel(typeOf(each.countTypeCode))}</td>
                        <td>{each.plannedDate.slice(5)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        {counts.isSuccess && open.length === 0 ? (
          <RefreshBar refreshing={counts.isFetching} onRefresh={() => void counts.refetch()} />
        ) : null}
      </div>
    );
  }

  const countedHere = countedLines(lines).length;
  const linesLoading = at !== null && planned.isPending;
  const columnCount = showSystem ? 5 : 4;
  const leftCount = remaining.data?.length ?? 0;
  const leftNames = shownRemaining
    .map((each) => {
      const zone = (zones.data ?? []).find((one) => one.locationId === each.locationId);

      return zone === undefined ? locationNameOf(each) : placeNameOf(zone);
    })
    .join(', ');
  const pager = (place: string) =>
    pageCount === 1 ? null : (
      <div className={`physical-count__pager ${place}`}>
        <IconButton
          icon="chevron_left"
          size="md"
          aria-label={t.lines.page.previous}
          disabled={shownPage === 0}
          onClick={() => {
            turnPage(shownPage - 1);
          }}
        />
        <span>{t.lines.page.at(shownPage + 1, pageCount)}</span>
        <IconButton
          icon="chevron_right"
          size="md"
          aria-label={t.lines.page.next}
          disabled={shownPage === pageCount - 1}
          onClick={() => {
            turnPage(shownPage + 1);
          }}
        />
      </div>
    );

  return (
    <div
      className={
        keypad === null
          ? 'physical-count with-bottom-action-bar'
          : 'physical-count with-bottom-action-bar docked-pad-open'
      }
    >
      {unsavedGuard}
      <ScanZone
        field={scanField}
        label={at === null ? t.location.scanLabel : t.scan.label}
        prompt={at === null ? t.location.scanPlaceholder : t.scan.prompt}
        error={notice?.kind === 'scan-error' ? notice.text : undefined}
        checking={looking ? t.location.loading : null}
      />
      <WorkResult result={workResult} />
      <div className="task-header-wrap">
        <TaskHeader
          fields={
            at === null
              ? [
                  { label: t.plan.noLabel, value: count.inventoryCountNo, strong: true },
                  {
                    label: t.plan.warehouseLabel,
                    value: referenceLabel(warehouseOf(count.warehouseId)),
                    caption: true,
                  },
                  { label: t.plan.typeLabel, value: referenceLabel(typeOf(count.countTypeCode)) },
                  { label: t.plan.plannedLabel, value: count.plannedDate },
                ]
              : [
                  { label: t.location.label, value: placeNameOf(at), strong: true },
                  {
                    label: t.plan.noLabel,
                    value: `${count.inventoryCountNo} ${referenceLabel(warehouseOf(count.warehouseId))}`,
                    caption: true,
                  },
                  { label: t.plan.typeLabel, value: referenceLabel(typeOf(count.countTypeCode)) },
                  { label: t.plan.plannedLabel, value: count.plannedDate },
                ]
          }
          progress={
            summary.data === undefined || summary.data.plannedCount === 0
              ? undefined
              : { done: summary.data.countedCount, total: summary.data.plannedCount }
          }
        />
      </div>

      {count.blindCount ? <AlertBanner variant="info" title={t.plan.blind} /> : null}
      {at !== null || leftCount === 0 ? null : (
        <p className="physical-count__remaining">
          {leftCount <= SHOWN_LOCATIONS
            ? t.plan.remaining(leftNames)
            : t.plan.remainingMore(leftNames, String(leftCount - SHOWN_LOCATIONS))}
        </p>
      )}
      {at !== null || onlyPlace !== null
        ? null
        : systemPlaces.map((place) => (
            <Button
              key={place.locationId}
              variant="outlined"
              size="xl"
              onClick={() => {
                workResult.clear();
                moveTo(place);
              }}
            >
              {t.location.countSystemPlace(placeNameOf(place))}
            </Button>
          ))}
      {at === null && whole !== null && remaining.isPending ? (
        <ListLoading label={t.location.loading} />
      ) : null}
      {notice?.kind === 'lot-added' ? (
        <AlertBanner variant="warning" title={t.scan.lotAdded(notice.lotNo)} />
      ) : null}
      {notice?.kind === 'recheck' ? (
        <AlertBanner variant="warning" title={t.lines.recheck} />
      ) : null}
      {planned.isError ? (
        <FailureBanner variant="error" title={failureText(planned.error, t.location.loadFailed)} />
      ) : null}
      {at !== null && planned.isSuccess && lines.length === 0 ? (
        <AlertBanner variant="warning" title={t.location.empty} />
      ) : null}

      {lines.length === 0 && !linesLoading ? null : (
        <>
          <section ref={linesTop} className="physical-count__section">
            <div className="physical-count__title-row">
              <h2 className="list-title">
                {t.lines.legend}
                {linesLoading ? null : (
                  <span className="list-title__count">
                    {t.lines.atHere(String(countedHere), String(lines.length))}
                  </span>
                )}
              </h2>
              {pager('')}
            </div>
            <div className="list-box">
              <table className="pda-table" style={rowNumberStyle(lines.length)}>
                <colgroup>
                  <col className="pda-table__col-no" />
                  <col />
                  {showSystem ? <col className="physical-count__col-qty" /> : null}
                  <col className="physical-count__col-qty" />
                  <col className="physical-count__col-field" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="pda-table__no">
                      {t.plan.rowNo}
                    </th>
                    <th scope="col">{t.lines.columns.item}</th>
                    {showSystem ? (
                      <th scope="col" className="pda-table__num">
                        {t.lines.columns.system}
                      </th>
                    ) : null}
                    <th scope="col" className="pda-table__num">
                      {t.lines.columns.previous}
                    </th>
                    <th scope="col" className="pda-table__num">
                      {t.lines.columns.counted}
                    </th>
                  </tr>
                </thead>
                {linesLoading ? (
                  <LoadingRows label={t.location.loading} columns={columnCount} />
                ) : null}
                <tbody>
                  {lines.slice(firstShown, firstShown + PAGE_LINES).map((line, index) => {
                    const problem = qtyProblemOf(line);
                    const diff = diffOf(line);
                    const unit = uomOf(line.uomId);
                    const asksReason = showsReason(count, line);

                    return (
                      <LineRows
                        key={line.key}
                        no={firstShown + index + 1}
                        itemCode={line.itemCode}
                        lotNo={line.lotNo}
                        lotLabel={line.lotNo === null ? null : lotLabelOf(line.lotNo, lotShorts)}
                        systemQty={showSystem ? line.systemQty : undefined}
                        previousQty={line.counted ? (line.previousQty ?? 0) : null}
                        columnCount={columnCount}
                        field={
                          <label className="pda-table__field">
                            <input
                              id={qtyFieldId(line.key)}
                              aria-label={t.lines.qtyLabel(nameOf(line))}
                              aria-invalid={problem === null ? undefined : true}
                              inputMode="none"
                              autoComplete="off"
                              value={line.qty}
                              onFocus={() => {
                                setKeypadFor(line.key);
                              }}
                              onClick={() => {
                                setKeypadFor(line.key);
                              }}
                              onChange={(event) => {
                                setQty(line, event.target.value);
                              }}
                            />
                            {unit === '' ? null : <small>{unit}</small>}
                          </label>
                        }
                        problem={problem === null ? null : t.lines.problem[problem]}
                        diff={
                          diff === null
                            ? null
                            : diff > 0
                              ? t.lines.diffOver(String(diff), unit)
                              : t.lines.diffShort(String(-diff), unit)
                        }
                        reason={
                          asksReason ? (
                            <Select
                              aria-label={t.lines.reasonLabel(nameOf(line))}
                              placeholder={t.lines.reasonPlaceholder}
                              size="md"
                              value={line.reasonCode === '' ? null : line.reasonCode}
                              onChange={(value) => {
                                setReason(line, String(value));
                              }}
                              options={(reasons.data ?? []).map((reason) => ({
                                value: reason.code,
                                label: reason.name,
                              }))}
                            />
                          ) : null
                        }
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pager('physical-count__pager--foot')}
          </section>

          {saveFailed ? (
            <AlertBanner variant="error" title={t.saveFailed.title}>
              {t.saveFailed.description}
            </AlertBanner>
          ) : null}

          <BottomActionBar
            compact
            prompt={
              online ? undefined : <p className="physical-count__reason">{t.lines.addOffline}</p>
            }
            primary={{
              label: t.submit,
              disabled: !ready,
              busy: saving,
              onClick: () => void submit(),
            }}
            secondary={{
              label: t.lines.add,
              icon: 'add',
              disabled: !online || linesLoading,
              onClick: () => {
                setAddingItem(true);
              },
            }}
          />

          {keypad === null ? null : (
            <DockedNumberPad
              head={nameOf(keypad.line)}
              fieldId={qtyFieldId(keypad.line.key)}
              value={keypad.line.qty}
              onChange={(value) => {
                setQty(keypad.line, value);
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

interface LineRowsProps {
  no: number;
  itemCode: string;
  lotNo: string | null;
  lotLabel: string | null;
  systemQty: number | null | undefined;
  previousQty: number | null;
  columnCount: number;
  field: ReactNode;
  problem: string | null;
  diff: string | null;
  reason: ReactNode;
}

const LineRows = ({
  no,
  itemCode,
  lotNo,
  lotLabel,
  systemQty,
  previousQty,
  columnCount,
  field,
  problem,
  diff,
  reason,
}: LineRowsProps) => (
  <>
    <tr>
      <td className="pda-table__no">{no}</td>
      <td>
        <span className="pda-table__code">{itemCode}</span>
        {lotNo === null ? null : (
          <span className="pda-table__sub" data-full-lot={lotNo}>
            {lotLabel}
          </span>
        )}
      </td>
      {systemQty === undefined ? null : (
        <td className="pda-table__num">{systemQty === null ? t.lines.none : String(systemQty)}</td>
      )}
      <td className={previousQty === null ? 'pda-table__num pda-table__muted' : 'pda-table__num'}>
        {previousQty === null ? t.lines.none : String(previousQty)}
      </td>
      <td className="pda-table__num">{field}</td>
    </tr>
    {problem === null && diff === null && reason === null ? null : (
      <tr className="pda-table__diff">
        <td />
        <td colSpan={columnCount - 1}>
          {problem !== null ? (
            <p className="pda-table__problem" role="alert">
              {problem}
            </p>
          ) : (
            <div className="pda-table__diff-line">
              {diff === null ? null : <span className="pda-table__diff-text">{diff}</span>}
              {reason === null ? null : <div className="pda-table__diff-reason">{reason}</div>}
            </div>
          )}
        </td>
      </tr>
    )}
  </>
);
