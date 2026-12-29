import { AlertBanner, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { CardProblem, QtyField, steppedQty, WorkCard } from '../../patterns/work-card';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useLoadFailure } from '../../patterns/load-failure';
import { useLotUnits, withLotUnit } from '../../patterns/lot-unit';
import { createIdempotencyKey, useOutbox } from '../../patterns/outbox';
import { toApiError } from '../../patterns/request';
import { useResetAfterSend } from '../../patterns/reset-after-send';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { useScanField } from '../../patterns/use-scan-field';
import {
  waitingNotice,
  WorkResult,
  useWorkResult,
  type WorkResultNotice,
} from '../../patterns/work-result';
import { useWorkerSession } from '../../patterns/worker-session';
import { FindByWorkOrder } from './find-by-wo';
import {
  useLocationLookup,
  useLocationStep,
  useReturnLookup,
  useSendReturn,
  RETURN_PATH,
  waitingReturnsKey,
  type ReturnWorkOrderLot,
} from './queries';
import {
  defaultQtyInputOf,
  doneOf,
  isReturnQueued,
  locationLookupFailureOf,
  lookupMessageOf,
  lotOf,
  parseQty,
  qtyProblemOf,
  qtyReady,
  qtyText,
  sendFailureOf,
  toReceiveBody,
  toReturnDraft,
  type Done,
  type ReturnLot,
  type ReturnTarget,
} from './return';
import { WaitingReturnList } from './waiting-list';
import './screen.css';

const t = messages.materialReturn;
const wr = messages.workResult;

const QTY_FIELD_ID = 'material-return-qty';

type Step = 'lot' | 'qty' | 'location';

type LocationState =
  | { kind: 'checking'; code: string }
  | { kind: 'confirm'; target: ReturnTarget }
  | { kind: 'blocked'; place: string; message: string };

type LocationError =
  | { kind: 'notFound'; code: string }
  | { kind: 'notProduction'; code: string }
  | { kind: 'rejected'; message: string }
  | { kind: 'failed'; cause: unknown };

const returnedText = (lot: ReturnLot, qty: number): string =>
  `${lot.itemCode} ${qtyText(qty, lot.uomCode).replace(' ', '\u00a0')}`;

const doneNoticeOf = (done: Done): WorkResultNotice => {
  const what = returnedText(done.lot, done.qty);

  switch (done.kind) {
    case 'located':
      return {
        tone: 'done',
        title: wr.stored(what),
        body: wr.atWarehouse(done.placeName, done.warehouseName),
      };
    case 'staged':
      return { tone: 'done', title: wr.staged(what) };
    case 'whole':
      return { tone: 'done', title: wr.received(what), body: done.warehouseName };
  }
};

