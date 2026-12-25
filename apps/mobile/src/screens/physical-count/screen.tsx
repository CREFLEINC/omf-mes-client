import { AlertBanner, Icon, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { playErrorTone } from '../../patterns/error-tone';
import { ItemPicker } from '../../patterns/item-picker';
import { lotLabelOf, shortLotNos } from '../../patterns/lot-short-no';
import { useOnlineStatus } from '../../patterns/online-status';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useCodeValues } from '../../patterns/code-values';
import { useLocationByCode } from '../../patterns/locations';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { referenceFromQuery, referenceLabel, type ReferenceState } from '../../patterns/reference';
import { RejectedNotice } from '../../patterns/rejected-notice';
import { rowNumberStyle } from '../../patterns/row-number';
import { useOutbox } from '../../patterns/outbox';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import {
  useCountLines,
  useCountSummary,
  useOpenCounts,
  useUncountedLocations,
  useWarehouseNames,
} from './queries';
import {
  COUNT_LABEL,
  canSubmit,
  countedLines,
  diffOf,
  needsReason,
  qtyProblemOf,
  queuedForLocationOf,
  hasUnsentEntry,
  toCountDraft,
  type DraftLine,
  type InventoryCount,
} from './count';
import './screen.css';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

const t = messages.physicalCount;
const VARIANCE_REASON = 'VARIANCE_REASON';
const INVENTORY_COUNT_TYPE = 'INVENTORY_COUNT_TYPE';
const SHOWN_LOCATIONS = 4;

type Outcome = 'held' | 'sent' | 'rejected';

const qtyFieldId = (key: string): string => `physical-count-qty-${key}`;

