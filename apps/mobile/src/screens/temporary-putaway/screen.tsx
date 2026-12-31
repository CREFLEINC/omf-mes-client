import { AlertBanner, Icon, IconButton, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { ChoiceRow } from '../../patterns/choice-row';
import { useCodeValues } from '../../patterns/code-values';
import { playErrorTone } from '../../patterns/error-tone';
import { ListLoading } from '../../patterns/list-loading';
import { signal } from '../../patterns/scan-feedback';
import { locationNameOrCode } from '../../patterns/location-label';
import { useLocationByCode, useLocations, type Location } from '../../patterns/locations';
import { uomLabelOf, useItemCodes, useUomCodes } from '../../patterns/masters';
import { referenceLabel } from '../../patterns/reference';
import { useOutbox } from '../../patterns/outbox';
import { RejectedNotice } from '../../patterns/rejected-notice';
import { useScanField } from '../../patterns/use-scan-field';
import { ResultHead } from '../../patterns/result-head';
import { ScanZone } from '../../patterns/scan-zone';
import { TaskRoute } from '../../patterns/task-facts';
import { TaskHeader } from '../../patterns/task-header';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { allowedSummaryOf, type AllowedNameOf, type PutawayTask } from '../putaway/putaway';
import type { PendingLot, PendingLotLookup } from '../putaway/direct';
import { putawayKeys, usePutawayTask } from '../putaway/queries';
import { TemporaryLotMode } from './lot-mode';
import {
  PUTAWAY_TASK_TEMPORARY_REASON,
  canSubmit,
  isAlreadyPutAway,
  queuedCountOf,
  temporaryLocationsOf,
  toOutboxDraft,
  type TemporaryDraft,
} from './temporary';
import './screen.css';
import '../../patterns/line-field.css';
import '../../patterns/list-title.css';

const t = messages.temporaryPutaway;

type Outcome = 'queued' | 'sent' | 'rejected';

export interface TemporaryPutawayHandoff {
  task: PutawayTask;
}

export interface TemporaryLotHandoff {
  pendingLot: PendingLotLookup & { lot: PendingLot };
}

const isLotHandoff = (value: unknown): value is TemporaryLotHandoff =>
  typeof value === 'object' &&
  value !== null &&
  'pendingLot' in value &&
  typeof (value as { pendingLot: { lot?: unknown } }).pendingLot?.lot === 'object';

export const TemporaryPutawayScreen = () => {
  useScreenTitle(t.title);
  const routed = useLocation();

  return isLotHandoff(routed.state) ? (
    <TemporaryLotMode found={routed.state.pendingLot} />
  ) : (
    <TemporaryTaskMode />
  );
};

const isHandoff = (value: unknown): value is TemporaryPutawayHandoff =>
  typeof value === 'object' &&
  value !== null &&
  'task' in value &&
  typeof (value as { task: unknown }).task === 'object';

const TemporaryTaskMode = () => {
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const queryClient = useQueryClient();
  const { worker } = useWorkerSession();
  const routed = useLocation();
  const handoff = isHandoff(routed.state) ? routed.state : null;
  const task = handoff?.task ?? null;

  const [draft, setDraft] = useState<TemporaryDraft>({
    location: null,
    reasonCode: '',
    remarks: '',
  });
  const [scanned, setScanned] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const inFlight = useRef(false);

  const patch = (next: Partial<TemporaryDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
  };

  const [scanSeq, setScanSeq] = useState(0);
  const [sending, setSending] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  const scanField = useScanField({
    onScan: (value) => {
      setScanned(value.trim());
      setScanSeq((seq) => seq + 1);
    },
  });

  const fresh = usePutawayTask(task?.putawayTaskId ?? null);
  const known = task !== null && isAlreadyPutAway(task) ? task : (fresh.data ?? task);
  const queuedCount = task === null ? 0 : queuedCountOf(pendingOf(t.record), task.putawayTaskId);

  const locations = useLocations(task?.warehouseId ?? null);
  const byCode = useLocationByCode(task?.warehouseId ?? null, scanned);
  const reasons = useCodeValues(PUTAWAY_TASK_TEMPORARY_REASON);
  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);
  const itemCode = useItemCodes(task === null ? [] : [task.itemId]);

  const stockable = temporaryLocationsOf(locations.data ?? []);

  const scannedLocation = scanned === null ? null : (byCode.data ?? null);
  const location = scanned === null ? draft.location : scannedLocation;
  const pickable =
    location !== null && !stockable.some((each) => each.locationId === location.locationId)
      ? [...stockable, location]
      : stockable;
  const ready =
    loaded &&
    !fresh.isPending &&
    canSubmit(known, { ...draft, location }, worker !== null, queuedCount);

  const scanMissed = scanned !== null && byCode.isSuccess && byCode.data === null;

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  const scanFound = scanned !== null && scannedLocation !== null;

  useEffect(() => {
    if (scanFound) {
      signal('confirm');
    }
  }, [scanFound, scanSeq]);

  useBackStep(listOpen, () => {
    setListOpen(false);
  });

  const placeOf = (locationId: number | null | undefined): string => {
    const found = locations.data?.find((each) => each.locationId === locationId);

    return found === undefined ? '' : locationNameOrCode(found);
  };
  const allowedNameOf: AllowedNameOf = (allowed) =>
    placeOf(allowed.locationId) || locationNameOrCode(allowed);

  const submit = async () => {
    if (task === null || location === null || worker === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSending(true);
    setSaveFailed(false);

    const entry = toOutboxDraft(task, draft, location, new Date(), worker.workerNo);

    try {
      try {
        await enqueue(entry);
      } catch {
        setSaveFailed(true);
        return;
      }

      const result = await flush().catch(() => null);

      await queryClient.invalidateQueries({ queryKey: putawayKeys.task(task.putawayTaskId) });

      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === entry.idempotencyKey;

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(entry.idempotencyKey)
      ) {
        setOutcome('rejected');
        return;
      }

      setOutcome(result === null || result.remaining.some(mine) ? 'queued' : 'sent');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  if (task === null) {
    return (
      <div className="temporary">
        <AlertBanner variant="warning" title={t.noTask.title}>
          {t.noTask.description}
        </AlertBanner>
        <Link className="action-link" to="/putaway">
          {t.noTask.action}
        </Link>
      </div>
    );
  }

  if (outcome !== null) {
    return (
      <div className="temporary">
        {outcome === 'sent' ? (
          <ResultHead tone="success" title={t.sent.title} description={t.sent.description} />
        ) : null}
        {outcome === 'queued' ? (
          <ResultHead tone="pending" title={t.queued.title} description={t.queued.description} />
        ) : null}
        {outcome === 'rejected' ? <RejectedNotice title={t.rejected.title} /> : null}
        <Link className="action-link" to="/putaway">
          {t.done}
        </Link>
      </div>
    );
  }

  return (
    <div className="temporary with-bottom-action-bar">
      <ScanZone
        field={scanField}
        label={t.location.scanLabel}
        prompt={location === null ? t.location.scanPlaceholder : t.location.standby}
        error={
          scanned !== null && byCode.isSuccess && byCode.data === null
            ? t.location.notFound(scanned)
            : undefined
        }
        checking={scanned !== null && byCode.isPending ? t.location.loading : null}
        tools={
          locations.data === undefined || listOpen ? undefined : (
            <IconButton
              className="temporary__zone-button"
              icon="list"
              size="lg"
              aria-label={t.location.pickAction}
              onClick={() => {
                setListOpen(true);
              }}
            />
          )
        }
      />

      <div className="task-header-wrap">
        <TaskHeader
          fields={[
            {
              label: t.task.itemLabel,
              value: referenceLabel(itemCode(task.itemId)),
              strong: true,
            },
            { label: t.task.qtyLabel, value: `${String(task.taskQty)} ${uomOf(task.uomId)}` },
            { label: t.task.taskNoLabel, value: task.putawayTaskNo },
          ]}
        >
          <div className="temporary__route">
            <span className="temporary__tag">{t.record}</span>
            <TaskRoute
              from={t.task.origin(placeOf(task.fromLocationId))}
              to={allowedSummaryOf(task, allowedNameOf) ?? undefined}
              missing={t.task.anywhere}
            />
          </div>
        </TaskHeader>
      </div>

      {known !== null && isAlreadyPutAway(known) ? (
        <AlertBanner variant="error" title={t.task.already}>
          {placeOf(known.actualLocationId) === ''
            ? null
            : t.task.alreadyAt(placeOf(known.actualLocationId))}
        </AlertBanner>
      ) : null}
      {queuedCount > 0 && !sending ? (
        <AlertBanner variant="warning" title={t.task.queued}>
          {t.task.queuedWhy}
        </AlertBanner>
      ) : null}

      <section className="temporary__section">
        <h2 className="temporary__hidden">{t.location.legend}</h2>
        {byCode.isError ? (
          <FailureBanner variant="error" title={failureText(byCode.error, t.location.loadFailed)} />
        ) : null}

        {locations.isPending && listOpen ? <ListLoading label={t.location.loading} /> : null}
        {locations.isError ? (
          <FailureBanner
            variant="error"
            title={failureText(locations.error, t.location.loadFailed)}
          />
        ) : null}
        {locations.isSuccess && locations.data.length === 0 ? (
          <AlertBanner variant="warning" title={t.location.none} />
        ) : null}
        {locations.data === undefined || !listOpen ? null : (
          <div className="temporary__field">
            <label className="temporary__hidden" htmlFor="temporary-location">
              {t.location.pickLabel}
            </label>
            <Select
              id="temporary-location"
              placeholder={t.location.pickPlaceholder}
              size="md"
              value={location === null ? null : String(location.locationId)}
              onChange={(value) => {
                setScanned(null);
                patch({
                  location: pickable.find((each) => each.locationId === Number(value)) ?? null,
                });
              }}
              options={pickable.map((each) => ({
                value: String(each.locationId),
                label: locationNameOrCode(each),
              }))}
            />
          </div>
        )}

        {location === null ? null : (
          <p className="temporary__chosen">
            <Icon name="check_circle" size={20} />
            <span>{locationNameOrCode(location)}</span>
          </p>
        )}
      </section>

      <section className="temporary__section">
        <h2 className="list-title">{t.reason.legend}</h2>
        {reasons.isPending ? <ListLoading label={t.reason.loading} rows={2} /> : null}
        {reasons.isError ? <p className="temporary__note">{t.reason.loadFailed}</p> : null}
        {reasons.isSuccess && reasons.data.length === 0 ? (
          <AlertBanner variant="warning" title={t.reason.empty} />
        ) : null}
        {reasons.data === undefined || reasons.data.length === 0 ? null : (
          <ChoiceRow
            label={t.reason.label}
            options={reasons.data.map((each) => ({ value: each.code, label: each.name }))}
            value={draft.reasonCode === '' ? null : draft.reasonCode}
            onChange={(value) => {
              patch({ reasonCode: value });
            }}
          />
        )}

        <label className="line-field">
          <span className="line-field__label">{t.reason.remarksLabel}</span>
          <input
            className="line-field__input"
            type="text"
            value={draft.remarks}
            onChange={(event) => {
              patch({ remarks: event.target.value });
            }}
          />
        </label>
      </section>

      {saveFailed || worker === null ? (
        <section className="temporary__section">
          {saveFailed ? (
            <AlertBanner variant="error" title={t.saveFailed.title}>
              {t.saveFailed.description}
            </AlertBanner>
          ) : null}
        </section>
      ) : null}

      <BottomActionBar
        primary={{
          label: t.submit,
          disabled: !ready,
          lockReason: ready
            ? undefined
            : location === null
              ? t.location.locked
              : draft.reasonCode === '' && draft.remarks.trim() === ''
                ? t.reason.needsOne
                : undefined,
          onClick: () => void submit(),
        }}
      />
    </div>
  );
};
