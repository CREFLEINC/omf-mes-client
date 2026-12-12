import { AlertBanner, Icon, IconButton, Radio, RadioGroup, Select, TextArea } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { useCodeValues } from '../../patterns/code-values';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { useLocationByCode, useLocations, type Location } from '../../patterns/locations';
import { uomLabelOf, useItemCodes, useUomCodes } from '../../patterns/masters';
import { referenceLabel } from '../../patterns/reference';
import { useOutbox } from '../../patterns/outbox';
import { useScanField } from '../../patterns/use-scan-field';
import { ResultHead } from '../../patterns/result-head';
import { ScanZone } from '../../patterns/scan-zone';
import { TASK_FACTS, TaskRoute } from '../../patterns/task-facts';
import { TaskHeader } from '../../patterns/task-header';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { allowedSummaryOf, type PutawayTask } from '../putaway/putaway';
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

  const codeOf = (locationId: number | null | undefined): string =>
    locations.data?.find((each) => each.locationId === locationId)?.locationCode ?? '';

  const submit = async () => {
    if (task === null || location === null || worker === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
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
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Link className="action-link" to="/putaway">
          {t.done}
        </Link>
      </div>
    );
  }

  return (
    <div className="temporary with-bottom-action-bar">
      <TaskHeader fields={[]}>
        <div className="temporary__card">
          <dl className={`temporary__task-fields ${TASK_FACTS}`}>
            <div>
              <dt>{t.task.itemLabel}</dt>
              <dd>
                <strong>{referenceLabel(itemCode(task.itemId))}</strong>
              </dd>
            </div>
            <div>
              <dt>{t.task.taskNoLabel}</dt>
              <dd>{task.putawayTaskNo}</dd>
            </div>
            <div>
              <dt>{t.task.qtyLabel}</dt>
              <dd>{`${String(task.taskQty)} ${uomOf(task.uomId)}`}</dd>
            </div>
          </dl>
          <TaskRoute
            from={t.task.origin(codeOf(task.fromLocationId))}
            to={allowedSummaryOf(task) ?? undefined}
            missing={t.task.anywhere}
          />
        </div>
      </TaskHeader>

      <p className="temporary__notice">
        <Icon name="info" size={20} />
        <span>
          <b>{t.banner.title}</b> <span>{t.banner.description}</span>
        </span>
      </p>

      <section className="temporary__section">
        {known !== null && isAlreadyPutAway(known) ? (
          <AlertBanner variant="error" title={t.task.already}>
            {codeOf(known.actualLocationId) === ''
              ? null
              : t.task.alreadyAt(codeOf(known.actualLocationId))}
          </AlertBanner>
        ) : null}
        {queuedCount > 0 ? (
          <AlertBanner variant="warning" title={t.task.queued}>
            {t.task.queuedWhy}
          </AlertBanner>
        ) : null}
      </section>

      <section className="temporary__section">
        <h2 className="temporary__hidden">{t.location.legend}</h2>
        <ScanZone
          field={scanField}
          label={t.location.scanLabel}
          prompt={location === null ? t.location.scanPlaceholder : t.location.standby}
          standby={location !== null}
          error={
            scanned !== null && byCode.isSuccess && byCode.data === null
              ? t.location.notFound(scanned)
              : undefined
          }
          tools={
            <span className="temporary__zone-buttons">
              {locations.data === undefined || listOpen ? null : (
                <IconButton
                  className="temporary__zone-button"
                  icon="list"
                  size="lg"
                  aria-label={t.location.pickAction}
                  onClick={() => {
                    setListOpen(true);
                  }}
                />
              )}
              <IconButton
                className="temporary__zone-button"
                icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
                size="lg"
                aria-label={scanField.manual ? t.location.manualSubmit : t.location.manual}
                onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
              />
            </span>
          }
        />
        {scanned !== null && byCode.isPending ? <p role="status">{t.location.loading}</p> : null}
        {byCode.isError ? (
          <FailureBanner variant="error" title={failureText(byCode.error, t.location.loadFailed)} />
        ) : null}

        {locations.isPending ? <p role="status">{t.location.loading}</p> : null}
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
            <label htmlFor="temporary-location">{t.location.pickLabel}</label>
            <Select
              id="temporary-location"
              placeholder={t.location.pickPlaceholder}
              size="xl"
              value={location === null ? null : String(location.locationId)}
              onChange={(value) => {
                setScanned(null);
                patch({
                  location: pickable.find((each) => each.locationId === Number(value)) ?? null,
                });
              }}
              options={pickable.map((each) => ({
                value: String(each.locationId),
                label: `${each.locationCode} ${each.locationName}`,
              }))}
            />
          </div>
        )}

        {location === null ? null : (
          <>
            <p className="temporary__chosen">
              <Icon name="check_circle" size={20} />
              <span>{t.location.chosen(location.locationCode, location.locationName)}</span>
            </p>
          </>
        )}
      </section>

      <section className="temporary__section">
        <h2>{t.reason.legend}</h2>
        {reasons.isPending ? <p role="status">{t.reason.loading}</p> : null}
        {reasons.isError ? <p className="temporary__note">{t.reason.loadFailed}</p> : null}
        {reasons.isSuccess && reasons.data.length === 0 ? (
          <AlertBanner variant="warning" title={t.reason.empty} />
        ) : null}
        {reasons.data === undefined || reasons.data.length === 0 ? null : (
          <div className="temporary__field temporary__reasons">
            <span id="temporary-reason-label" className="temporary__hidden">
              {t.reason.label}
            </span>
            <RadioGroup
              name="temporary-reason"
              aria-labelledby="temporary-reason-label"
              value={draft.reasonCode}
              onChange={(value) => {
                patch({ reasonCode: value });
              }}
            >
              {reasons.data.map((each) => (
                <Radio key={each.code} value={each.code}>
                  {each.name}
                </Radio>
              ))}
            </RadioGroup>
          </div>
        )}

        <TextArea
          label={t.reason.remarksLabel}
          size="lg"
          fullWidth
          rows={2}
          value={draft.remarks}
          onChange={(event) => {
            patch({ remarks: event.target.value });
          }}
        />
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