export const PhysicalCountScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const { worker } = useWorkerSession();

  const [countId, setCountId] = useState<number | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [keypadFor, setKeypadFor] = useState<string | null>(null);
  const [addingItem, setAddingItem] = useState(false);
  const added = useRef(0);
  const online = useOnlineStatus();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);

  const counts = useOpenCounts();
  const count = (counts.data ?? []).find((each) => each.inventoryCountId === countId) ?? null;
  const location = useLocationByCode(count?.warehouseId ?? null, scanned);
  const at = location.data ?? null;
  const planned = useCountLines(countId, at?.locationId ?? null);

  const [scanSeq, setScanSeq] = useState(0);
  const signaledSeq = useRef(0);
  const plannedCount = planned.isSuccess ? planned.data.length : null;

  useEffect(() => {
    if (scanned === null || signaledSeq.current === scanSeq) {
      return;
    }

    if (location.data === null || location.isError || planned.isError) {
      signaledSeq.current = scanSeq;
      playErrorTone();
      return;
    }

    if (plannedCount !== null) {
      signaledSeq.current = scanSeq;
      signal(plannedCount === 0 ? 'warn' : 'confirm');
    }
  }, [scanSeq, scanned, location.data, location.isError, planned.isError, plannedCount]);
  const reasons = useCodeValues(VARIANCE_REASON);
  const summary = useCountSummary(countId);
  const remaining = useUncountedLocations(countId);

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

  const ready =
    count !== null &&
    canSubmit(
      at,
      lines,
      worker !== null,
      queuedForLocation,
      count,
      (reasons.data ?? []).map((reason) => reason.code),
    );

  useEffect(() => {
    const rows = planned.data;

    if (rows === undefined) {
      return;
    }

    setLines((current) => {
      const typed = new Map(current.map((line) => [line.key, line]));

      const next = rows.map((row) => ({
        key: `line-${String(row.inventoryCountLineId)}`,
        inventoryCountLineId: row.inventoryCountLineId,
        locationId: row.locationId,
        itemId: row.itemId,
        lotId: row.lotId ?? null,
        uomId: row.uomId,
        itemCode: row.itemCode ?? '',
        lotNo: row.lotNo ?? null,
        systemQty: row.systemQty ?? null,
        counted: row.counted,
        previousQty: row.counted ? row.countedQty : null,
        previousCountedAt: row.counted ? row.countedAt : null,
        previousReasonCode: row.varianceReasonCode ?? null,
        qty:
          typed.get(`line-${String(row.inventoryCountLineId)}`)?.qty ??
          (row.counted ? String(row.countedQty) : ''),
        reasonCode:
          typed.get(`line-${String(row.inventoryCountLineId)}`)?.reasonCode ??
          row.varianceReasonCode ??
          '',
      }));

      return [...next, ...current.filter((line) => line.inventoryCountLineId === null)];
    });
  }, [planned.data]);

  const scanField = useScanField({
    onScan: (value) => {
      const code = value.trim();

      setScanSeq((seq) => seq + 1);

      if (code === scanned && at !== null) {
        return;
      }

      setLines([]);
      setKeypadFor(null);
      setScanned(code);
    },
  });

  useBackStep(addingItem, () => {
    setAddingItem(false);
  });
  useBackStep(!addingItem && keypadFor !== null, () => {
    setKeypadFor(null);
  });
  const leaveLocation = () => {
    setScanned(null);
    setLines([]);
    setKeypadFor(null);
  };
  const atLocation = countId !== null && scanned !== null;
  const innermost = !addingItem && keypadFor === null;
  const unsaved = outcome === null && atLocation && lines.some(hasUnsentEntry);
  useBackStep(innermost && atLocation && !unsaved, leaveLocation);
  const unsavedGuard = useUnsavedGuard(unsaved, leaveLocation, { back: innermost });
  useBackStep(!addingItem && keypadFor === null && countId !== null && scanned === null, () => {
    setCountId(null);
  });

  const nameOf = (line: DraftLine): string => t.lines.name(line.itemCode, line.lotNo ?? '');

  const keypadAt = lines.findIndex((line) => line.key === keypadFor);
  const keypad = keypadAt === -1 ? null : { at: keypadAt, line: lines[keypadAt] as DraftLine };

  const lotShorts = shortLotNos(
    lines.map((line) => line.lotNo).filter((lotNo): lotNo is string => lotNo !== null),
  );
  const showSystem = count?.blindCount !== true;

  const setQty = (key: string, value: string) => {
    setLines((current) =>
      current.map((each) => {
        if (each.key !== key) return each;
        const changed = { ...each, qty: value };

        return count !== null && !needsReason(count, changed)
          ? { ...changed, reasonCode: '' }
          : changed;
      }),
    );
  };

  const restart = () => {
    setScanned(null);
    setLines([]);
    setOutcome(null);
    setSaveFailed(false);
    void remaining.refetch();
    void summary.refetch();
    scanField.focus();
  };

  const submit = async () => {
    if (count === null || at === null || worker === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const draft = toCountDraft(
        count,
        at.locationId,
        lines,
        new Date(),
        worker.workerNo,
        at.locationCode,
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

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        setOutcome('rejected');
        playErrorTone();
        return;
      }

      const held = result === null || result.remaining.some(mine);

      setOutcome(held ? 'held' : 'sent');
      signal(held ? 'warn' : 'confirm');
    } finally {
      inFlight.current = false;
    }
  };

  if (addingItem) {
    return (
      <>
        {unsavedGuard}
        <ItemPicker
          onPick={(picked) => {
            if (at === null) {
              setAddingItem(false);
              return;
            }

            added.current += 1;
            setLines((current) => [
              ...current,
              {
                key: `added-${String(added.current)}`,
                inventoryCountLineId: null,
                locationId: at.locationId,
                itemId: picked.itemId,
                lotId: null,
                uomId: picked.baseUomId,
                itemCode: picked.itemCode,
                lotNo: null,
                systemQty: 0,
                counted: false,
                previousQty: null,
                previousCountedAt: null,
                previousReasonCode: null,
                qty: '',
                reasonCode: '',
              },
            ]);
            setAddingItem(false);
          }}
          onCancel={() => {
            setAddingItem(false);
          }}
        />
      </>
    );
  }

  if (outcome !== null) {
    return (
      <div className="physical-count with-bottom-action-bar">
        {outcome === 'sent' ? <AlertBanner variant="success" title={t.sent.title} /> : null}
        {outcome === 'held' ? (
          <AlertBanner variant="warning" title={t.held.title}>
            {t.held.description}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? <RejectedNotice title={t.rejected.title} /> : null}
        <BottomActionBar primary={{ label: t.another, onClick: restart }} />
      </div>
    );
  }

  if (count === null) {
    const open = counts.data ?? [];

    return (
      <div className="physical-count">
        {unsavedGuard}
        <section className="physical-count__section">
          <h2 className="list-title">
            {t.plan.legend}
            {open.length === 0 ? null : <span className="list-title__count">{open.length}</span>}
          </h2>
          {counts.isPending ? <p role="status">{t.plan.loading}</p> : null}
          {counts.isError ? (
            <FailureBanner variant="error" title={failureText(counts.error, t.plan.loadFailed)} />
          ) : null}
          {counts.isSuccess && open.length === 0 ? (
            <AlertBanner variant="info" title={t.plan.none} />
          ) : null}
          {open.length === 0 ? null : (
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
                <tbody>
                  {open.map((each, index) => {
                    const pick = () => {
                      setCountId(each.inventoryCountId);
                      setScanned(null);
                      setLines([]);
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
      </div>
    );
  }

  const countedHere = countedLines(lines).length;
  const columnCount = showSystem ? 5 : 4;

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
        label={t.location.scanLabel}
        prompt={t.location.scanPlaceholder}
        error={
          scanned !== null && location.data === null ? t.location.notFound(scanned) : undefined
        }
      />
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
                  { label: t.location.label, value: at.locationCode, strong: true },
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
      {at !== null || remaining.data === undefined || remaining.data.length === 0 ? null : (
        <p className="physical-count__remaining">
          {remaining.data.length <= SHOWN_LOCATIONS
            ? t.plan.remaining(remaining.data.join(', '))
            : t.plan.remainingMore(
                remaining.data.slice(0, SHOWN_LOCATIONS).join(', '),
                String(remaining.data.length - SHOWN_LOCATIONS),
              )}
        </p>
      )}
      {scanned !== null && location.isPending ? <p role="status">{t.location.loading}</p> : null}
      {planned.isError ? (
        <FailureBanner variant="error" title={failureText(planned.error, t.location.loadFailed)} />
      ) : null}
      {at !== null && planned.isSuccess && planned.data.length === 0 ? (
        <AlertBanner variant="warning" title={t.location.empty} />
      ) : null}

      {lines.length === 0 ? null : (
        <>
          <section className="physical-count__section">
            <h2 className="list-title">
              {t.lines.legend}
              <span className="list-title__count">
                {t.lines.atHere(String(countedHere), String(lines.length))}
              </span>
            </h2>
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
                <tbody>
                  {lines.map((line, index) => {
                    const problem = qtyProblemOf(line);
                    const diff = diffOf(line);
                    const unit = uomOf(line.uomId);
                    const asksReason = needsReason(count, line) || line.reasonCode !== '';

                    return (
                      <LineRows
                        key={line.key}
                        no={index + 1}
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
                                setQty(line.key, event.target.value);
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
                                const next = String(value);
                                setLines((current) =>
                                  current.map((each) =>
                                    each.key === line.key ? { ...each, reasonCode: next } : each,
                                  ),
                                );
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
            primary={{ label: t.submit, disabled: !ready, onClick: () => void submit() }}
            secondary={{
              label: t.lines.add,
              icon: 'add',
              disabled: !online,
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
                setQty(keypad.line.key, value);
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