export const MaterialReturnScreen = () => {
  useScreenTitle(t.pda.title);

  const { worker } = useWorkerSession();
  const { enqueue, pendingEntries } = useOutbox();
  const queryClient = useQueryClient();
  const queuedReturns = pendingEntries.filter((entry) => entry.path === RETURN_PATH);
  useResetAfterSend(queuedReturns.length, waitingReturnsKey);
  const lookup = useReturnLookup();
  const locationLookup = useLocationLookup();
  const send = useSendReturn();
  const failureText = useLoadFailure();

  const [step, setStep] = useState<Step>('lot');
  const [finding, setFinding] = useState(false);
  const [lot, setLot] = useState<ReturnLot | null>(null);
  const unitOf = useLotUnits(lot === null ? [] : [lot]);
  const [lotError, setLotError] = useState<string | null>(null);
  const [qtyInput, setQtyInput] = useState('');
  const [padOpen, setPadOpen] = useState(false);
  const [location, setLocation] = useState<LocationState | null>(null);
  const [locationError, setLocationError] = useState<LocationError | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const workResult = useWorkResult();
  const inFlight = useRef(false);
  const attempt = useRef<{ target: string; key: string; now: Date } | null>(null);

  const locationStep = useLocationStep(lot?.issueWarehouseId ?? null);
  const qty = parseQty(qtyInput);
  const busy = lookup.isPending || locationLookup.isPending || send.isPending;

  const startOver = (): void => {
    setStep('lot');
    setLot(null);
    setLotError(null);
    setQtyInput('');
    setPadOpen(false);
    setLocation(null);
    setLocationError(null);
    setSendError(null);
    attempt.current = null;
  };

  const finish = (notice: WorkResultNotice): void => {
    queryClient.removeQueries({ queryKey: waitingReturnsKey });
    startOver();
    workResult.show(notice);
  };

  const toQty = (next: ReturnLot): void => {
    setLot(next);
    setLotError(null);
    setQtyInput(defaultQtyInputOf(next));
    setStep('qty');
    setPadOpen(true);
  };

  const backTo = (target: Step): void => {
    setLocation(null);
    setLocationError(null);
    setSendError(null);
    if (target === 'lot') {
      startOver();
      return;
    }
    setStep(target);
    if (target === 'qty') setPadOpen(true);
  };

  useBackStep(step === 'location', () => {
    backTo('qty');
  });
  useBackStep(step === 'qty', () => {
    backTo('lot');
  });

  const openLot = (
    value: string,
    picked: { workOrderId: number; lot: ReturnWorkOrderLot } | null = null,
  ): void => {
    const lotNo = value.trim();
    if (lotNo === '' || busy) return;
    setLotError(null);
    workResult.clear();
    lookup.mutate(lotNo, {
      onSuccess: (found) => {
        signal('confirm');
        toQty(lotOf(found, picked));
      },
      onError: (cause) => {
        signal('reject');
        const error = toApiError(cause);
        setLotError(
          lookupMessageOf(error) ??
            (error.kind !== 'network' && error.status === 404
              ? t.pop.notFound(lotNo)
              : t.pop.lookupFailed),
        );
      },
    });
  };

  const keyFor = (targetKey: string): { key: string; now: Date } => {
    if (attempt.current === null || attempt.current.target !== targetKey) {
      attempt.current = { target: targetKey, key: createIdempotencyKey(), now: new Date() };
    }
    return attempt.current;
  };

  const submit = async (target: ReturnTarget | null): Promise<void> => {
    if (lot === null || qty === null || worker === null || inFlight.current) return;

    inFlight.current = true;
    setSendError(null);
    const { key, now } = keyFor(
      JSON.stringify([lot.lotId, qty, target?.locationId ?? null, target?.confirmUndesignated]),
    );
    const body = toReceiveBody(lot, qty, target, now);

    try {
      if (!globalThis.navigator.onLine) {
        await enqueue(toReturnDraft(lot, body, key, worker.workerNo));
        finish(waitingNotice(returnedText(lot, qty)));
        return;
      }

      const response = await send.mutateAsync({
        body,
        idempotencyKey: key,
        workerNo: worker.workerNo,
      });
      finish(doneNoticeOf(doneOf(lot, qty, target, response)));
    } catch (cause) {
      const failure = sendFailureOf(toApiError(cause), lot.uomCode);

      if (failure.kind === 'queue') {
        try {
          await enqueue(toReturnDraft(lot, body, key, worker.workerNo));
          finish(waitingNotice(returnedText(lot, qty)));
        } catch {
          setSendError(t.pop.submitFailed);
        }
        return;
      }

      signal('reject');
      attempt.current = null;
      if (failure.kind === 'confirm' && target !== null) {
        setLocation({ kind: 'confirm', target: { ...target, confirmUndesignated: true } });
        return;
      }
      if (target !== null) {
        setLocation({
          kind: 'blocked',
          place: target.placeName,
          message: failure.kind === 'rejected' ? (failure.message ?? t.pop.submitFailed) : '',
        });
        return;
      }
      setSendError(failure.kind === 'rejected' ? (failure.message ?? t.pop.submitFailed) : null);
    } finally {
      inFlight.current = false;
    }
  };

  const scanLocation = (value: string): void => {
    const code = value.trim();
    if (code === '' || busy || lot === null) return;
    setLocation({ kind: 'checking', code });
    setLocationError(null);
    setSendError(null);
    locationLookup.mutate(code, {
      onSuccess: (found) => {
        void submit({
          locationId: found.locationId,
          locationCode: found.locationCode,
          placeName: found.placeName,
          warehouseName: found.warehouse.warehouseName,
          confirmUndesignated: false,
        });
      },
      onError: (cause) => {
        signal('reject');
        setLocation(null);
        const failure = locationLookupFailureOf(toApiError(cause));
        setLocationError(
          failure.kind === 'failed'
            ? { kind: 'failed', cause }
            : failure.kind === 'rejected'
              ? failure
              : { kind: failure.kind, code },
        );
      },
    });
  };

  const lotField = useScanField({
    onScan: (value) => {
      openLot(value);
    },
  });
  const locationField = useScanField({ onScan: scanLocation });

  if (finding) {
    return (
      <div className="mreturn">
        <FindByWorkOrder
          onClose={() => {
            setFinding(false);
          }}
          onPick={(picked) => {
            setFinding(false);
            toQty(picked);
          }}
        />
      </div>
    );
  }

  const qtyProblem = lot === null ? null : qtyProblemOf(qtyInput, lot);
  const qtyMessage =
    lot === null || qtyProblem === null
      ? null
      : qtyProblem === 'integer'
        ? t.pop.qtyInteger
        : lot.suggestedQty === null
          ? t.pop.qtyOver(qtyText(lot.returnableQty, lot.uomCode))
          : t.pda.qtyMax(qtyText(lot.returnableQty, lot.uomCode));
  const locationErrorText =
    locationError === null
      ? null
      : locationError.kind === 'notFound'
        ? t.pda.locationNotFound(locationError.code)
        : locationError.kind === 'notProduction'
          ? t.pda.locationNotProduction(locationError.code)
          : locationError.kind === 'rejected'
            ? locationError.message
            : failureText(locationError.cause, t.pda.locationLookupFailed, {
                caution: t.pda.locationLookupCaution,
              });

  const sendErrorBanner =
    sendError === null ? null : (
      <AlertBanner variant="error" title={t.pda.sendFailedTitle}>
        {sendError}
      </AlertBanner>
    );

  return (
    <div
      className={
        padOpen && step === 'qty'
          ? 'mreturn with-bottom-action-bar docked-pad-open'
          : 'mreturn with-bottom-action-bar'
      }
    >
      {lot !== null && step !== 'lot' ? (
        <WorkCard
          label={lot.itemCode}
          status={{
            tone: 'success',
            title: t.pda.lotChosen,
            details: [
              lot.fieldReturnQty !== null
                ? t.pda.fieldReturnOf(qtyText(lot.fieldReturnQty, lot.uomCode))
                : lot.suggestedQty === null
                  ? t.pda.returnableOf(qtyText(lot.returnableQty, lot.uomCode))
                  : t.pda.leftOf(qtyText(lot.suggestedQty, lot.uomCode)),
            ],
          }}
          action={
            <IconButton
              icon="restart_alt"
              size="md"
              aria-label={t.pda.stepCard(t.pda.steps.lot)}
              onClick={() => {
                if (!busy) backTo('lot');
              }}
            />
          }
          item={{
            code: lot.itemCode,
            name: lot.itemName,
            lot: <span data-full-lot={lot.lotNo}>LOT {withLotUnit(lot.lotNo, unitOf(lot))}</span>,
          }}
        >
          <QtyField
            field={
              <input
                id={QTY_FIELD_ID}
                aria-label={t.pda.qty}
                aria-invalid={qtyMessage === null ? undefined : true}
                inputMode="none"
                autoComplete="off"
                disabled={busy}
                value={qtyInput}
                onChange={(event) => {
                  setQtyInput(event.target.value);
                }}
                onFocus={() => {
                  if (step === 'location') backTo('qty');
                  setPadOpen(true);
                }}
              />
            }
            unitName={lot.uomCode}
            canMinus={!busy && qtyReady(steppedQty(qtyInput, -1), lot)}
            canPlus={!busy && qtyReady(steppedQty(qtyInput, 1), lot)}
            onStep={(delta) => {
              if (step === 'location') backTo('qty');
              setQtyInput(steppedQty(qtyInput, delta));
            }}
          />
          {qtyMessage === null ? null : <CardProblem>{qtyMessage}</CardProblem>}
        </WorkCard>
      ) : null}

      {step === 'lot' ? (
        <section className="mreturn__section">
          <ScanZone
            field={lotField}
            label={t.pda.scan}
            prompt={t.pda.scanSub}
            error={lotError ?? undefined}
          />
          {lookup.isPending ? <p role="status">{t.pop.looking}</p> : null}
          <WorkResult result={workResult} />
          <WaitingReturnList
            isQueued={(workOrderId, lotId) => isReturnQueued(queuedReturns, workOrderId, lotId)}
            onPick={(workOrder, picked) => {
              openLot(picked.lotNo, { workOrderId: workOrder.workOrderId, lot: picked });
            }}
          />
        </section>
      ) : null}

      {step === 'qty' && lot !== null ? sendErrorBanner : null}

      {step === 'location' && lot !== null ? (
        <section className="mreturn__section">
          {location?.kind === 'confirm' ? (
            <AlertBanner
              variant="warning"
              title={t.pda.undesignatedTitle(
                t.pda.locationAt(location.target.placeName, location.target.warehouseName),
                lot.itemCode,
              )}
            >
              {t.pda.undesignatedBody(lot.itemCode)}
            </AlertBanner>
          ) : (
            <>
              {location?.kind === 'blocked' ? (
                <AlertBanner variant="error" title={t.pda.blockedTitle(location.place)}>
                  {location.message}
                </AlertBanner>
              ) : null}
              <p className="mreturn__guide">{t.pda.locationGuide}</p>
              <ScanZone
                field={locationField}
                label={t.pda.location}
                prompt={t.pda.locationSub}
                error={locationErrorText ?? undefined}
              />
              {location?.kind === 'checking' ? <p role="status">{t.pda.sending}</p> : null}
            </>
          )}
          {sendErrorBanner}
        </section>
      ) : null}

      {step === 'lot' ? (
        <BottomActionBar
          secondary={{
            label: t.findByWo.title,
            onClick: () => {
              workResult.clear();
              setFinding(true);
            },
          }}
        />
      ) : step === 'qty' && lot !== null ? (
        <BottomActionBar
          primary={{
            label: locationStep.needed ? t.pda.next : t.pda.submit,
            busy: send.isPending,
            disabled: !qtyReady(qtyInput, lot) || locationStep.deciding || busy,
            onClick: () => {
              setPadOpen(false);
              setLocation(null);
              setLocationError(null);
              setSendError(null);
              if (!locationStep.needed) {
                void submit(null);
                return;
              }
              setStep('location');
            },
          }}
        />
      ) : step === 'location' && location?.kind === 'confirm' ? (
        <BottomActionBar
          primary={{
            label: t.pda.confirm,
            busy: send.isPending,
            onClick: () => {
              void submit(location.target);
            },
          }}
          secondary={{
            label: t.pda.otherLocation,
            onClick: () => {
              setLocation(null);
            },
          }}
        />
      ) : step === 'location' ? (
        <BottomActionBar
          primary={{
            label: t.pda.skip,
            busy: send.isPending && location === null,
            disabled: busy,
            onClick: () => {
              void submit(null);
            },
          }}
        />
      ) : null}

      {step === 'qty' && padOpen ? (
        <DockedNumberPad
          head={t.pda.qty}
          fieldId={QTY_FIELD_ID}
          value={qtyInput}
          onChange={setQtyInput}
          onClose={() => {
            setPadOpen(false);
          }}
          allowDecimal={lot?.uomCode !== 'EA'}
          replaceOnFirstKey
        />
      ) : null}
    </div>
  );
};
