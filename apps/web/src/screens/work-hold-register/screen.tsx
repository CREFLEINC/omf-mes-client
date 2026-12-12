import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { useEffect, useId, useRef, useState } from 'react';

import {
  PuActionBar,
  PuButton,
  PuCols,
  PuNote,
  PuScreen,
  puToast,
} from '../../patterns/pop-uniform';
import { ApiRequestError } from '../../patterns/request';

import { resolveActions } from './actions';
import { useNow } from './use-now';
import { useWorkHoldEntry } from './entry-context';
import { EventHistoryPanel } from './event-history-panel';
import { EMPTY_HOLD_DRAFT, validateHoldDraft, type HoldDraft } from './hold-draft';
import { HoldForm } from './hold-form';
import { describeError, LoadErrorBanner } from './load-error-banner';
import { EndConfirmDialog } from './end-confirm-dialog';
import { toEndGroup, toResumeGroup, toStopGroup, type HoldTarget } from './event-request';
import { useWorkHoldOutbox, type OutboxDraft } from './outbox';
import { DIRECTION_END } from './codes';
import { useOpenSession, useSessionEvents, workHoldKeys } from './queries';
import { useHoldReasons } from './reason-options';
import { SessionPanel } from './session-panel';
import { isRunningSession, isStoppedSession } from './types';
import { WorkOrderBand } from './wo-band';

import './uniform.css';

const t = messages.workHoldRegister;

