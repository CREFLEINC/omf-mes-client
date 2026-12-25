import { AlertBanner, Icon, IconButton, Progress, Select, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { playErrorTone } from '../../patterns/error-tone';
import { ItemPicker } from '../../patterns/item-picker';
import { useOnlineStatus } from '../../patterns/online-status';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useCodeValues } from '../../patterns/code-values';
import { useLocationByCode } from '../../patterns/locations';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { referenceFromQuery, referenceLabel, type ReferenceState } from '../../patterns/reference';
import { useOutbox } from '../../patterns/outbox';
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

  const planFields = (each: InventoryCount) => (
    <dl className="physical-count__plan-fields">
      <dt>{t.plan.noLabel}</dt>
      <dd>
        <strong>{each.inventoryCountNo}</strong>
      </dd>
      <dt>{t.plan.warehouseLabel}</dt>
      <dd>{referenceLabel(warehouseOf(each.warehouseId))}</dd>
      <dt>{t.plan.typeLabel}</dt>
      <dd>{referenceLabel(typeOf(each.countTypeCode))}</dd>
      <dt>{t.plan.plannedLabel}</dt>
      <dd>{each.plannedDate}</dd>
    </dl>
  );

  const keypadAt = lines.findIndex((line) => line.key === keypadFor);
  const keypad = keypadAt === -1 ? null : { at: keypadAt, line: lines[keypadAt] as DraftLine };

  const statusOf = (line: DraftLine) => {
    const diff = diffOf(line);
    const unit = uomOf(line.uomId);

    return (
      <>
        {!line.counted ? null : (
          <span className="physical-count__previous">
            {t.lines.already(String(line.previousQty ?? 0), unit)}
          </span>
        )}
        {diff === null ? null : (
          <strong className="physical-count__diff">
            {diff > 0
              ? t.lines.diffOver(String(diff), unit)
              : t.lines.diffShort(String(-diff), unit)}
          </strong>
        )}
        {line.counted || line.qty.trim() !== '' ? null : (
          <span className="physical-count__previous">{t.lines.uncounted}</span>
        )}
      </>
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
      <div className="physical-count">
        {outcome === 'sent' ? <AlertBanner variant="success" title={t.sent.title} /> : null}
        {outcome === 'held' ? (
          <AlertBanner variant="warning" title={t.held.title}>
            {t.held.description}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Button variant="filled" size="2xl" className="physical-count__wide" onClick={restart}>
          {t.another}
        </Button>
      </div>
    );
  }

  return (
    <div className={keypad === null ? 'physical-count' : 'physical-count docked-pad-open'}>
      {unsavedGuard}
      <section className="physical-count__section">
        <h2>{t.plan.legend}</h2>
        {counts.isPending ? <p role="status">{t.plan.loading}</p> : null}
        {counts.isError ? (
          <FailureBanner variant="error" title={failureText(counts.error, t.plan.loadFailed)} />
        ) : null}
        {counts.isSuccess && counts.data.length === 0 ? <p>{t.plan.none}</p> : null}

        {count !== null ? (
          <Card bordered>
            <Card.Body className="card-body">{planFields(count)}</Card.Body>
          </Card>
        ) : (
          <ul className="list-box list-box--rows">
            {(counts.data ?? []).map((each) => (
              <li key={each.inventoryCountId}>
                <Card
                  bordered
                  interactive
                  onClick={() => {
                    setCountId(each.inventoryCountId);
                    setScanned(null);
                    setLines([]);
                  }}
                >
                  <Card.Body className="card-body">{planFields(each)}</Card.Body>
                </Card>
              </li>
            ))}
          </ul>
        )}
        {count?.blindCount === true ? <AlertBanner variant="info" title={t.plan.blind} /> : null}
        {remaining.data === undefined || remaining.data.length === 0 ? null : (
          <p className="physical-count__remaining">
            {remaining.data.length <= SHOWN_LOCATIONS
              ? t.plan.remaining(remaining.data.join(' · '))
              : t.plan.remainingMore(
                  remaining.data.slice(0, SHOWN_LOCATIONS).join(' · '),
                  String(remaining.data.length - SHOWN_LOCATIONS),
                )}
          </p>
        )}
        {summary.data === undefined || summary.data.plannedCount === 0 ? null : (
          <div className="physical-count__progress">
            <span>
              {t.plan.progress(
                String(summary.data.countedCount),
                String(summary.data.plannedCount),
              )}
            </span>
            <Progress
              value={summary.data.countedCount}
              max={summary.data.plannedCount}
              label={t.plan.progressLabel}
              valueText={t.plan.progress(
                String(summary.data.countedCount),
                String(summary.data.plannedCount),
              )}
            />
          </div>
        )}
      </section>

      {count === null ? null : (
        <section className="physical-count__section">
          <h2>{t.location.legend}</h2>
          <ScanZone
            field={scanField}
            label={t.location.scanLabel}
            prompt={t.location.scanPlaceholder}
            error={
              scanned !== null && location.data === null ? t.location.notFound(scanned) : undefined
            }
            tools={
              <IconButton
                icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
                size="lg"
                aria-label={scanField.manual ? t.location.manualSubmit : t.location.manualLabel}
                onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
              />
            }
          />

          {scanned !== null && location.isPending ? (
            <p role="status">{t.location.loading}</p>
          ) : null}
          {at !== null ? <p>{t.location.picked(at.locationCode)}</p> : null}
          {planned.isError ? (
            <FailureBanner
              variant="error"
              title={failureText(planned.error, t.location.loadFailed)}
            />
          ) : null}
          {at !== null && planned.isSuccess && planned.data.length === 0 ? (
            <AlertBanner variant="warning" title={t.location.empty} />
          ) : null}
        </section>
      )}

      {lines.length === 0 ? null : (
        <>
          <section className="physical-count__section">
            <h2>{t.lines.legend}</h2>
            <div className="physical-count__here">
              <span>
                {t.lines.atHere(String(countedLines(lines).length), String(lines.length))}
              </span>
              <Progress
                value={countedLines(lines).length}
                max={lines.length}
                label={t.lines.atHereLabel}
                valueText={t.lines.atHere(String(countedLines(lines).length), String(lines.length))}
              />
            </div>
            <p className="physical-count__note">{t.lines.zeroHint}</p>

            {lines.map((line, index) => {
              const problem = qtyProblemOf(line);

              return (
                <div key={line.key} className="physical-count__line">
                  <p className="physical-count__head">{nameOf(line)}</p>
                  <div className="physical-count__figures">
                    <span className="physical-count__system">
                      {line.systemQty === null
                        ? t.lines.systemQty(t.lines.masked, '')
                        : t.lines.systemQty(String(line.systemQty), uomOf(line.uomId))}
                    </span>
                    {statusOf(line)}
                  </div>
                  <TextField
                    id={qtyFieldId(line.key)}
                    label={t.lines.qty}
                    aria-label={t.lines.qtyLabel(nameOf(line))}
                    size="xl"
                    fullWidth
                    inputMode="none"
                    onFocus={() => {
                      setKeypadFor(line.key);
                    }}
                    onClick={() => {
                      setKeypadFor(line.key);
                    }}
                    value={line.qty}
                    onChange={(event) => {
                      const next = event.target.value;
                      setLines((current) =>
                        current.map((each, at2) => {
                          if (at2 !== index) return each;
                          const changed = { ...each, qty: next };
                          return count !== null && !needsReason(count, changed)
                            ? { ...changed, reasonCode: '' }
                            : changed;
                        }),
                      );
                    }}
                    error={problem === null ? undefined : t.lines.problem[problem]}
                  />

                  {count !== null && (needsReason(count, line) || line.reasonCode !== '') ? (
                    <>
                      <label htmlFor={`physical-count-reason-${line.key}`}>{t.lines.reason}</label>
                      <Select
                        id={`physical-count-reason-${line.key}`}
                        aria-label={t.lines.reasonLabel(nameOf(line))}
                        placeholder={t.lines.reasonPlaceholder}
                        size="xl"
                        value={line.reasonCode === '' ? null : line.reasonCode}
                        onChange={(value) => {
                          const next = String(value);
                          setLines((current) =>
                            current.map((each, at2) =>
                              at2 === index ? { ...each, reasonCode: next } : each,
                            ),
                          );
                        }}
                        options={(reasons.data ?? []).map((reason) => ({
                          value: reason.code,
                          label: reason.name,
                        }))}
                      />
                    </>
                  ) : null}
                </div>
              );
            })}
          </section>

          <section className="physical-count__section">
            <Button
              className="physical-count__wide"
              variant="outlined"
              size="xl"
              leadingIcon={<Icon name="add" size={20} />}
              disabled={!online}
              aria-describedby={online ? undefined : 'physical-count-add-reason'}
              onClick={() => {
                setAddingItem(true);
              }}
            >
              {t.lines.add}
            </Button>
            {online ? null : (
              <p className="physical-count__reason" id="physical-count-add-reason">
                {t.lines.addOffline}
              </p>
            )}
            {saveFailed ? (
              <AlertBanner variant="error" title={t.saveFailed.title}>
                {t.saveFailed.description}
              </AlertBanner>
            ) : null}
            <Button
              className="physical-count__wide"
              variant="filled"
              size="2xl"
              disabled={!ready}
              onClick={() => void submit()}
            >
              {t.submit}
            </Button>
          </section>

          {keypad === null ? null : (
            <DockedNumberPad
              head={nameOf(keypad.line)}
              fieldId={qtyFieldId(keypad.line.key)}
              value={keypad.line.qty}
              onChange={(value) => {
                setLines((current) =>
                  current.map((each, at2) => {
                    if (at2 !== keypad.at) return each;
                    const changed = { ...each, qty: value };

                    return count !== null && !needsReason(count, changed)
                      ? { ...changed, reasonCode: '' }
                      : changed;
                  }),
                );
              }}
              onClose={() => {
                setKeypadFor(null);
              }}
              move={{
                canPrevious: keypad.at > 0,
                canNext: keypad.at < lines.length - 1,
                onPrevious: () => {
                  setKeypadFor(lines[keypad.at - 1]?.key ?? null);
                },
                onNext: () => {
                  setKeypadFor(lines[keypad.at + 1]?.key ?? null);
                },
                previousLabel: t.lines.previousLine,
                nextLabel: t.lines.nextLine,
              }}
              allowDecimal
            />
          )}
        </>
      )}
    </div>
  );
};
