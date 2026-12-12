import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { OutboxStallBanner } from '../../patterns/outbox-stall-banner';
import { usePopIdentity } from '../../patterns/pop-identity';
import { popGateProcessId, usePopWorkOrderProcess } from '../../patterns/pop-process-gate';
import { readWorkOrderId } from '../material-input-scan/screen-params';
import { PuCols, PuNote, PuScreen, puToast } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';

import { ActionBar, QuickActionBar, describeSaveBlock, resolveSaveBlock } from './action-bar';
import { toRangeLabel } from './formatting';
import {
  EMPTY_INTERVAL,
  findOverlaps,
  hasIntervalError,
  readInterval,
  toTimeFieldDraft,
  validateInterval,
  type IntervalDraft,
  type IntervalErrors,
} from './interval';
import { IntervalFields } from './interval-fields';
import { LoadErrorBanner, describeError } from './load-error-banner';
import { OngoingPanel } from './ongoing-panel';
import { useOutbox } from './outbox';
import { isDraftEmpty, toDowntimeCreate, type DowntimeDraft } from './post-request';
import {
  downtimeRegisterKeys,
  toLocalDay,
  useOpenBreakdowns,
  useReasonOptions,
  useTodayDowntimes,
} from './queries';
import { ReasonGrid, RunningCard, RunningLoading } from './quick-start';
import { ReasonFields } from './reason-fields';
import { readEquipmentId } from './screen-params';
import { TodayPanel } from './today-panel';
import {
  byStartedAtDesc,
  fromAccepted,
  fromDowntimeView,
  fromPending,
  startedOn,
  type TodayRow,
} from './today-rows';
import { useTerminalGate } from './terminal-gating';
import { useNow } from '../../patterns/use-now';
import { useOngoingDowntime } from '../../patterns/pop-ongoing-downtime';
import { PopTopStatus } from '../../patterns/pop-top-status';
import { toApiError } from '../../patterns/request';
import './uniform.css';

const t = messages.downtimeRegister;

const EMPTY_DRAFT: DowntimeDraft = {
  interval: EMPTY_INTERVAL,
  reasonCode: null,
  breakdownId: null,
  remarks: '',
};