export const WorkHoldRegisterScreen = () => {
  const { workOrderId, workerNo } = useWorkHoldEntry();
  const titleId = useId();
  const now = useNow();

  const [draft, setDraft] = useState<HoldDraft>(EMPTY_HOLD_DRAFT);
  const [draftError, setDraftError] = useState<string | null>(null);

  const [isEndConfirmOpen, setEndConfirmOpen] = useState(false);
  const [sessionFolded, setSessionFolded] = useState(false);

  const session = useOpenSession(workOrderId);
  const events = useSessionEvents(session.session?.workSessionId ?? null);
  const reasons = useHoldReasons();
  const outbox = useWorkHoldOutbox();
  const endedHere = outbox.lastSentType === DIRECTION_END;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isLockedRejection = outbox.rejection?.kind === 'stateLocked';

  useEffect(() => {
    if (endedHere) puToast(t.toast.ended);
  }, [endedHere]);

  useEffect(() => {
    if (isLockedRejection) void queryClient.invalidateQueries({ queryKey: workHoldKeys.all });
  }, [isLockedRejection, queryClient]);

  const latestSessionStamp = useRef(session.dataUpdatedAt);

  useEffect(() => {
    latestSessionStamp.current = session.dataUpdatedAt;
  }, [session.dataUpdatedAt]);

  const [stampAtSend, setStampAtSend] = useState<number | null>(null);

  useEffect(() => {
    if (outbox.sentCount === 0) return;

    setStampAtSend(latestSessionStamp.current);
    void queryClient.invalidateQueries({ queryKey: workHoldKeys.all });
  }, [outbox.sentCount, queryClient]);

  const sendAwaitingRefresh = stampAtSend !== null && session.dataUpdatedAt === stampAtSend;

  const inputDisabled = session.session === null;

  const stopped = session.session !== null && isStoppedSession(session.session);
  const running = session.session !== null && isRunningSession(session.session);

  const { canStop, canResume, canEnd } = resolveActions({
    running,
    stopped,
    lastQueuedType: outbox.lastQueuedType,
    lastSentType: sendAwaitingRefresh ? outbox.lastSentType : null,
    isRefetching: session.isFetching,
  });

  const submit = (toGroup: (target: HoldTarget) => OutboxDraft[] | null): boolean => {
    if (session.session === null || workerNo === null) return false;

    const group = toGroup({
      workOrderId: session.session.workOrderId,
      workSessionId: session.session.workSessionId,
      workerNo,
    });

    if (group === null) {
      setDraftError(t.form.reasonRequired);

      return false;
    }

    outbox.enqueueGroup(group);
    setDraft(EMPTY_HOLD_DRAFT);
    setDraftError(null);

    return true;
  };

  const handleStop = (): void => {
    const invalid = validateHoldDraft(draft, reasons.reasons);

    if (invalid !== null) {
      setDraftError(invalid === 'reasonRequired' ? t.form.reasonRequired : t.form.reasonUnknown);

      return;
    }

    const occurredAt = new Date().toISOString();

    if (submit((target) => toStopGroup(draft, occurredAt, target))) puToast(t.toast.stopped);
  };

  const handleResume = (): void => {
    const occurredAt = new Date().toISOString();

    if (submit((target) => toResumeGroup(occurredAt, target))) puToast(t.toast.resumed);
  };

  const handleEnd = (): void => {
    const endedAt = new Date().toISOString();

    setEndConfirmOpen(false);
    submit((target) => toEndGroup(endedAt, target));
  };

  const resetDraft = (): void => {
    setDraft(EMPTY_HOLD_DRAFT);
    setDraftError(null);
  };

  const notes = (
    <>
      {workerNo === null && <PuNote tone="warn">{messages.popChrome.workerMissing}</PuNote>}

      {workOrderId === null && <PuNote tone="warn">{t.entry.missingWorkOrder}</PuNote>}

      {workOrderId !== null &&
        !session.isError &&
        !session.isPending &&
        session.session === null && (
          <PuNote tone="warn">
            {endedHere ? t.session.ended(messages.workStart.title) : t.session.none}
          </PuNote>
        )}

      {(outbox.pendingCount > 0 || !outbox.isOnline) && (
        <PuNote tone="warn">
          <b>{t.outbox.pending(outbox.pendingCount)}</b>{' '}
          {outbox.isOnline ? t.outbox.queued : t.outbox.offline}
        </PuNote>
      )}

      {outbox.isStalled && outbox.pendingCount > 0 && !isLockedRejection && (
        <PuNote
          tone="warn"
          action={
            <PuButton size="sm" onClick={outbox.retryNow}>
              {t.outbox.retryNow}
            </PuButton>
          }
        >
          <b>{t.outbox.stalled}</b> {t.outbox.pending(outbox.pendingCount)}
        </PuNote>
      )}

      {outbox.rejection !== null &&
        (isLockedRejection ? (
          <PuNote
            tone="bad"
            action={
              <PuButton size="sm" onClick={() => void navigate('/pop/work-start')}>
                {t.outbox.toWorkStart(messages.workStart.title)}
              </PuButton>
            }
          >
            <b>{t.outbox.locked}</b> {describeError(outbox.rejection)}
          </PuNote>
        ) : (
          <LoadErrorBanner
            error={new ApiRequestError(outbox.rejection)}
            title={t.outbox.rejected}
            onRetry={outbox.clearRejection}
          />
        ))}
    </>
  );

  return (
    <PuScreen
      className="wh-screen"
      labelledBy={titleId}
      band={workOrderId !== null}
      actionBar={
        <PuActionBar label={t.title}>
          <PuButton
            icon="reset"
            disabled={inputDisabled || (draft.reasonCode === null && draft.remarks === '')}
            onClick={resetDraft}
          >
            {t.form.reset}
          </PuButton>
          <PuButton
            disabled={inputDisabled || workerNo === null || !canResume}
            onClick={handleResume}
          >
            {t.form.resumeAction}
          </PuButton>
          <PuButton
            variant="primary"
            disabled={inputDisabled || workerNo === null || !canStop || draft.reasonCode === null}
            onClick={handleStop}
          >
            {t.form.stopAction}
          </PuButton>
        </PuActionBar>
      }
    >
      <h1 id={titleId} className="visually-hidden">
        {t.title}
      </h1>

      {workOrderId !== null && <WorkOrderBand workOrderId={workOrderId} />}

      <PuCols variant="list">
        <SessionPanel
          session={session.session}
          isPending={workOrderId !== null && session.isPending}
          error={
            session.isError ? (
              <LoadErrorBanner
                error={session.error}
                title={t.session.loadFailed}
                onRetry={session.refetch}
              />
            ) : null
          }
          now={now}
          canEnd={canEnd && workerNo !== null}
          isStopped={stopped}
          onEnd={() => {
            setEndConfirmOpen(true);
          }}
          fold={{
            label: t.session.sectionLabel,
            folded: sessionFolded,
            onChange: setSessionFolded,
          }}
          history={
            events.isError ? (
              <LoadErrorBanner
                error={events.error}
                title={t.history.loadFailed}
                onRetry={events.refetch}
              />
            ) : (
              <EventHistoryPanel
                events={events.events}
                reasons={reasons.reasons}
                isPending={events.isPending}
              />
            )
          }
        />

        <HoldForm
          draft={draft}
          disabled={inputDisabled}
          reasons={reasons}
          error={draftError}
          notes={notes}
          onReasonChange={(code) => {
            setDraft((prev) => ({ ...prev, reasonCode: code }));
            setDraftError(null);
          }}
          onRemarksChange={(remarks) => {
            setDraft((prev) => ({ ...prev, remarks }));
          }}
        />
      </PuCols>

      {isEndConfirmOpen && session.session !== null && (
        <EndConfirmDialog
          sessionNo={session.session.sessionNo}
          onConfirm={handleEnd}
          onClose={() => {
            setEndConfirmOpen(false);
          }}
        />
      )}
    </PuScreen>
  );
};
