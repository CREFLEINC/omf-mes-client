import { AlertBanner, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { InspectionGuideNotice } from '../../patterns/inspection-guide';
import { SaveErrorBanner } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import { CODE_GROUPS, toCodeOptions } from '../pqc-inspection/code-options';
import { useLotAttachments } from '../parts-iqc-inspection/inbound-attachments';
import { toConfirmBlockedReason } from '../pqc-inspection/confirm-gate';
import { EMPTY_COVERAGE_DRAFT } from '../pqc-inspection/coverage';
import { settleDisposition, type DispositionState } from '../pqc-inspection/disposition';
import { FreeInputPanel } from '../pqc-inspection/free-input-panel';
import { ItemPanel } from '../pqc-inspection/item-panel';
import { KeypadPanel } from '../pqc-inspection/keypad-panel';
import { QueueLoadErrorBanner } from '../pqc-inspection/load-error-banner';
import {
  EMPTY_MEASUREMENT_DRAFT,
  hasValueError,
  isAllJudged,
  toMeasurementDrafts,
  toMeasurementInputs,
  withJudgment,
  withMeasuredValue,
  type MeasurementDrafts,
} from '../pqc-inspection/measurement-draft';
import { toMeasurementRows } from '../pqc-inspection/measurement-rows';
import type { Outbox } from '../pqc-inspection/outbox';
import {
  RESULT_STATUS,
  pqcInspectionKeys,
  toResultBody,
  useCodeValues,
  useInspectionItemSpecs,
  useInspectionPlanVersion,
  useInspectionRequestDetail,
  useUoms,
} from '../pqc-inspection/queries';
import {
  EMPTY_QUANTITY_DRAFT,
  hasQuantityError,
  toMicro,
  toSendableNumber,
  toTotals,
  validateQuantities,
  type QuantityDraft,
} from '../pqc-inspection/quantity-draft';
import { useWorkOrder } from '../production-result/queries';
import { PanelActions } from './panel-actions';
import {
  pqcPanelKeys,
  useLatestRound,
  useRoundMeasurements,
  useRounds,
  type InspectionResultResponse,
} from './queries';
import { ResultForm } from './result-form';
import { SplitResultForm } from './split-result-form';

import { PqcSkippedOverview } from './skipped-overview';
import { PanelTargetHeader } from './target-header';
import { WebActions } from './web-actions';
import { PqcWebResultDrawer, type SaveIntent } from './web-result-drawer';
import {
  xrfFormOf,
  xrfJudgmentOf,
  xrfMeasurementsOf,
  xrfPartsOfSpecs,
  xrfSummaryOf,
} from '../parts-iqc-inspection/xrf';
import { PqcWebResults } from './web-results';
import { splitJudgmentReason } from '../parts-iqc-inspection/judgment-reason';
import { needsAcceptReason } from './web-steps';
import { WebSummary } from './web-summary';

const t = messages.pqcInspection;
const NO_LOTS: [] = [];

const REQUEST_COMPLETED = 'COMPLETED';
const EMPTY_FIELD_ERRORS: Record<string, string> = {};

export type PqcSubmitter = Pick<
  Outbox,
  | 'enqueue'
  | 'rejection'
  | 'rejectedStatusCode'
  | 'clearRejection'
  | 'hasPendingConfirm'
  | 'sentCount'
>;

type PadField =
  | { key: keyof QuantityDraft | 'inspected'; label: string }
  | { key: 'measurement'; rowKey: string; label: string };

export interface PqcPanelProps {
  inspectionRequestId: number;
  submitter: PqcSubmitter;
  workerNo: string | null;
  requiresWorker: boolean;
  withKeypad: boolean;
  variant: 'split' | 'web';
  onDirtyChange?: (dirty: boolean) => void;
}

export const PqcPanel = ({
  inspectionRequestId,
  submitter,
  workerNo,
  requiresWorker,
  withKeypad,
  variant,
  onDirtyChange,
}: PqcPanelProps) => {
  const detail = useInspectionRequestDetail(inspectionRequestId);
  const itemSpecs = useInspectionItemSpecs(detail.data?.inspectionPlanVersionId ?? null);
  const latestRoundQuery = useLatestRound(inspectionRequestId);
  const latestRound = latestRoundQuery.data ?? null;
  const allRounds = useRounds(inspectionRequestId);
  const requestFiles = useLotAttachments(inspectionRequestId, NO_LOTS);
  const savedRound =
    latestRound !== null &&
    (latestRound.statusCode === RESULT_STATUS.draft ||
      detail.data?.statusCode === REQUEST_COMPLETED)
      ? latestRound
      : null;
  const savedMeasurements = useRoundMeasurements(savedRound?.inspectionResultId ?? null);
  const rows = toMeasurementRows(itemSpecs.data ?? [], savedMeasurements.data ?? []);
  const blankRows = toMeasurementRows(itemSpecs.data ?? [], []);
  const xrfParts = xrfPartsOfSpecs(itemSpecs.data ?? []);
  const savedXrf = xrfFormOf(savedMeasurements.data ?? []);
  const workOrder = useWorkOrder(detail.data?.workOrderId ?? null);
  const overallOptions = toCodeOptions(useCodeValues(CODE_GROUPS.overallJudgment).data ?? []);
  const itemJudgmentOptions = toCodeOptions(
    useCodeValues(CODE_GROUPS.measurementJudgment).data ?? [],
  );
  const uoms = useUoms();
  const planVersion = useInspectionPlanVersion(detail.data?.inspectionPlanVersionId ?? null);

  const [draft, setDraft] = useState<QuantityDraft>(EMPTY_QUANTITY_DRAFT);
  const [inspectedDraft, setInspectedDraft] = useState('');
  const [drafts, setDrafts] = useState<MeasurementDrafts>({});
  const [disposition, setDisposition] = useState<DispositionState>(null);
  const [judgment, setJudgment] = useState('');
  const [padField, setPadField] = useState<PadField | null>(null);
  const [remarks, setRemarks] = useState('');
  const lastTargetId = useRef<number | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isJustConfirmed, setIsJustConfirmed] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [webDrawer, setWebDrawer] = useState<{
    editing: InspectionResultResponse | null;
    round: number;
    previousResultId?: number;
  } | null>(null);
  const [drawerDirty, setDrawerDirty] = useState(false);
  const saveIntent = useRef<SaveIntent>('submit');
  const [draftSavedSeq, setDraftSavedSeq] = useState(0);
  const [confirmPending, setConfirmPending] = useState(false);
  const [askConfirm, setAskConfirm] = useState(0);
  const webDrawerRef = useRef(webDrawer);
  useEffect(() => {
    webDrawerRef.current = webDrawer;
  }, [webDrawer]);
  const reportedDirty = variant === 'web' ? drawerDirty : dirty;
  useEffect(() => {
    onDirtyChange?.(reportedDirty);
  }, [reportedDirty, onDirtyChange]);

  const { clearRejection, rejection, rejectedStatusCode, sentCount } = submitter;

  const waitsForServer = variant === 'web';
  const [awaiting, setAwaiting] = useState<string | null>(null);
  const awaitingRef = useRef<string | null>(null);
  const waitFor = (statusCode: string | null): void => {
    awaitingRef.current = statusCode;
    setAwaiting(statusCode);
  };

  const queryClient = useQueryClient();
  useEffect(() => {
    if (sentCount === 0) return;
    void queryClient.invalidateQueries({ queryKey: pqcInspectionKeys.detail(inspectionRequestId) });
    void queryClient.invalidateQueries({ queryKey: pqcPanelKeys.rounds(inspectionRequestId) });
    void queryClient.invalidateQueries({ queryKey: pqcPanelKeys.allMeasurements });
    setDirty(false);
    if (awaitingRef.current === RESULT_STATUS.draft) setIsSaved(true);
    if (awaitingRef.current === RESULT_STATUS.confirmed) setIsJustConfirmed(true);
    awaitingRef.current = null;
    setAwaiting(null);
  }, [sentCount, queryClient, inspectionRequestId]);

  const toast = useToast();
  useEffect(() => {
    if (variant !== 'web' || !isSaved) return;
    const opened = webDrawerRef.current;
    if (opened !== null && saveIntent.current === 'draft') {
      // 임시 저장은 창을 닫지 않는다 — IQC 와 같다(#493).
      setDraftSavedSeq((n) => n + 1);
      toast.show({ variant: 'success', description: messages.iqcInspection.result.draftSaved });
      return;
    }
    setWebDrawer(null);
    setDrawerDirty(false);
    if (opened === null) return;
    if (saveIntent.current === 'confirm') {
      // 저장한 결과를 다시 읽은 뒤 바로 판정 확정한다 — IQC 와 같다(#493).
      void Promise.all([
        queryClient.refetchQueries({ queryKey: pqcPanelKeys.rounds(inspectionRequestId) }),
        queryClient.refetchQueries({ queryKey: pqcPanelKeys.allMeasurements }),
        // 재검사는 확정된 의뢰를 다시 진행으로 연다 — 옛 «완료»를 보고 확정이 막히지 않게 함께 읽는다.
        queryClient.refetchQueries({ queryKey: pqcInspectionKeys.detail(inspectionRequestId) }),
      ]).then(() => setConfirmPending(true));
      return;
    }
    toast.show({
      variant: 'success',
      description:
        opened.editing === null
          ? messages.iqcInboundLot.drawer.added
          : messages.iqcInboundLot.drawer.updated(opened.round),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 저장이 막 끝났을 때 한 번만 알린다.
  }, [isSaved, variant]);

  const confirmReady =
    confirmPending &&
    savedRound !== null &&
    savedMeasurements.isSuccess &&
    !savedMeasurements.isFetching &&
    !requestFiles.isPending;
  useEffect(() => {
    if (!confirmReady) return;
    setConfirmPending(false);
    setAskConfirm((n) => n + 1);
  }, [confirmReady]);

  useEffect(() => {
    if (rejection === null) return;
    awaitingRef.current = null;
    setAwaiting(null);
    setIsSaved(false);
    if (rejectedStatusCode !== RESULT_STATUS.confirmed) return;
    setIsJustConfirmed(false);
  }, [rejection, rejectedStatusCode]);

  const storedInspectedQty = detail.data?.targetQty ?? 0;
  const restoredKey = useRef<string | null>(null);
  const measurementsRestoredKey = useRef<string | null>(null);

  useEffect(() => {
    setIsSaved(false);
    setIsJustConfirmed(false);
    setDirty(false);
    setShowErrors(false);
    setJudgment('');
    setDraft(EMPTY_QUANTITY_DRAFT);
    setDisposition(null);
    setPadField(null);
    clearRejection();
    if (lastTargetId.current !== inspectionRequestId) setDrafts({});
    lastTargetId.current = inspectionRequestId;
    setRemarks('');
    setInspectedDraft(String(storedInspectedQty));
    restoredKey.current = null;
    measurementsRestoredKey.current = null;
  }, [inspectionRequestId, storedInspectedQty, clearRejection]);

  const savedKey =
    savedRound === null
      ? null
      : `${String(savedRound.inspectionResultId)}:${String(storedInspectedQty)}`;
  useEffect(() => {
    if (savedRound === null || savedKey === null || restoredKey.current === savedKey) return;
    restoredKey.current = savedKey;
    const rejected = String(savedRound.rejectedQty);
    setInspectedDraft(String(savedRound.inspectedQty));
    setDraft({
      accepted: String(savedRound.acceptedQty),
      rejected,
      held: String(savedRound.heldQty),
    });
    setDisposition((current) => settleDisposition(current, toMicro(rejected)));
    setJudgment(savedRound.overallJudgmentCode ?? '');
    setRemarks(savedRound.remarks ?? '');
  }, [savedRound, savedKey]);

  const rowKeys = rows.map((row) => row.key).join('|');
  const measurementsReady = savedRound === null || savedMeasurements.isSuccess;
  const measurementsKey = measurementsReady
    ? `${rowKeys}#${String(savedRound?.inspectionResultId ?? 'none')}`
    : null;
  useEffect(() => {
    if (measurementsKey === null || measurementsRestoredKey.current === measurementsKey) return;
    measurementsRestoredKey.current = measurementsKey;
    setDrafts(toMeasurementDrafts(rows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measurementsKey]);

  const changeInspected = (raw: string): void => {
    setDirty(true);
    setIsSaved(false);
    setInspectedDraft(raw);
  };
  const changeDraft = (next: QuantityDraft): void => {
    setDirty(true);
    setIsSaved(false);
    setDraft(next);
    setDisposition((current) => settleDisposition(current, toMicro(next.rejected)));
  };
  const changeMeasurementValue = (key: string, value: string): void => {
    setDirty(true);
    setIsSaved(false);
    setDrafts((current) => ({
      ...current,
      [key]: withMeasuredValue(
        rows.find((candidate) => candidate.key === key),
        current[key] ?? EMPTY_MEASUREMENT_DRAFT,
        value,
      ),
    }));
  };
  const changeMeasurementJudgment = (key: string, next: string): void => {
    setDirty(true);
    setIsSaved(false);
    setDrafts((current) => ({
      ...current,
      [key]: withJudgment(
        rows.find((candidate) => candidate.key === key),
        current[key] ?? EMPTY_MEASUREMENT_DRAFT,
        next,
      ),
    }));
  };

  const inspectedQty = toMicro(inspectedDraft) === null ? 0 : Number(inspectedDraft);
  const totals = toTotals(draft, inspectedQty);
  const isConfirmed =
    detail.data?.statusCode === REQUEST_COMPLETED ||
    isJustConfirmed ||
    (!waitsForServer && submitter.hasPendingConfirm(inspectionRequestId));
  const workerMissing = requiresWorker && workerNo === null;
  const progress = workOrder.data?.progress;
  const producedQty =
    progress === undefined
      ? null
      : progress.goodQty +
        (progress.defectQty ?? 0) +
        (progress.holdQty ?? 0) +
        (progress.scrapQty ?? 0) +
        (progress.reworkQty ?? 0);
  const roundLoadFailed =
    latestRoundQuery.isError || (savedRound !== null && savedMeasurements.isError);
  const roundLoading =
    latestRoundQuery.isPending || (savedRound !== null && savedMeasurements.isPending);
  const lockedReason = isConfirmed
    ? null
    : roundLoadFailed
      ? messages.httpError.description
      : roundLoading
        ? t.panel.roundLoading
        : producedQty === 0
          ? variant === 'web'
            ? messages.pqcInspectionRegister.web.noProductionResult
            : t.result.noProductionResult
          : null;

  const confirmBlockedReason = toConfirmBlockedReason({
    isConfirmed,
    canInputInspection: true,
    totals,
    judgment,
    isAllJudged: isAllJudged(rows, drafts),
  });
  const saveBlockedReason =
    showErrors && (hasQuantityError(validateQuantities(draft)) || hasValueError(rows, drafts))
      ? t.result.saveBlockedByInvalid
      : null;

  const saveResult = (
    uomId: number,
    statusCode: (typeof RESULT_STATUS)[keyof typeof RESULT_STATUS],
  ): void => {
    if (isConfirmed || lockedReason !== null || awaiting !== null) return;
    setShowErrors(true);
    if (workerMissing || hasQuantityError(validateQuantities(draft)) || hasValueError(rows, drafts))
      return;

    setIsSaved(false);
    setIsJustConfirmed(false);
    const inspectedAt = new Date().toISOString();
    submitter.enqueue(
      workerNo ?? '',
      toResultBody({
        inspectionRequestId,
        inspectedQty: toSendableNumber(inspectedDraft),
        acceptedQty: toSendableNumber(draft.accepted),
        rejectedQty: toSendableNumber(draft.rejected),
        heldQty: toSendableNumber(draft.held),
        uomId,
        overallJudgmentCode: judgment,
        inspectedAt,
        remarks,
        statusCode,
        coverage: EMPTY_COVERAGE_DRAFT,
        measurements: toMeasurementInputs(rows, drafts, inspectedAt),
      }),
    );
    if (waitsForServer) {
      waitFor(statusCode);
      return;
    }
    setIsSaved(statusCode === RESULT_STATUS.draft);
    setIsJustConfirmed(statusCode === RESULT_STATUS.confirmed);
  };

  if (detail.isError) {
    return (
      <QueueLoadErrorBanner
        error={toApiError(detail.error)}
        onRetry={() => void detail.refetch()}
      />
    );
  }

  if (detail.data === undefined) return <p className="field-note">{t.detail.loading}</p>;

  const target = detail.data;
  const planVersionId = target.inspectionPlanVersionId;
  const uomCodeOf = (uomId: number | null): string | null =>
    uomId === null ? null : (uoms.data?.find((uom) => uom.uomId === uomId)?.uomCode ?? null);
  const pickPad = withKeypad ? setPadField : () => undefined;
  const FormOf = variant === 'split' ? SplitResultForm : ResultForm;

  if (variant === 'web') {
    if (target.statusCode === 'SKIPPED') {
      return (
        <div className="pqc-web">
          <PqcSkippedOverview detail={target} uomCode={uomCodeOf(target.uomId)} />
        </div>
      );
    }

    const draftRound = latestRound?.statusCode === RESULT_STATUS.draft ? latestRound : null;
    const savedDrafts = toMeasurementDrafts(rows);
    const savedQty: QuantityDraft =
      draftRound === null
        ? EMPTY_QUANTITY_DRAFT
        : {
            accepted: String(draftRound.acceptedQty),
            rejected: String(draftRound.rejectedQty),
            held: String(draftRound.heldQty),
          };
    const savedJudgment = draftRound?.overallJudgmentCode ?? '';
    const webConfirmBlocked =
      draftRound === null && !isConfirmed
        ? messages.pqcInspectionRegister.web.results.needResult
        : toConfirmBlockedReason({
            isConfirmed,
            canInputInspection: true,
            totals: toTotals(savedQty, draftRound?.inspectedQty ?? 0),
            judgment: savedJudgment,
            isAllJudged:
              isAllJudged(rows, savedDrafts) && xrfSummaryOf(xrfParts, savedXrf).missing === 0,
            hasFile: !requestFiles.isPending && requestFiles.rows.length > 0,
          });
    const needsChangeReason =
      savedJudgment === 'ACCEPTED' &&
      needsAcceptReason(
        savedQty,
        rows.some((row) => savedDrafts[row.key]?.judgment === 'REJECTED') ||
          xrfJudgmentOf(xrfSummaryOf(xrfParts, savedXrf)) === 'REJECTED',
        planVersion.data?.acceptanceNumber ?? null,
      );
    // 결과 창에서 넣은 사유는 작성중 결과의 비고 맨 앞 줄에 있다 — 있으면 다시 묻지 않는다.
    const storedNote = splitJudgmentReason(draftRound?.remarks);
    const confirmWeb = (changeReason: string): void => {
      if (draftRound === null || lockedReason !== null || webConfirmBlocked !== null) return;
      if (awaiting !== null) return;
      setIsJustConfirmed(false);
      submitter.enqueue(
        '',
        toResultBody({
          inspectionRequestId,
          inspectedQty: toSendableNumber(String(draftRound.inspectedQty)),
          acceptedQty: toSendableNumber(savedQty.accepted),
          rejectedQty: toSendableNumber(savedQty.rejected),
          heldQty: toSendableNumber(savedQty.held),
          uomId: target.uomId,
          overallJudgmentCode: savedJudgment,
          inspectedAt: draftRound.inspectedAt,
          remarks: storedNote.remarks,
          statusCode: RESULT_STATUS.confirmed,
          coverage: EMPTY_COVERAGE_DRAFT,
          measurements: [
            ...toMeasurementInputs(rows, savedDrafts, draftRound.inspectedAt),
            ...xrfMeasurementsOf(xrfParts, savedXrf, draftRound.inspectedAt),
          ],
          ...(needsChangeReason ? { judgmentChangeReason: storedNote.reason || changeReason } : {}),
          previousResultId: draftRound.previousResultId,
        }),
      );
      waitFor(RESULT_STATUS.confirmed);
    };

    const rounds = allRounds.data ?? [];
    const nextRound = rounds.reduce((max, round) => Math.max(max, round.inspectionRound), 0) + 1;
    const itemsPending = planVersionId !== null && itemSpecs.isPending;
    // 작성 중인 결과가 있으면 [검사 결과 추가]가 그 결과를 이어 쓴다 — IQC 와 같다(#493).
    const draftToResume =
      draftRound === null
        ? null
        : (rounds.find((round) => round.inspectionResultId === draftRound.inspectionResultId) ??
          null);
    // 이어 쓸 결과를 회차 목록에서 아직 못 찾았으면 빈 새 창을 열지 않고 기다린다(#493 리뷰).
    const resumePending = draftRound !== null && draftToResume === null;
    const addBlockedReason =
      lockedReason ??
      (itemsPending || awaiting !== null || resumePending ? t.panel.roundLoading : null);
    const openDrawer = (editing: InspectionResultResponse | null): void => {
      clearRejection();
      setDrawerDirty(false);
      setWebDrawer({
        editing,
        round: editing?.inspectionRound ?? nextRound,
        previousResultId: editing?.previousResultId,
      });
    };
    const openReinspection = (): void => {
      if (latestRound === null) return;
      clearRejection();
      setDrawerDirty(false);
      setWebDrawer({
        editing: null,
        round: nextRound,
        previousResultId: latestRound.inspectionResultId,
      });
    };
    const confirmRejected =
      rejection !== null && rejectedStatusCode === RESULT_STATUS.confirmed ? rejection : null;

    return (
      <div className="pqc-web">
        <WebSummary
          detail={target}
          planVersion={planVersion.data ?? null}
          uomCode={uomCodeOf(target.uomId)}
        />
        <InspectionGuideNotice inspectionRequestId={target.inspectionRequestId} />

        {roundLoadFailed && (
          <QueueLoadErrorBanner
            error={toApiError(latestRoundQuery.error ?? savedMeasurements.error)}
            onRetry={() => {
              void latestRoundQuery.refetch();
              if (savedRound !== null) void savedMeasurements.refetch();
            }}
          />
        )}

        <PqcWebResults
          rounds={rounds}
          uomCode={uomCodeOf(target.uomId)}
          confirmed={isConfirmed}
          addBlockedReason={addBlockedReason}
          onAdd={() => openDrawer(draftToResume)}
          onReinspect={openReinspection}
        />

        {confirmRejected !== null && (
          <>
            <SaveErrorBanner error={confirmRejected.error} />
            {Object.values(confirmRejected.fieldErrors).map((message) => (
              <p key={message} className="field-error" role="alert">
                {message}
              </p>
            ))}
          </>
        )}

        <WebActions
          isConfirmed={isConfirmed}
          confirmInfo={{
            inspectionRequestNo: target.inspectionRequestNo,
            judgmentCode: savedJudgment,
            judgmentLabel:
              overallOptions.find((option) => option.value === savedJudgment)?.label ??
              savedJudgment,
            quantities: {
              accepted: String(toSendableNumber(savedQty.accepted)),
              rejected: String(toSendableNumber(savedQty.rejected)),
              held: String(toSendableNumber(savedQty.held)),
            },
          }}
          lockedReason={lockedReason}
          showLockedNote={!roundLoadFailed}
          confirmBlockedReason={webConfirmBlocked}
          isSending={awaiting !== null}
          askSignal={askConfirm}
          needsChangeReason={needsChangeReason && storedNote.reason === ''}
          onConfirm={confirmWeb}
        />

        {webDrawer !== null && (
          <PqcWebResultDrawer
            target={target}
            planVersion={planVersion.data ?? null}
            editing={webDrawer.editing}
            previousResultId={webDrawer.previousResultId}
            round={webDrawer.round}
            rows={webDrawer.editing === null ? blankRows : rows}
            xrfParts={xrfParts}
            savedXrf={webDrawer.editing === null ? {} : savedXrf}
            itemsLoading={itemSpecs.isLoading}
            itemJudgmentOptions={itemJudgmentOptions}
            judgmentOptions={overallOptions}
            uomCodeOf={uomCodeOf}
            isSending={awaiting !== null}
            fieldErrors={
              rejectedStatusCode === RESULT_STATUS.draft
                ? (rejection?.fieldErrors ?? EMPTY_FIELD_ERRORS)
                : EMPTY_FIELD_ERRORS
            }
            saveError={
              rejectedStatusCode === RESULT_STATUS.draft ? (rejection?.error ?? null) : null
            }
            canConfirm={lockedReason === null}
            draftSavedSeq={draftSavedSeq}
            onSubmit={(body, intent) => {
              if (awaiting !== null) return;
              saveIntent.current = intent;
              setIsSaved(false);
              setIsJustConfirmed(false);
              submitter.enqueue('', body);
              waitFor(RESULT_STATUS.draft);
            }}
            onDirtyChange={setDrawerDirty}
            onClose={() => {
              setWebDrawer(null);
              setDrawerDirty(false);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="pqc-panel">
      <PanelTargetHeader detail={target} />
      <InspectionGuideNotice inspectionRequestId={target.inspectionRequestId} />

      {roundLoadFailed && (
        <QueueLoadErrorBanner
          error={toApiError(latestRoundQuery.error ?? savedMeasurements.error)}
          onRetry={() => {
            void latestRoundQuery.refetch();
            if (savedRound !== null) void savedMeasurements.refetch();
          }}
        />
      )}

      {variant === 'split' && lockedReason !== null && !roundLoadFailed && (
        <AlertBanner variant="warning" title={lockedReason} />
      )}

      {planVersionId === null ? (
        <FreeInputPanel remarks={remarks} onRemarksChange={setRemarks} isLocked={isConfirmed} />
      ) : variant === 'split' && itemSpecs.isSuccess && rows.length === 0 ? (
        <p className="field-note pqc-panel-noitems">
          {planVersion.data == null
            ? t.panel.noItems
            : `${t.detail.planLabel(planVersion.data.planCode, planVersion.data.planVersion)} · ${t.panel.noItems}`}
        </p>
      ) : (
        <ItemPanel
          uomCodeOf={uomCodeOf}
          inspectionPlanVersionId={planVersionId}
          planVersion={planVersion.data ?? null}
          rows={rows}
          drafts={drafts}
          onValueChange={changeMeasurementValue}
          onValuePick={(rowKey, label) => pickPad({ key: 'measurement', rowKey, label })}
          onJudgmentChange={changeMeasurementJudgment}
          judgmentOptions={itemJudgmentOptions}
          isLoading={itemSpecs.isLoading}
          isLocked={isConfirmed}
        />
      )}

      <FormOf
        inspectedDraft={inspectedDraft}
        onInspectedChange={changeInspected}
        inspectedQty={inspectedQty}
        targetQty={storedInspectedQty}
        uomCode={uomCodeOf(target.uomId)}
        draft={draft}
        onChange={changeDraft}
        fieldErrors={rejection?.fieldErrors ?? EMPTY_FIELD_ERRORS}
        errorBanner={<SaveErrorBanner error={rejection?.error ?? null} />}
        showErrors={showErrors}
        judgmentOptions={overallOptions}
        judgment={judgment}
        onJudgmentChange={setJudgment}
        disposition={disposition}
        onDispositionChange={setDisposition}
        onPadFieldChange={(next) => pickPad(next)}
        isLocked={isConfirmed}
      />

      {withKeypad && padField !== null && (
        <KeypadPanel
          label={padField.label}
          value={
            padField.key === 'measurement'
              ? (drafts[padField.rowKey]?.value ?? '')
              : padField.key === 'inspected'
                ? inspectedDraft
                : draft[padField.key]
          }
          onChange={(next) => {
            if (padField.key === 'measurement') changeMeasurementValue(padField.rowKey, next);
            else if (padField.key === 'inspected') changeInspected(next);
            else changeDraft({ ...draft, [padField.key]: next });
          }}
          isLocked={isConfirmed}
          allowSignAndDecimal={padField.key === 'measurement'}
        />
      )}

      <PanelActions
        isConfirmed={isConfirmed}
        lockedReason={lockedReason}
        showLockedNote={false}
        isSending={awaiting !== null}
        confirmBlockedReason={confirmBlockedReason}
        workerMissing={workerMissing}
        saveBlockedReason={saveBlockedReason}
        isSaved={isSaved}
        isJustConfirmed={isJustConfirmed}
        onSave={() => saveResult(target.uomId, RESULT_STATUS.draft)}
        onConfirm={() => saveResult(target.uomId, RESULT_STATUS.confirmed)}
      />
    </div>
  );
};