export const DowntimeRegisterScreen = () => {
  const [searchParams] = useSearchParams();
  const { terminalId, processes, equipment, workerNo } = usePopIdentity();
  const tabWorkOrderId = readWorkOrderId(searchParams);
  const workOrderProcess = usePopWorkOrderProcess(tabWorkOrderId);
  const processId = popGateProcessId(workOrderProcess.processId, processes);

  const paramEquipmentId = readEquipmentId(searchParams);
  const equipmentId = paramEquipmentId ?? equipment?.equipmentId ?? null;
  const [draft, setDraft] = useState<DowntimeDraft>(EMPTY_DRAFT);
  const isProductionTab = tabWorkOrderId !== null;
  const [isManual, setIsManual] = useState(false);
  const isQuick = isProductionTab && !isManual;
  const [savedCount, setSavedCount] = useState(0);

  const outbox = useOutbox();
  const gate = useTerminalGate(terminalId, processId);
  const queryClient = useQueryClient();

  const now = useNow();
  const ongoing = useOngoingDowntime(equipmentId);

  const day = toLocalDay(now);
  const today = useTodayDowntimes(equipmentId, day, outbox.isOnline);
  const breakdowns = useOpenBreakdowns(equipmentId, outbox.isOnline);
  const reasonOptions = useReasonOptions();

  const isLocalOnly = !outbox.isOnline;

  const reasonNames = useMemo(
    () => new Map(reasonOptions.options.map((option) => [option.code, option.name])),
    [reasonOptions.options],
  );

  const { rows, unsettledCount } = useMemo((): {
    rows: TodayRow[];
    unsettledCount: number;
  } => {
    const local = [
      ...outbox.accepted.map((entry) => fromAccepted(entry, reasonNames)),
      ...outbox.pendingCreates.map((entry) =>
        fromPending(entry.idempotencyKey, entry.body, reasonNames),
      ),
    ].filter((row) => startedOn(row, day));

    if (outbox.isOnline) {
      const server = today.downtimes.map((one) => fromDowntimeView(one, reasonNames));
      const known = new Set(server.map((row) => row.key));

      const extra = local.filter((row) => !known.has(row.key));

      return {
        rows: [...server, ...extra].sort(byStartedAtDesc),
        unsettledCount: extra.length,
      };
    }

    return { rows: local.sort(byStartedAtDesc), unsettledCount: 0 };
  }, [day, outbox.accepted, outbox.isOnline, outbox.pendingCreates, reasonNames, today.downtimes]);

  const moments = readInterval(draft.interval);
  const intervalErrors = validateInterval(draft.interval, now);
  const reasonMissing = draft.reasonCode === null || draft.reasonCode === '';

  const overlaps = findOverlaps(rows, moments);

  const block = resolveSaveBlock({
    workerNo,
    equipmentId,
    terminalId,
    gate: gate.verdict,
    hasOngoing: ongoing.downtime !== null,
  });
  const saveBlockReason = describeSaveBlock(block);

  const blockedReason = ((): string | null => {
    if (saveBlockReason !== null) return saveBlockReason;
    if (moments.started === null) return t.actions.needStarted;
    if (reasonMissing) return t.actions.needReason;

    return null;
  })();

  const shownIntervalErrors: IntervalErrors = {
    startedAt: intervalErrors.startedAt === 'required' ? null : intervalErrors.startedAt,
    endedAt: intervalErrors.endedAt,
  };

  const resetDraft = (): void => {
    setDraft(EMPTY_DRAFT);
  };

  const save = (): void => {
    outbox.clearRejections();
    if (block !== null || workerNo === null) return;
    if (hasIntervalError(intervalErrors) || reasonMissing || moments.started === null) return;

    const body = toDowntimeCreate(equipmentId, draft);
    if (body === null) return;

    outbox.enqueueCreate(workerNo, body);
    puToast(outbox.isOnline ? t.actions.saved : t.actions.queued, outbox.isOnline ? 'ok' : 'info');
    setDraft(EMPTY_DRAFT);
    setSavedCount((count) => count + 1);
  };

  const startNow = (): void => {
    outbox.clearRejections();
    if (block !== null || workerNo === null || reasonMissing) return;

    const body = toDowntimeCreate(equipmentId, {
      ...EMPTY_DRAFT,
      reasonCode: draft.reasonCode,
      interval: { ...EMPTY_INTERVAL, startedAt: toTimeFieldDraft(new Date()), stillOngoing: true },
    });
    if (body === null) return;

    outbox.enqueueCreate(workerNo, body);
    puToast(
      outbox.isOnline ? t.quick.started : t.quick.startedQueued,
      outbox.isOnline ? 'ok' : 'info',
    );
    setDraft(EMPTY_DRAFT);
    setSavedCount((count) => count + 1);
  };

  const closeOngoing = (): void => {
    if (workerNo === null || ongoing.downtime === null) return;

    outbox.enqueueClose(workerNo, ongoing.downtime.downtimeId);
    puToast(
      outbox.isOnline ? t.ongoing.closed : t.ongoing.closedQueued,
      outbox.isOnline ? 'ok' : 'info',
    );
  };

  const acceptedCount = outbox.accepted.length;

  useEffect(() => {
    if (acceptedCount === 0 || equipmentId === null) return;

    void queryClient.invalidateQueries({ queryKey: downtimeRegisterKeys.ongoing(equipmentId) });
    void queryClient.invalidateQueries({ queryKey: downtimeRegisterKeys.today(equipmentId, day) });
    void queryClient.invalidateQueries({
      queryKey: downtimeRegisterKeys.todaySummary(equipmentId, day),
    });
  }, [acceptedCount, day, equipmentId, queryClient]);

  const rejection = outbox.rejections.at(-1);

  useEffect(() => {
    if (rejection === undefined) return;

    puToast(describeError(toApiError(rejection.error)), 'bad');
  }, [rejection]);

  const alerts = [
    outbox.isStalled && <OutboxStallBanner key="stall" onRetry={outbox.retryNow} />,
    workerNo === null && <PopWorkerMissingBanner key="worker" workerNo={workerNo} />,
    ongoing.isError && (
      <LoadErrorBanner key="ongoing" error={ongoing.error} onRetry={ongoing.refetch} />
    ),
    rejection !== undefined && (
      <LoadErrorBanner
        key="rejection"
        error={rejection.error}
        title={rejection.entry.kind === 'close' ? t.errors.closeFailed : t.errors.saveFailed}
        onDismiss={outbox.clearRejections}
      />
    ),
  ].filter((node) => node !== false);

  const blockNote =
    saveBlockReason !== null && block !== 'worker-missing' && block !== 'ongoing-exists' ? (
      <PuNote tone="warn">{saveBlockReason}</PuNote>
    ) : null;

  const todayPanel = (lead: ReactNode) => (
    <TodayPanel
      rows={rows}
      totalMinutes={today.totalMinutes}
      isPending={today.isPending}
      isAsked={today.isAsked}
      notAskedLabel={
        equipmentId !== null
          ? t.today.notAskedOffline
          : terminalId === null
            ? t.today.notAskedUnidentified
            : t.today.notAsked
      }
      isLocalOnly={isLocalOnly}
      unsettledCount={unsettledCount}
      isError={today.isError}
      onRetry={today.refetch}
      now={now}
      firstPageKey={savedCount}
      lead={lead}
    />
  );

  return (
    <>
      <PopTopStatus>
        {outbox.pendingCount > 0 && (
          <Chip variant="status" size="md" status="warning">
            {t.header.unsent(outbox.pendingCount)}
          </Chip>
        )}
      </PopTopStatus>

      <PuScreen
        className="dt-u"
        band={alerts.length > 0}
        actionBar={
          isQuick ? (
            <QuickActionBar
              hasOngoing={ongoing.downtime !== null}
              block={block}
              canClose={workerNo !== null}
              reasonPicked={!reasonMissing}
              blockedReason={saveBlockReason ?? (reasonMissing ? t.quick.needReason : null)}
              onManual={() => {
                setIsManual(true);
              }}
              onStart={startNow}
              onClose={closeOngoing}
            />
          ) : (
            <ActionBar
              block={block}
              isEmpty={isDraftEmpty(draft)}
              isIncomplete={moments.started === null || reasonMissing}
              blockedReason={blockedReason}
              onReset={resetDraft}
              onSave={save}
              onBack={
                isProductionTab
                  ? () => {
                      setIsManual(false);
                    }
                  : undefined
              }
            />
          )
        }
      >
        {alerts.length > 0 && <div className="dt-alerts">{alerts}</div>}

        {isQuick ? (
          <PuCols variant="c2" className="dt-cols dt-quick">
            {ongoing.isPending ? (
              <RunningLoading />
            ) : ongoing.downtime !== null ? (
              <RunningCard
                downtime={ongoing.downtime}
                now={now}
                equipmentName={equipment?.equipmentName ?? null}
              />
            ) : (
              <ReasonGrid
                reasons={reasonOptions.options}
                reasonCode={draft.reasonCode}
                reasonsUnavailable={reasonOptions.isUnavailable}
                reasonsFailed={reasonOptions.isError}
                disabled={block !== null}
                onPick={(code) => {
                  setDraft((prev) => ({ ...prev, reasonCode: code }));
                }}
              />
            )}
            {todayPanel(blockNote)}
          </PuCols>
        ) : (
          <PuCols variant="c2" className="dt-cols">
            <div className="dt-left">
              <IntervalFields
                draft={draft.interval}
                errors={shownIntervalErrors}
                onChange={(interval: IntervalDraft) => {
                  setDraft((prev) => ({ ...prev, interval }));
                }}
              >
                {overlaps.length > 0 && (
                  <PuNote tone="warn">
                    {t.errors.overlapWarning(
                      overlaps.map((row) => toRangeLabel(row.startedAt, row.endedAt)).join(', '),
                    )}
                  </PuNote>
                )}
              </IntervalFields>

              {todayPanel(
                <>
                  {blockNote}
                  <OngoingPanel
                    downtime={ongoing.downtime}
                    isPending={ongoing.isPending}
                    canClose={workerNo !== null}
                    onClose={closeOngoing}
                  />
                </>,
              )}
            </div>

            <ReasonFields
              reasonCode={draft.reasonCode}
              reasons={reasonOptions.options}
              reasonsUnavailable={reasonOptions.isUnavailable}
              reasonsFailed={reasonOptions.isError}
              remarks={draft.remarks}
              breakdownId={draft.breakdownId}
              breakdowns={breakdowns.breakdowns}
              breakdownsUnavailable={breakdowns.isError}
              isOffline={!outbox.isOnline}
              onReasonChange={(code) => {
                setDraft((prev) => ({ ...prev, reasonCode: code }));
              }}
              onRemarksChange={(value) => {
                setDraft((prev) => ({ ...prev, remarks: value }));
              }}
              onBreakdownChange={(id) => {
                setDraft((prev) => ({ ...prev, breakdownId: id }));
              }}
              onApplyStoppedAt={(stoppedAt) => {
                const at = new Date(stoppedAt);
                if (Number.isNaN(at.getTime())) return;

                setDraft((prev) => ({
                  ...prev,
                  interval: { ...prev.interval, startedAt: toTimeFieldDraft(at) },
                }));
              }}
            />
          </PuCols>
        )}
      </PuScreen>
    </>
  );
};
