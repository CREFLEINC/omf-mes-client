import { AlertBanner, Button, Checkbox, Dialog } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { LoadErrorBanner } from '../../patterns/load-error-banner';
import type { SplitError } from '../../patterns/master';
import { serverReasonOf } from '../../patterns/server-reason';
import { masterName } from '../../patterns/master-name';
import { OutboxStallBanner } from '../../patterns/outbox-stall-banner';
import { FitLine } from '../../patterns/fit-line';
import { formatPlantShortDateTime } from '../../patterns/plant-time';
import { PopHeader } from '../../patterns/pop-header';
import { soleProcessIdOf, usePopIdentity } from '../../patterns/pop-identity';
import { PopSelect as Select } from '../../patterns/pop-select';
import {
  applyKeypadKey,
  PuActionBar,
  PuButton,
  PuChip,
  PuConfirm,
  PuEmpty,
  PuField,
  PuFlow,
  PuIcon,
  PuInput,
  PuKeypad,
  PuNote,
  PuPager,
  PuRemoveButton,
  PuScanField,
  PuScreen,
  PuCols,
  PuSection,
  PuUnit,
  puToast,
  useClientPage,
  useFitGridCount,
  useFitTableRows,
  type PuKey,
  type PuTone,
} from '../../patterns/pop-uniform';
import { usePopWorkerEntry } from '../../patterns/pop-worker-entry';
import { isPurgeTab, popWorkStepKeys } from '../../patterns/pop-production-tabs';
import { isLeftoverStep, leftoverStepUrl, workOrderIdOf } from '../../patterns/pop-work-steps';
import {
  PopWorkStateValue,
  popWorkStateLabel,
  popWorkStateOf,
} from '../../patterns/pop-work-state';
import { LeftoverMaterialStep } from '../pop-field-return/leftover-step';
import { PurgeScreen } from './purge/purge-screen';
import { CancelStartButton } from '../work-start/cancel-start-button';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import {
  choosePrinter,
  rememberPrinterName,
  storedPrinterName,
} from '../pop-material-lot-label/printer-choice';
import { useShellSelectsPrinter } from '../pop-material-lot-label/queries';
import { toPrinterView } from '../pop-material-lot-label/types';
import {
  areDefectRowsReady,
  checkDefectRows,
  defectLabelOf,
  defectNameParts,
  groupDefectCodes,
  sumDefectQty,
  sumDefectsByCode,
  presetDefectCodes,
  toDefectInputs,
  withPresetLines,
  type DefectLine,
  type DefectRowDraft,
} from './defect-draft';
import { useResultEntry } from './entry-context';
import { UnderReasonDialog } from './under-reason-dialog';
import {
  isOverOrder,
  OverOrderConfirm,
  useResultOverCheck,
  WipShortageNotice,
  wipShortageOf,
  type ResultCheck,
  type WipShortage,
} from './over-check';
import { ResultCorrectionAction } from './result-correction';
import { RESULT_CORRECTION_REISSUE_REASON, type ProductionResult } from './result-correction-model';
import { useHasResultRows, useWorkOrderResults } from './result-correction-queries';
import { blockedReason as closeBlockedReason, WorkOrderCloseAction } from './wo-close-action';
import { CLOSABLE_STATUSES } from './wo-close';
import { useFlowGates, type FlowGateVerdict } from './flow-gating';
import { useDocumentIssue, useLotComplete, useSerialIssue } from './flow-mutations';
import { useLabelPrintRunner, type PrintTarget } from './flow-print';
import {
  buildSessionEnd,
  isRetryableEndFailure,
  judgeSessionEnd,
  useOpenWorkSession,
  useWorkSessionEnd,
} from './session';
import {
  CurrentLotUnreliableError,
  defaultPrinter,
  latestIssue,
  useCompletedLots,
  useWorkOrderLots,
  useCurrentLot,
  useLotDetail,
  useItem,
  useLotIssues,
  usePrinters,
  LOT_PRINTER_STORAGE_KEY,
  useReissueReasons,
  useVarianceReasons,
  useSerials,
  useTagIssueSummary,
} from './flow-queries';
import { lotTargetsOf, type LotLabelSource } from './lot-label-targets';
import { keepInputDraft, nextDefectKeyAfter, readInputDraft, type InputDraft } from './input-draft';
import { forgetSentDefects, rememberSentDefects, storedSentDefects } from './sent-defects';
import {
  buildLotComplete,
  buildLotIssue,
  buildTagIssue,
  appliedGoodQty,
  canMatchIdentificationCount,
  hasResultOnLot,
  chunkTargets,
  hasSucceededIdentificationPrint,
  judgeLotScan,
  missingIdentificationCount,
  requiresIdentificationTag,
  nextBatchCount,
  type DocumentIssueCreate,
} from './flow-state';
import {
  appendFlowDiag,
  formatFlowDiag,
  isPlanReached,
  lotExcessQty,
  resultsGoodQty,
} from './close-guard';
import { useOutbox, type OutboxEntry } from './outbox';
import { buildRoundSummary } from './round-summary';
import {
  GOOD_QTY_MAX_LENGTH,
  exceedsRemaining,
  formatQty,
  parseGoodQty,
  remainingQty,
} from './quantity-draft';
import { applyResultProgress, useProcessDefectCodes, useWorkOrder } from './queries';
import './uniform.css';
import { buildSaveBody } from './save-request';
import { useUomLookup } from './uom-lookup';
import { isEmergency } from './work-order-type';
import { localName } from '../../patterns/master-name';

const t = messages.productionResult;
const IDENTIFICATION_TAG_ISSUE_LOCKED = true;

type OutputPhase =
  | 'idle'
  | 'queued'
  | 'issuing'
  | 'printing'
  | 'scanReady'
  | 'issueFailed'
  | 'renditionFailed'
  | 'printFailed'
  | 'reportFailed'
  | 'legacyMismatch'
  | 'completing'
  | 'completed';

type SessionPhase = 'idle' | 'ending' | 'ended' | 'alreadyEnded' | 'failed' | 'denied';

const RETRY_ARMED = -1;

const NOT_STARTED_STATUS_CODE = 'RELEASED';

const quantityInput = (value: string): string => {
  const cleaned = value.replace(/[^\d.]/gu, '');
  const [whole = '', ...fractions] = cleaned.split('.');
  const trimmed = whole.replace(/^0+(?=\d)/u, '');
  const normalized = fractions.length === 0 ? trimmed : `${trimmed}.${fractions.join('')}`;

  return normalized.slice(0, GOOD_QTY_MAX_LENGTH);
};

const targetsOf = (
  issues: readonly { documentIssueLogId: number; target: { displayName: string } }[],
): PrintTarget[] =>
  issues.map((issue) => ({
    documentIssueLogId: issue.documentIssueLogId,
    label: issue.target.displayName,
  }));

const rejectionText = (rejection: SplitError): string | null => {
  const reason = rejection.error === null ? null : serverReasonOf(rejection.error);
  const text = [...Object.values(rejection.fieldErrors), ...(reason === null ? [] : [reason])]
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .join(' ');

  return text === '' ? null : text;
};

const RoundCols = () => (
  <colgroup>
    <col style={{ width: '9%' }} />
    <col style={{ width: '14%' }} />
    <col style={{ width: '14%' }} />
    <col style={{ width: '12%' }} />
    <col style={{ width: '20%' }} />
    <col style={{ width: '31%' }} />
  </colgroup>
);

export const ProductionFlowScreen = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const workOrderId = workOrderIdOf(location.search);
  const leave = useCallback(() => {
    void navigate('/pop/work-start');
  }, [navigate]);

  if (workOrderId !== null && isLeftoverStep(location.pathname, location.search)) {
    const title = messages.fieldReturn.leftover.title;
    return (
      <main className="pop-ui pfr-screen" aria-label={title}>
        <h1 className="pfr-title">{title}</h1>
        <LeftoverMaterialStep workOrderId={workOrderId} onLeave={leave} />
      </main>
    );
  }
  if (workOrderId !== null && isPurgeTab(location.pathname, location.search)) {
    return <PurgeScreen workOrderId={workOrderId} />;
  }
  return <ProductionWorkScreen />;
};

const ProductionWorkScreen = () => {
  const titleId = useId();
  const actualQtyId = useId();
  const scanId = useId();

  const remainingId = useId();
  const lotTitleId = useId();
  const stepTitleId = useId();
  const keypadTitleId = useId();
  const roundsTitleId = useId();
  const scanInputRef = useRef<HTMLInputElement>(null);

  const entry = useResultEntry();
  const workerEntry = usePopWorkerEntry(entry.workerNo);
  const queryClient = useQueryClient();
  const identity = usePopIdentity();
  const workOrder = useWorkOrder(entry.workOrderId);
  const refetchWorkOrder = workOrder.refetch;
  const workOrderUpdatedAt = workOrder.dataUpdatedAt;
  useEffect(() => {
    if (entry.workOrderId === null || workOrderUpdatedAt === 0) return;
    void queryClient.invalidateQueries({ queryKey: popWorkStepKeys.workOrder(entry.workOrderId) });
  }, [entry.workOrderId, queryClient, workOrderUpdatedAt]);
  const currentLot = useCurrentLot(entry.workOrderId);
  const item = useItem(currentLot.data?.itemId ?? workOrder.data?.itemId ?? null);
  const lotPrinters = usePrinters('PRODUCTION_LOT_LABEL');
  const tagPrinters = usePrinters('IDENTIFICATION_TAG');
  const gates = useFlowGates(
    identity.terminalId,
    workOrder.data?.processId ?? soleProcessIdOf(identity.processes),
  );
  const uom = useUomLookup();
  const progressQty =
    (workOrder.data?.progress?.goodQty ?? 0) + (workOrder.data?.progress?.defectQty ?? 0);
  const resultRows = useHasResultRows(
    entry.workOrderId,
    workOrder.data !== undefined &&
      CLOSABLE_STATUSES.includes(workOrder.data.statusCode) &&
      progressQty === 0,
  );
  const workOrderResults = useWorkOrderResults(entry.workOrderId ?? 0, entry.workOrderId !== null);
  const defectTotalsByCode = useMemo(
    () =>
      workOrderResults.data === undefined || workOrderResults.data.truncated
        ? null
        : sumDefectsByCode(workOrderResults.data.items),
    [workOrderResults.data],
  );
  const workOrderDefectQty = workOrder.data?.progress?.defectQty ?? null;

  const [restoredDraft] = useState<InputDraft | null>(() =>
    entry.workerNo === null || entry.workOrderId === null
      ? null
      : readInputDraft(entry.workerNo, entry.workOrderId),
  );
  const pendingRestoreRef = useRef<InputDraft | null>(restoredDraft);
  const [actualQty, setActualQty] = useState(restoredDraft?.goodQty ?? '');
  const [actualQtyIsPrefill, setActualQtyIsPrefill] = useState(false);
  const [defectRows, setDefectRows] = useState<DefectRowDraft[]>(restoredDraft?.defectRows ?? []);
  const [activeQty, setActiveQty] = useState<string>('good');
  const [closedHere, setClosedHere] = useState(false);
  const [defectNotice, setDefectNotice] = useState<'saved' | 'queued' | null>(null);
  const [justCompletedLotId, setJustCompletedLotId] = useState<number | null>(null);
  const [defectOpenWorkOrderId, setDefectOpenWorkOrderId] = useState<number | null>(null);
  const [completedHereWorkOrderId, setCompletedHereWorkOrderId] = useState<number | null>(null);
  const nextDefectKey = useRef(nextDefectKeyAfter(restoredDraft?.defectRows ?? []));
  const noProcessId = useId();
  const sentDefectRowKeys = useRef(new Map<string, string[]>());
  const defectCodes = useProcessDefectCodes(
    workOrder.data === undefined ? undefined : (workOrder.data.processId ?? null),
  );
  const defectMajors = useMemo(
    () => groupDefectCodes(defectCodes.data?.items ?? []),
    [defectCodes.data],
  );
  const defectFallback = defectCodes.data?.fallback ?? null;
  const presetCodes = useMemo(() => presetDefectCodes(defectMajors), [defectMajors]);
  const defectLines = useMemo(
    () => withPresetLines(presetCodes, defectRows),
    [presetCodes, defectRows],
  );
  const [outputPhase, setOutputPhase] = useState<OutputPhase>('idle');
  const isLotLabelPrinted = useRef(false);
  const [isLabelInHand, setIsLabelInHand] = useState(false);
  const [isScanBack, setIsScanBack] = useState(false);
  const [sentDefects, setSentDefects] = useState<{ label: string; qty: string }[] | null>(null);
  const [scanValue, setScanValue] = useState('');
  const [scanMismatch, setScanMismatch] = useState(false);
  const [isUnderReasonOpen, setUnderReasonOpen] = useState(false);
  const [isDefectConfirmOpen, setIsDefectConfirmOpen] = useState(false);
  const [overOrder, setOverOrder] = useState<ResultCheck | null>(null);
  const [wipShortage, setWipShortage] = useState<WipShortage | null>(null);
  const [isCheckingOver, setIsCheckingOver] = useState(false);
  const checkOverOrder = useResultOverCheck();
  const navigate = useNavigate();
  const [appliedLotId, setAppliedLotId] = useState<number | null>(null);
  const [confirmedResultLotId, setConfirmedResultLotId] = useState<number | null>(null);
  const [reissueLotId, setReissueLotId] = useState<number | null>(null);
  const [appliedLabelQty, setAppliedLabelQty] = useState<{ lotId: number; qty: number } | null>(
    null,
  );
  const [correctionReread, setCorrectionReread] = useState<{
    lotId: number;
    phase: 'checking' | 'failed';
  } | null>(null);
  const [lotPrintTargets, setLotPrintTargets] = useState<PrintTarget[]>([]);
  const [tagPrintTargets, setTagPrintTargets] = useState<PrintTarget[]>([]);
  const [pendingTagIssue, setPendingTagIssue] = useState<DocumentIssueCreate | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [isTagReissueOpen, setIsTagReissueOpen] = useState(false);
  const [tagReissueReason, setTagReissueReason] = useState<string | null>(null);
  const [pendingSerialQuantity, setPendingSerialQuantity] = useState(0);
  const [pendingTagDocuments, setPendingTagDocuments] = useState<DocumentIssueCreate[]>([]);
  const currentLotIdRef = useRef<number | null>(null);
  const endAfterRefetchRef = useRef<number | null>(null);
  const sessionEndBodyRef = useRef<ReturnType<typeof buildSessionEnd> | null>(null);

  const [isLotFolded, setIsLotFolded] = useState(false);
  const completedLots = useCompletedLots(entry.workOrderId, true, 1);
  const workOrderLots = useWorkOrderLots(entry.workOrderId);
  const isTagTarget = item.data === undefined ? null : requiresIdentificationTag(item.data);
  const serials = useSerials(currentLot.data?.lotId ?? null, isTagTarget === true);
  const tagIssueSummary = useTagIssueSummary(serials.data?.items ?? [], isTagTarget === true);
  const reissueReasons = useReissueReasons(isTagReissueOpen);
  const varianceReasons = useVarianceReasons(isUnderReasonOpen);
  const lotIssues = useLotIssues(currentLot.data?.lotId ?? null);
  const lotDetail = useLotDetail(currentLot.data?.lotId ?? null);
  const currentIssue = latestIssue(lotIssues.data);
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(() => storedPrinterName(LOT_PRINTER_STORAGE_KEY));
  const lotPrinterViews = useMemo(
    () => (lotPrinters.data === undefined ? undefined : lotPrinters.data.map(toPrinterView)),
    [lotPrinters.data],
  );
  const printerChoice = choosePrinter(
    lotPrinterViews ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  );
  const lotPrinter =
    printerChoice.printer === null
      ? null
      : (lotPrinters.data?.find(
          (printer) => printer.printerName === printerChoice.printer?.printerName,
        ) ?? null);
  const shellPrinterName = isPrinterSelectable ? (lotPrinter?.printerName ?? null) : null;
  const tagPrinter = defaultPrinter(tagPrinters.data);
  const serialCount = serials.data?.page.total ?? null;
  const parsedQty = parseGoodQty(actualQty);
  const defectChecks = checkDefectRows(defectRows);
  const defectInputs = toDefectInputs(defectRows);
  const filledDefectRows = defectRows.filter((row) => row.qty !== '');
  const areDefectsReady = areDefectRowsReady(filledDefectRows);
  const isDefectOnly = (parsedQty === null || parsedQty === 0) && defectInputs.length > 0;
  const reportedRemaining = remainingQty(workOrder.data);
  const remaining = reportedRemaining === null ? null : Math.max(0, reportedRemaining);
  const isOverrun = exceedsRemaining(actualQty, remaining);
  const completionJudgment = workOrder.data?.progress?.completionJudgmentCode;
  const resultsGood = resultsGoodQty(workOrderResults.data);
  const isPlanAchieved = isPlanReached({
    judgment: completionJudgment,
    orderQty: workOrder.data?.orderQty,
    resultsGood,
  });
  const overVariance = workOrder.data?.progress?.varianceQty;
  const overAchievedQty =
    completionJudgment === 'OVER' && overVariance !== undefined && overVariance < 0
      ? -overVariance
      : null;
  const tagMissing =
    parsedQty === null || serialCount === null
      ? null
      : missingIdentificationCount(parsedQty, serialCount);
  const lot = currentLot.isError ? null : (currentLot.data ?? null);
  const serverAppliedQty = appliedGoodQty(lotDetail.data?.lot);
  const lotJudgment = lotDetail.data?.lot.progress?.completionJudgmentCode ?? null;
  const hasAppliedResult =
    lot !== null && (serverAppliedQty !== null || confirmedResultLotId === lot.lotId);
  const isReopenedLot =
    lot !== null &&
    serverAppliedQty === null &&
    currentIssue !== null &&
    hasResultOnLot(workOrderResults.data?.items, lot.lotId);
  const inputIssue = isReopenedLot ? null : currentIssue;
  const lotIssueBody = (lotId: number): DocumentIssueCreate => ({
    ...buildLotIssue(lotId, lotPrinter?.printerName ?? null),
    ...(reissueLotId === lotId ? { reissueReasonCode: RESULT_CORRECTION_REISSUE_REASON } : {}),
  });

  const lotLabelSource: LotLabelSource | null =
    lot === null
      ? null
      : {
          lotNo: lot.lotNo,
          itemCode: item.data?.itemCode ?? workOrder.data?.itemCode,
          itemName: item.data?.itemName ?? workOrder.data?.itemName ?? null,
          producedAt: lot.manufacturedAt,
          qty:
            correctionReread?.lotId === lot.lotId
              ? null
              : (serverAppliedQty ??
                (appliedLabelQty?.lotId === lot.lotId ? appliedLabelQty.qty : null)),
          uomCode: uom.labelOf(lot.uomId ?? workOrder.data?.uomId),
          wip:
            lot.lotTypeCode === 'WIP'
              ? { operationSeq: lot.producedOperation?.operationSeq ?? null }
              : null,
        };

  const lotPrint = useLabelPrintRunner(entry.workerNo, shellPrinterName);
  const tagPrint = useLabelPrintRunner(entry.workerNo);

  const lotIssue = useDocumentIssue({
    workerNo: entry.workerNo ?? '',
    onSuccess: (result) => {
      if (lotLabelSource === null) return;

      const targets = lotTargetsOf(result.items, lotLabelSource);
      setLotPrintTargets(targets);
      setOutputPhase('printing');
      void lotPrint.run(targets);
    },
  });

  const tagDocumentIssue = useDocumentIssue({
    workerNo: entry.workerNo ?? '',
    onSuccess: (result) => {
      const targets = targetsOf(result.items);
      setPendingTagIssue(null);
      setSelectedTagIds([]);
      setIsTagReissueOpen(false);
      setTagReissueReason(null);
      setTagPrintTargets(targets);
      void tagPrint.run(targets);
    },
  });

  const serialIssue = useSerialIssue({
    workerNo: entry.workerNo ?? '',
    onSuccess: (result) => {
      const [first, ...rest] = chunkTargets(result.items).map((serialBatch) =>
        buildTagIssue(serialBatch, { printerName: tagPrinter?.printerName ?? null }),
      );
      if (first === undefined) return;

      setPendingTagDocuments(rest);
      setPendingTagIssue(first);
      tagDocumentIssue.write(first);
    },
  });

  const complete = useLotComplete({
    lotId: currentLot.data?.lotId ?? null,
    workerNo: entry.workerNo ?? '',
    onSuccess: (completedLot) => {
      setOutputPhase('completed');
      puToast(t.flow.scan.completed);
      forgetSentDefects(completedLot.lotId);
      setJustCompletedLotId(completedLot.lotId);
      setCompletedHereWorkOrderId(entry.workOrderId);
      void completedLots.refetch();
      void workOrderLots.refetch();
      void workOrder.refetch();
      setScanValue('');
      setScanMismatch(false);
      setActualQty('');
      void lotDetail.refetch();
      endAfterRefetchRef.current = currentLot.data?.lotId ?? null;
      void currentLot.refetch();
    },
  });

  const [completeFailure, setCompleteFailure] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);

  const handleCompleteFailure = async (error: ApiError): Promise<void> => {
    setScanValue('');
    setOutputPhase('scanReady');
    const items = error.kind === 'validation' || error.kind === 'stateLocked' ? error.errors : [];
    const reread = await lotDetail.refetch();
    const refreshed = reread.isError ? undefined : reread.data?.lot;
    const judgment = refreshed?.progress?.completionJudgmentCode ?? null;
    const reasonItem = items.find((item) => item.field === 'completionVarianceReasonCode');

    if (reasonItem !== undefined) {
      if (reasonItem.code !== 'REQUIRED' && judgment !== null && judgment !== 'UNDER') {
        setOutputPhase('completing');
        complete.write(buildLotComplete(new Date()));
        return;
      }
      setReasonError(reasonItem.message);
      setUnderReasonOpen(true);
      return;
    }
    if (refreshed?.completedAt != null) {
      setCompleteFailure(t.flow.scan.alreadyCompleted);
      void currentLot.refetch();
      return;
    }
    if (refreshed !== undefined && items.some((item) => item.code === 'STATE_LOCKED')) {
      setCompleteFailure(
        (refreshed.progress?.goodQty ?? 0) === 0
          ? t.flow.scan.noAllocation
          : judgment === 'UNDER'
            ? t.flow.scan.workOrderClosed
            : (items[0]?.message ?? t.flow.scan.failed),
      );
      return;
    }
    setCompleteFailure(items[0]?.message ?? t.flow.scan.failed);
  };
  const handleCompleteFailureRef = useRef(handleCompleteFailure);
  handleCompleteFailureRef.current = handleCompleteFailure;

  const openSession = useOpenWorkSession(entry.workOrderId, identity.terminalId);
  const isNotStarted =
    workOrder.data?.statusCode === NOT_STARTED_STATUS_CODE && openSession.hasNoOpenSession;
  const refetchWorkOrderRef = useRef(workOrder.refetch);
  refetchWorkOrderRef.current = workOrder.refetch;
  useEffect(() => {
    if (openSession.hasNoOpenSession) void refetchWorkOrderRef.current();
  }, [openSession.hasNoOpenSession]);
  const [sessionPhase, setSessionPhase] = useState<SessionPhase>('idle');

  const sessionEnd = useWorkSessionEnd({
    workSessionId: openSession.endTarget?.workSessionId ?? null,
    workerNo: entry.workerNo ?? '',
    onSuccess: () => {
      setSessionPhase('ended');
      openSession.refetch();
    },
  });

  useEffect(() => {
    if (justCompletedLotId === null) return undefined;
    const clear = (event: PointerEvent): void => {
      if (event.target instanceof Element && event.target.closest('button') !== null) {
        setJustCompletedLotId(null);
      }
    };
    document.addEventListener('pointerdown', clear, true);

    return () => document.removeEventListener('pointerdown', clear, true);
  }, [justCompletedLotId]);

  useEffect(() => {
    if (sessionEnd.error === null) return;

    setSessionPhase(sessionEnd.error.kind === 'stateLocked' ? 'alreadyEnded' : 'failed');
  }, [sessionEnd.error]);

  useEffect(() => {
    const armedLotId = endAfterRefetchRef.current;
    if (
      armedLotId !== null &&
      !currentLot.isFetching &&
      currentLot.data !== null &&
      currentLot.data !== undefined &&
      currentLot.data.lotId !== armedLotId
    ) {
      endAfterRefetchRef.current = null;
    }

    const verdict = judgeSessionEnd({
      triggered: endAfterRefetchRef.current !== null,
      isFetching: currentLot.isFetching,
      hasLot: currentLot.data !== null,
      gate: gates.complete,
      hasSession: openSession.endTarget !== null,
      isSessionAbsent: openSession.isAbsent,
      isSessionPending: openSession.isPending,
      hasWorkerNo: entry.workerNo !== null,
    });

    if (verdict === 'wait') return;

    endAfterRefetchRef.current = null;

    if (verdict === 'denied') {
      setSessionPhase('denied');
      return;
    }
    if (verdict === 'none') {
      setSessionPhase('alreadyEnded');
      return;
    }
    if (verdict === 'unknown') {
      setSessionPhase('failed');
      return;
    }

    const body = buildSessionEnd(new Date());
    sessionEndBodyRef.current = body;
    setSessionPhase('ending');
    sessionEnd.write(body);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentLot.isFetching,
    currentLot.data,
    openSession.endTarget,
    openSession.isPending,
    gates.complete,
  ]);

  useEffect(() => {
    endAfterRefetchRef.current = null;
    sessionEndBodyRef.current = null;
    setSessionPhase('idle');
  }, [entry.workOrderId, entry.workerNo]);

  const canRetrySessionEnd = sessionEnd.error === null || isRetryableEndFailure(sessionEnd.error);

  const retrySessionEnd = (): void => {
    sessionEnd.reset();
    setSessionPhase('ending');

    const body = sessionEndBodyRef.current;
    if (body !== null && openSession.endTarget !== null && entry.workerNo !== null) {
      sessionEnd.write(body);
      return;
    }

    endAfterRefetchRef.current = RETRY_ARMED;
    openSession.refetch();
  };

  const syncWorkOrderProgress = (result: ProductionResult): void => {
    if (!applyResultProgress(queryClient, result)) void workOrder.refetch();
  };

  const onResultApplied = (outboxEntry: OutboxEntry, result: ProductionResult): void => {
    void workOrderResults.refetch();
    const sentKeys = sentDefectRowKeys.current.get(outboxEntry.idempotencyKey);
    if (sentKeys !== undefined) {
      sentDefectRowKeys.current.delete(outboxEntry.idempotencyKey);
      setDefectRows((rows) =>
        rows.map((row) => (sentKeys.includes(row.key) ? { ...row, qty: '' } : row)),
      );
      setActiveQty((current) => (sentKeys.includes(current) ? 'good' : current));
    }
    const allocation = outboxEntry.body.lotAllocations?.[0];
    const lotId = allocation?.lotId;
    if (lotId === undefined) {
      syncWorkOrderProgress(result);
      return;
    }

    setAppliedLotId(lotId);
    const allocatedQty = allocation?.allocatedQty;
    setAppliedLabelQty(allocatedQty === undefined ? null : { lotId, qty: allocatedQty });
    setConfirmedResultLotId(lotId);
    setOutputPhase('issuing');
    void lotDetail.refetch();
    syncWorkOrderProgress(result);
  };

  const outbox = useOutbox({ onApplied: onResultApplied });

  useEffect(() => {
    const lot = currentLot.data;
    if (
      lot === null ||
      lot === undefined ||
      appliedLotId !== lot.lotId ||
      lotIssues.data === undefined
    ) {
      return;
    }

    setAppliedLotId(null);
    if (currentIssue !== null && reissueLotId !== lot.lotId && lotLabelSource !== null) {
      const targets = lotTargetsOf([currentIssue], lotLabelSource);
      setLotPrintTargets(targets);
      setOutputPhase('printing');
      void lotPrint.run(targets);
      return;
    }

    lotIssue.write(lotIssueBody(lot.lotId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    appliedLotId,
    currentIssue?.documentIssueLogId,
    currentLot.data?.lotId,
    lotIssues.data,
    lotPrinter?.printerName,
  ]);

  useEffect(() => {
    if (lotPrint.state.phase === 'succeeded') {
      setOutputPhase(hasAppliedResult ? 'scanReady' : 'legacyMismatch');
    }
    if (lotPrint.state.phase === 'renditionFailed') {
      setOutputPhase('renditionFailed');
    }
    if (lotPrint.state.phase === 'printFailed' || lotPrint.state.phase === 'shellUnavailable') {
      setOutputPhase('printFailed');
    }
    if (lotPrint.state.phase === 'reportFailed') {
      setOutputPhase('reportFailed');
    }
  }, [hasAppliedResult, lotPrint.state.phase]);

  useEffect(() => {
    if (lotIssue.error !== null && outputPhase === 'issuing') setOutputPhase('issueFailed');
  }, [lotIssue.error, outputPhase]);

  useEffect(() => {
    if (complete.error !== null) void handleCompleteFailureRef.current(complete.error);
  }, [complete.error]);

  useEffect(() => {
    if (outbox.rejection === null || outputPhase !== 'queued') return;
    setOutputPhase('idle');
    if (currentLot.data !== null && currentLot.data !== undefined) {
      forgetSentDefects(currentLot.data.lotId);
    }
    setSentDefects(null);
  }, [outbox.rejection, outputPhase, currentLot.data]);

  useEffect(() => {
    if (outbox.rejection !== null) setDefectNotice(null);
  }, [outbox.rejection]);

  useEffect(() => {
    const lot = currentLot.data;
    const nextLotId = lot?.lotId ?? null;
    if (currentLotIdRef.current === nextLotId) return;
    if (currentLotIdRef.current !== null) void refetchWorkOrder();
    currentLotIdRef.current = nextLotId;
    const restore = pendingRestoreRef.current;
    pendingRestoreRef.current = null;
    const isRestored = restore !== null && restore.lotId === nextLotId;
    if (!isRestored) setActualQty(lot === null || lot === undefined ? '' : String(lot.initialQty));
    setActualQtyIsPrefill(!isRestored && lot != null);
    setOutputPhase('idle');
    setSentDefects(nextLotId === null ? null : storedSentDefects(nextLotId));
    setIsScanBack(false);
    setDefectOpenWorkOrderId(null);
    isLotLabelPrinted.current = false;
    setIsLabelInHand(false);
    if (!isRestored) {
      setDefectRows((rows) => rows.filter((row) => row.defectCodeId !== null || row.qty !== ''));
    }
    setScanValue('');
    setScanMismatch(false);
    setLotPrintTargets([]);
    setTagPrintTargets([]);
    setPendingTagIssue(null);
    setSelectedTagIds([]);
    setIsTagReissueOpen(false);
    setTagReissueReason(null);
    setPendingSerialQuantity(0);
    setPendingTagDocuments([]);
    setConfirmedResultLotId((confirmedLotId) =>
      confirmedLotId === nextLotId ? confirmedLotId : null,
    );
  }, [currentLot.data, refetchWorkOrder]);

  const draftLot = currentLot.data;
  useEffect(() => {
    if (entry.workerNo === null || entry.workOrderId === null) return;
    if (draftLot === undefined || outputPhase !== 'idle') return;
    const planned = draftLot === null ? '' : String(draftLot.initialQty);
    const isTouched = actualQty !== planned || defectRows.some((row) => row.qty !== '');
    keepInputDraft(
      entry.workerNo,
      entry.workOrderId,
      isTouched ? { lotId: draftLot?.lotId ?? null, goodQty: actualQty, defectRows } : null,
    );
  }, [entry.workerNo, entry.workOrderId, draftLot, outputPhase, actualQty, defectRows]);

  useEffect(() => {
    if (lot === null || lotIssues.data === undefined || outputPhase !== 'idle') return;

    if (serverAppliedQty === null) {
      if (
        currentIssue !== null &&
        !isReopenedLot &&
        lotDetail.isSuccess &&
        !lotDetail.isFetching &&
        workOrderResults.isFetched &&
        !workOrderResults.isFetching
      ) {
        setOutputPhase('legacyMismatch');
      }
      return;
    }

    setActualQty(String(serverAppliedQty));
    if (currentIssue?.printOutcome === 'SUCCEEDED') {
      setOutputPhase('scanReady');
    } else if (currentIssue === null) {
      setOutputPhase('issueFailed');
    } else {
      setOutputPhase('printFailed');
    }
  }, [
    currentIssue,
    isReopenedLot,
    lot,
    lotDetail.isFetching,
    lotDetail.isSuccess,
    lotIssues.data,
    outputPhase,
    serverAppliedQty,
    workOrderResults.isFetched,
    workOrderResults.isFetching,
  ]);

  useEffect(() => {
    if (
      tagPrint.state.phase !== 'succeeded' &&
      tagPrint.state.phase !== 'renditionFailed' &&
      tagPrint.state.phase !== 'printFailed' &&
      tagPrint.state.phase !== 'reportFailed'
    ) {
      return;
    }

    void queryClient.invalidateQueries({
      queryKey: ['production-flow', 'tag-issue-summary'],
    });

    if (tagPrint.state.phase !== 'succeeded') return;

    const [nextDocument, ...remainingDocuments] = pendingTagDocuments;
    if (nextDocument !== undefined) {
      setPendingTagDocuments(remainingDocuments);
      setPendingTagIssue(nextDocument);
      tagPrint.reset();
      tagDocumentIssue.write(nextDocument);
      return;
    }

    const nextSerialBatch = nextBatchCount(pendingSerialQuantity);
    if (nextSerialBatch !== null && lot !== null) {
      setPendingSerialQuantity(nextSerialBatch.remaining);
      tagPrint.reset();
      serialIssue.write({ lotId: lot.lotId, quantity: nextSerialBatch.quantity });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagPrint.state.phase, pendingTagDocuments, pendingSerialQuantity, lot?.lotId]);

  const hasTagCountMatch =
    isTagTarget !== true ||
    (parsedQty !== null &&
      serialCount !== null &&
      canMatchIdentificationCount(parsedQty, serialCount));
  const summaryBySerialId = new Map(
    (tagIssueSummary.data ?? []).map((summary) => [summary.targetId, summary]),
  );
  const serialItems = serials.data?.items ?? [];
  const issuedSerials = serialItems.filter(
    (serial) => (summaryBySerialId.get(serial.serialNumberId)?.issueCount ?? 0) > 0,
  );
  const printedSerials = serialItems.filter((serial) =>
    hasSucceededIdentificationPrint(summaryBySerialId.get(serial.serialNumberId)),
  );
  const unissuedSerials = serialItems.filter(
    (serial) => summaryBySerialId.get(serial.serialNumberId)?.issueCount === 0,
  );
  const retryableSerials = issuedSerials.filter(
    (serial) => !hasSucceededIdentificationPrint(summaryBySerialId.get(serial.serialNumberId)),
  );
  const hasCompleteTagSummary =
    isTagTarget !== true ||
    (tagIssueSummary.data !== undefined &&
      serialCount === serialItems.length &&
      serialItems.every((serial) => summaryBySerialId.has(serial.serialNumberId)));
  const hasTagDocuments =
    isTagTarget !== true || (hasCompleteTagSummary && printedSerials.length === serialItems.length);
  const isQuantityLocked =
    lot === null ||
    outputPhase !== 'idle' ||
    hasAppliedResult ||
    (lot !== null && outbox.isPendingForLot(lot.lotId));
  const canOutput =
    lot !== null &&
    parsedQty !== null &&
    parsedQty > 0 &&
    entry.workerNo !== null &&
    gates.input === 'allowed' &&
    gates.print === 'allowed' &&
    isTagTarget !== null &&
    hasTagCountMatch &&
    hasTagDocuments &&
    lotPrinter !== null &&
    lotPrint.isShellAvailable &&
    areDefectsReady &&
    outputPhase === 'idle' &&
    !outbox.isPendingForLot(lot.lotId) &&
    inputIssue === null &&
    !hasAppliedResult &&
    !isNotStarted;

  const canSaveDefectsOnly =
    isDefectOnly &&
    areDefectsReady &&
    entry.workerNo !== null &&
    entry.workOrderId !== null &&
    gates.input === 'allowed' &&
    outputPhase === 'idle' &&
    !isNotStarted &&
    (lot?.uomId ?? workOrder.data?.uomId) !== undefined;
  const areDefectsLocked = outputPhase !== 'idle' || entry.workOrderId === null;

  const queueDefectsOnly = (): void => {
    const uomId = lot?.uomId ?? workOrder.data?.uomId;
    if (!canSaveDefectsOnly || entry.workerNo === null || entry.workOrderId === null) return;
    if (uomId === undefined) return;

    outbox.enqueue(
      entry.workerNo,
      buildSaveBody({
        workOrderId: entry.workOrderId,
        lotId: null,
        uomId,
        goodQty: 0,
        draft: { goodQty: '0', remarks: '' },
        occurredAt: new Date().toISOString(),
        defects: defectInputs,
        session: openSession.session,
      }),
    );
    setDefectRows((rows) => rows.map((row) => ({ ...row, qty: '' })));
    setActiveQty('good');
    keepInputDraft(entry.workerNo, entry.workOrderId, null);
    setDefectNotice(outbox.isOnline ? 'saved' : 'queued');
    puToast(outbox.isOnline ? t.flow.defects.saved : t.flow.defects.queued);
  };

  const queueDefectsOnlyRef = useRef(queueDefectsOnly);
  queueDefectsOnlyRef.current = queueDefectsOnly;

  const requestDefectsOnly = (): void => {
    if (!canSaveDefectsOnly || isCheckingOver || entry.workOrderId === null) return;
    if (!outbox.isOnline) {
      queueDefectsOnly();
      return;
    }

    setIsCheckingOver(true);
    void checkOverOrder({
      workOrderId: entry.workOrderId,
      goodQty: 0,
      defectQty: sumDefectQty(defectInputs),
    }).then((check) => {
      setIsCheckingOver(false);
      const shortage = wipShortageOf(check);
      if (shortage !== null) setWipShortage(shortage);
      else queueDefectsOnlyRef.current();
    });
  };

  const addDefectType = (defectCodeId: number): void => {
    if (defectLines.some((line) => line.defectCodeId === defectCodeId)) return;
    const key = `defect-${String(nextDefectKey.current)}`;
    nextDefectKey.current += 1;
    setDefectNotice(null);
    setDefectRows((rows) => [...rows, { key, defectCodeId, qty: '' }]);
    setActiveQty(key);
    defectPage.showIndex(defectLines.length);
  };

  const setDefectQty = (line: DefectRowDraft, qty: string): void => {
    setDefectRows((rows) =>
      rows.some((row) => row.key === line.key)
        ? rows.map((row) => (row.key === line.key ? { ...row, qty } : row))
        : [...rows, { key: line.key, defectCodeId: line.defectCodeId, qty }],
    );
  };

  const removeDefectRow = (key: string): void => {
    setDefectRows((rows) => rows.filter((row) => row.key !== key));
    if (activeQty === key) setActiveQty('good');
  };

  const activeDefectRow = defectLines.find((row) => row.key === activeQty) ?? null;

  const queueOutput = (): void => {
    if (!canOutput || lot === null || parsedQty === null || entry.workOrderId === null) return;
    if (entry.workerNo === null) return;

    setOutputPhase('queued');
    setReissueLotId(isReopenedLot ? lot.lotId : null);
    setIsScanBack(false);
    const sentRows = filledDefectRows.map((row) => ({
      label: defectLabelOf(defectMajors, row.defectCodeId) ?? '',
      qty: row.qty,
    }));
    setSentDefects(sentRows);
    rememberSentDefects(lot.lotId, sentRows);
    const sentKey = outbox.enqueue(
      entry.workerNo,
      buildSaveBody({
        workOrderId: entry.workOrderId,
        lotId: lot.lotId,
        uomId: lot.uomId,
        goodQty: parsedQty,
        draft: { goodQty: actualQty, remarks: '' },
        occurredAt: new Date().toISOString(),
        defects: defectInputs,
        session: openSession.session,
      }),
    );
    keepInputDraft(entry.workerNo, entry.workOrderId, null);
    if (filledDefectRows.length > 0) {
      sentDefectRowKeys.current.set(
        sentKey,
        filledDefectRows.map((row) => row.key),
      );
    }
  };
  const queueOutputRef = useRef(queueOutput);
  queueOutputRef.current = queueOutput;

  const requestOutput = (): void => {
    if (!canOutput || isCheckingOver || parsedQty === null || entry.workOrderId === null) return;
    if (!outbox.isOnline) {
      queueOutput();
      return;
    }

    setIsCheckingOver(true);
    void checkOverOrder({
      workOrderId: entry.workOrderId,
      goodQty: parsedQty,
      defectQty: sumDefectQty(defectInputs),
    }).then((check) => {
      setIsCheckingOver(false);
      const shortage = wipShortageOf(check);
      if (shortage !== null) setWipShortage(shortage);
      else if (isOverOrder(check)) setOverOrder(check);
      else queueOutputRef.current();
    });
  };

  const issueTags = (): void => {
    if (IDENTIFICATION_TAG_ISSUE_LOCKED) return;
    if (
      lot === null ||
      entry.workerNo === null ||
      tagMissing === null ||
      !Number.isInteger(tagMissing) ||
      tagMissing <= 0 ||
      gates.print !== 'allowed' ||
      tagPrinter === null
    ) {
      return;
    }

    const first = nextBatchCount(tagMissing);
    if (first === null) return;

    setPendingSerialQuantity(first.remaining);
    setPendingTagDocuments([]);
    tagPrint.reset();
    tagDocumentIssue.reset();
    serialIssue.write({ lotId: lot.lotId, quantity: first.quantity });
  };

  const retryLotIssue = (): void => {
    if (lot === null || entry.workerNo === null) return;

    lotIssue.write(lotIssueBody(lot.lotId));
    setOutputPhase('issuing');
  };

  const retryTagDocumentIssue = (): void => {
    if (IDENTIFICATION_TAG_ISSUE_LOCKED) return;
    if (pendingTagIssue === null || entry.workerNo === null) return;

    tagDocumentIssue.write(pendingTagIssue);
  };

  const restoreTagDocuments = (): void => {
    if (IDENTIFICATION_TAG_ISSUE_LOCKED) return;
    if (unissuedSerials.length === 0 || entry.workerNo === null || tagPrinter === null) return;

    const [first, ...rest] = chunkTargets(unissuedSerials).map((serialBatch) =>
      buildTagIssue(serialBatch, { printerName: tagPrinter.printerName }),
    );
    if (first === undefined) return;

    setPendingTagDocuments(rest);
    setPendingTagIssue(first);
    tagDocumentIssue.write(first);
  };

  const reissueTags = (): void => {
    if (IDENTIFICATION_TAG_ISSUE_LOCKED) return;
    if (tagReissueReason === null || entry.workerNo === null || selectedTagIds.length === 0) return;

    const selected = issuedSerials.filter((serial) =>
      selectedTagIds.includes(serial.serialNumberId),
    );
    if (selected.length === 0) return;

    if (tagPrinter === null) return;

    const [first, ...rest] = chunkTargets(selected).map((serialBatch) =>
      buildTagIssue(serialBatch, {
        reissueReasonCode: tagReissueReason,
        printerName: tagPrinter.printerName,
      }),
    );
    if (first === undefined) return;

    setPendingTagDocuments(rest);
    setPendingTagIssue(first);
    tagDocumentIssue.write(first);
  };

  const retryLotPrint = (): void => {
    const targets =
      lotPrintTargets.length > 0
        ? lotPrintTargets
        : currentIssue === null || lotLabelSource === null
          ? []
          : lotTargetsOf([currentIssue], lotLabelSource);

    if (targets.length === 0) return;
    setOutputPhase('printing');
    if (isLotLabelPrinted.current) {
      void lotPrint.reprint(targets);
      return;
    }
    void lotPrint.run(targets);
  };

  const canScan =
    outputPhase === 'scanReady' ||
    (isLabelInHand && (outputPhase === 'printFailed' || outputPhase === 'renditionFailed'));

  const changeScan = (value: string): void => {
    setScanValue(value);
    setScanMismatch(false);
    if (lot === null || !canScan || complete.isSaving) return;

    const verdict = judgeLotScan(value, lot.lotNo);
    if (verdict === 'mismatch') {
      setScanMismatch(true);
      return;
    }
    if (verdict !== 'match' || gates.complete !== 'allowed' || entry.workerNo === null) return;

    setCompleteFailure(null);
    setReasonError(null);
    if (lotJudgment === 'UNDER') {
      complete.reset();
      setUnderReasonOpen(true);
      return;
    }

    setOutputPhase('completing');
    complete.write(buildLotComplete(new Date()));
  };

  const clearMismatchedScan = (value: string): void => {
    if (lot !== null && judgeLotScan(value, lot.lotNo) === 'mismatch') setScanValue('');
  };

  const completeUnder = (reasonCode: string): void => {
    setUnderReasonOpen(false);
    setReasonError(null);
    if (lot === null || gates.complete !== 'allowed' || entry.workerNo === null) return;

    setOutputPhase('completing');
    complete.write(buildLotComplete(new Date(), reasonCode));
  };

  const cancelUnder = (): void => {
    setUnderReasonOpen(false);
    setReasonError(null);
    setScanValue('');
    complete.reset();
  };

  const sessionStatusTitle = (() => {
    switch (sessionPhase) {
      case 'denied':
        return t.flow.session.denied;
      case 'failed':
        if (sessionEnd.error?.kind === 'network') return t.flow.session.offline;

        return canRetrySessionEnd ? t.flow.session.failed : t.flow.session.unrecoverable;
      case 'ending':
      case 'ended':
      case 'alreadyEnded':
      case 'idle':
        return '';
    }
  })();

  const step: 'input' | 'scan' | null =
    lot === null
      ? null
      : outputPhase === 'idle' &&
          inputIssue === null &&
          !hasAppliedResult &&
          !outbox.isPendingForLot(lot.lotId)
        ? 'input'
        : 'scan';

  useEffect(() => {
    if (outputPhase === 'scanReady') {
      isLotLabelPrinted.current = true;
      setIsLabelInHand(true);
      scanInputRef.current?.focus();
    }
  }, [outputPhase]);

  const isLotDetailMissing =
    outputPhase === 'idle' && currentIssue !== null && lotDetail.isError && !lotDetail.isFetching;

  const retryAction = ((): { label: string; run: () => void; disabled?: boolean } | null => {
    if (isLotDetailMissing) {
      return { label: t.flow.retry, run: () => void lotDetail.refetch() };
    }
    switch (outputPhase) {
      case 'issueFailed':
        return {
          label: t.flow.output.retryIssue,
          run: retryLotIssue,
          disabled: lot === null || entry.workerNo === null,
        };
      case 'reportFailed':
        return { label: t.flow.output.retryReport, run: () => void lotPrint.retryReport() };
      case 'renditionFailed':
      case 'printFailed':
        return { label: t.flow.output.retryPrint, run: retryLotPrint };
      case 'idle':
        return inputIssue === null ? null : { label: t.flow.output.retryPrint, run: retryLotPrint };
      default:
        return null;
    }
  })();

  const outputResult = ((): { tone: 'info' | 'success' | 'error'; text: string } | null => {
    if (isLotDetailMissing) return { tone: 'error', text: t.flow.currentLot.loadFailed };
    switch (outputPhase) {
      case 'scanReady':
        return { tone: 'info', text: t.flow.output.printed };
      case 'issueFailed':
        return { tone: 'error', text: t.flow.output.issueFailed };
      case 'renditionFailed':
        return { tone: 'error', text: t.flow.output.renditionFailed };
      case 'printFailed':
        return {
          tone: 'error',
          text:
            lotPrint.state.phase === 'shellUnavailable'
              ? t.flow.output.shellUnavailable
              : t.flow.output.printFailed,
        };
      case 'reportFailed':
        return { tone: 'error', text: t.flow.output.reportFailed };
      case 'legacyMismatch':
        return { tone: 'error', text: t.flow.output.legacyMismatch };
      case 'completed':
        return { tone: 'success', text: t.flow.scan.completed };
      default:
        return null;
    }
  })();

  const gateText = (verdict: FlowGateVerdict, denied: string): string | null => {
    switch (verdict) {
      case 'allowed':
        return null;
      case 'denied':
        return denied;
      case 'checking':
        return t.gate.checking;
      case 'unavailable':
        return t.gate.unavailable;
      case 'unidentified':
        return t.gate.unidentified;
    }
  };

  const defectTodo = ((): string | null | undefined => {
    for (const row of filledDefectRows) {
      const check = defectChecks.get(row.key);
      if (check === undefined || check.complete) continue;
      if (check.typeMissing) return null;
      if (check.duplicate) return t.flow.next.defectDuplicate;

      return null;
    }

    return undefined;
  })();

  const isWorkOrderClosed = workOrder.data?.statusCode === 'CLOSED' || closedHere;
  const isCloseMode =
    !isWorkOrderClosed &&
    workOrder.data !== undefined &&
    !currentLot.isError &&
    currentLot.data !== undefined &&
    (lot === null || (isPlanAchieved && step === 'input'));
  const closeBlock =
    workOrder.data === undefined
      ? null
      : closeBlockedReason({
          gate: gates.close,
          statusCode: workOrder.data.statusCode,
          isOnline: outbox.isOnline,
          pendingCount: outbox.pendingCount,
          workerNo: entry.workerNo,
        });

  const inputStepText = (withPrinter: boolean): string | null => {
    const next = t.flow.next;
    const gate =
      gateText(gates.input, t.gate.denied) ??
      (isDefectOnly ? null : gateText(gates.print, t.flow.gate.print));
    if (gate !== null) return gate;
    if (isNotStarted) return next.notStarted;
    if (isDefectOnly) return defectTodo ?? null;
    if (parsedQty === null || parsedQty <= 0) return null;
    if (defectTodo !== undefined) return defectTodo;
    if (lotPrinters.isPending) return null;
    if (lotPrinter === null) {
      if (!withPrinter) return null;
      return lotPrinters.isError ? next.printerUnknown : next.printer;
    }
    if (!lotPrint.isShellAvailable) return next.shell;
    if (isTagTarget === null) return item.isError ? next.tagUnknown : null;
    if (!hasTagCountMatch || !hasTagDocuments) return next.tag;

    return null;
  };

  const nextText = ((): string | null => {
    const next = t.flow.next;
    if (entry.workOrderId === null) return next.noWorkOrder;
    if (entry.workerNo === null) return next.noWorker;
    if (isWorkOrderClosed) return null;
    if (currentLot.error instanceof CurrentLotUnreliableError) {
      return t.flow.currentLot.unreliable(currentLot.error.lotNos.join(', '));
    }
    if (currentLot.isError) return t.flow.currentLot.loadFailed;
    if (currentLot.data === undefined) return null;
    if (isCloseMode) {
      const outputReason = lot !== null && !canOutput ? inputStepText(false) : null;
      const reasons = [closeBlock, outputReason].filter((text): text is string => text !== null);

      return reasons.length === 0 ? null : reasons.join('. ');
    }

    if (step === 'scan') {
      switch (outputPhase) {
        case 'queued':
          return outbox.isOnline ? next.saving : next.queued;
        case 'issuing':
          return next.issuing;
        case 'printing':
          return null;
        case 'scanReady':
          return gateText(gates.complete, t.flow.gate.complete);
        case 'legacyMismatch':
          return null;
        case 'completing':
          return next.completing;
        case 'completed':
          return next.completed;
        default:
          return retryAction === null ? next.saving : null;
      }
    }

    return inputStepText(true);
  })();

  const nextTone: PuTone = currentLot.isError
    ? 'bad'
    : entry.workOrderId === null ||
        entry.workerNo === null ||
        (step === 'scan' && !isCloseMode && outputPhase !== 'scanReady')
      ? 'info'
      : 'warn';
  const statusNote =
    nextText === null ? null : (
      <PuNote tone={nextTone} id={remainingId} live>
        {nextText}
      </PuNote>
    );

  const showsQtyInvalid =
    !isDefectOnly &&
    parsedQty !== null &&
    parsedQty <= 0 &&
    filledDefectRows.length === 0 &&
    defectNotice === null;
  const showsOverrunNote =
    isOverrun && !isQuantityLocked && parsedQty !== null && remaining !== null;
  const lotExcess =
    showsOverrunNote || isQuantityLocked ? null : lotExcessQty(parsedQty, lot?.initialQty);
  const defectFitKey = [
    nextText ?? '',
    showsQtyInvalid,
    showsOverrunNote,
    isPlanAchieved,
    outbox.rejection !== null,
    defectNotice ?? '',
  ].join('|');
  const defectListRef = useRef<HTMLUListElement>(null);
  const defectPageSize = useFitGridCount(defectListRef, { fallback: 8, resetKey: defectFitKey });
  const defectPage = useClientPage(defectLines, defectPageSize);

  const uomLabel = uom.labelOf(lot?.uomId ?? workOrder.data?.uomId) ?? '';
  const roundSummary =
    workOrderLots.data === undefined
      ? null
      : buildRoundSummary(
          workOrderLots.data.items,
          workOrderResults.data === undefined || workOrderResults.data.truncated
            ? null
            : workOrderResults.data.items,
          lot?.lotId ?? null,
        );
  const roundRows = roundSummary?.rows ?? [];
  const roundTableRef = useRef<HTMLDivElement>(null);
  const roundPageSize = useFitTableRows(roundTableRef, { fallback: 8 });
  const roundPage = useClientPage(roundRows, roundPageSize);
  const currentRoundIndex = roundRows.findIndex((row) => row.state === 'current');
  const showRoundIndex = roundPage.showIndex;
  useEffect(() => {
    if (currentRoundIndex >= 0) showRoundIndex(currentRoundIndex);
  }, [currentRoundIndex, roundPageSize, showRoundIndex]);
  const roundTotals = roundRows.reduce(
    (sum, row) => ({
      planned: sum.planned + row.plannedQty,
      good: sum.good === null || row.goodQty === null ? null : sum.good + row.goodQty,
      defect: sum.defect === null || row.defectQty === null ? null : sum.defect + row.defectQty,
    }),
    { planned: 0, good: 0 as number | null, defect: roundSummary?.unassignedDefectQty ?? null },
  );
  const qtyOrDash = (qty: number | null): string => (qty === null ? '-' : formatQty(qty));
  const roundStateTone = {
    done: 'ok',
    current: 'info',
    waiting: 'idle',
    voided: 'warn',
  } as const;
  const withUnit = (qty: number): string => `${formatQty(qty)} ${uomLabel}`.trim();
  const itemCode = item.data?.itemCode ?? workOrder.data?.itemCode ?? null;
  const itemName = item.data?.itemName?.trim() ?? '';
  const itemTitle =
    itemCode === null ? t.flow.currentLot.current : itemName === '' ? itemCode : itemName;
  const workOrderGoodQty = workOrder.data?.progress?.goodQty ?? null;
  const isScanStep = step === 'scan';
  const isScanView = isScanStep && !isScanBack;
  const canCloseEarly =
    !isCloseMode &&
    workOrder.data !== undefined &&
    CLOSABLE_STATUSES.includes(workOrder.data.statusCode) &&
    ((workOrderGoodQty ?? 0) > 0 || (resultsGood ?? 0) > 0);
  const diagLine = formatFlowDiag({
    workOrderId: entry.workOrderId,
    lotId: lot?.lotId ?? null,
    statusCode: workOrder.data?.statusCode ?? null,
    orderQty: workOrder.data?.orderQty ?? null,
    serverGoodQty: workOrderGoodQty,
    judgment: completionJudgment ?? null,
    resultsGood,
    step,
    closeMode: isCloseMode,
    closeEarly: canCloseEarly,
  });
  const lastDiagLine = useRef<string | null>(null);
  useEffect(() => {
    if (entry.workOrderId === null || lastDiagLine.current === diagLine) return;
    lastDiagLine.current = diagLine;
    appendFlowDiag(diagLine);
  }, [diagLine, entry.workOrderId]);
  const closeAction = (variant: 'filled' | 'outlined') =>
    entry.workOrderId === null || workOrder.data === undefined ? null : (
      <WorkOrderCloseAction
        workOrderId={entry.workOrderId}
        workOrderNo={workOrder.data.workOrderNo}
        statusCode={workOrder.data.statusCode}
        workerNo={entry.workerNo}
        gate={gates.close}
        isOnline={outbox.isOnline}
        pendingCount={outbox.pendingCount}
        terminalId={identity.terminalId}
        uomLabel={uom.labelOf(workOrder.data.uomId) ?? ''}
        variant={variant}
        reasonId={remainingId}
        onClosed={() => {
          setClosedHere(true);
          if (entry.workOrderId !== null)
            void navigate(leftoverStepUrl(entry.workOrderId), { replace: true });
        }}
      />
    );
  const hasResults =
    progressQty > 0 || resultRows.data === true || (workOrderResults.data?.items.length ?? 0) > 0;
  const reopenLot = (lotId: number): void => {
    lotPrint.reset();
    setCorrectionReread(null);
    setAppliedLabelQty(null);
    setConfirmedResultLotId(null);
    setReissueLotId(null);
    setSentDefects(null);
    forgetSentDefects(lotId);
    isLotLabelPrinted.current = false;
    setIsLabelInHand(false);
    setIsScanBack(false);
    setScanValue('');
    setActualQty(lot === null ? '' : String(lot.initialQty));
    setActualQtyIsPrefill(lot !== null);
    setOutputPhase('idle');
  };
  const rereadAfterCorrection = (lotId: number): void => {
    const since = Date.now();
    setCorrectionReread({ lotId, phase: 'checking' });
    void lotDetail.refetch().then((reread) => {
      const total =
        !reread.isError && reread.dataUpdatedAt >= since && reread.data?.lot.lotId === lotId
          ? reread.data.lot.progress?.goodQty
          : undefined;
      if (total === undefined) {
        setCorrectionReread({ lotId, phase: 'failed' });
        return;
      }
      if (total === 0) {
        reopenLot(lotId);
        return;
      }
      setActualQty(String(total));
      setAppliedLabelQty({ lotId, qty: total });
      setCorrectionReread(null);
    });
  };
  const applyCorrection = (corrected: ProductionResult): void => {
    if (lot === null || outputPhase === 'idle') return;
    const lotId = lot.lotId;
    if (!(corrected.lotAllocations ?? []).some((item) => item.lotId === lotId)) return;
    rereadAfterCorrection(lotId);
    const typedSum = (corrected.defects ?? []).reduce((sum, defect) => sum + defect.qty, 0);
    const untyped = Math.round((corrected.defectQty - typedSum) * 1e6) / 1e6;
    const rows = [
      ...(corrected.defects ?? []).map((defect) => ({
        label:
          defectLabelOf(defectMajors, defect.defectCodeId) ?? masterName(defect, defect.defectName),
        qty: String(defect.qty),
      })),
      ...(untyped > 0 ? [{ label: t.flow.work.untypedDefect, qty: String(untyped) }] : []),
    ];
    setSentDefects(rows);
    rememberSentDefects(lotId, rows);
  };
  const cancelStartAction =
    entry.workOrderId === null || workOrder.data === undefined || hasResults ? null : (
      <CancelStartButton
        workOrderId={entry.workOrderId}
        workOrderNo={workOrder.data.workOrderNo}
        onCancelled={() => {
          void navigate('/pop/work-start');
        }}
      />
    );
  const correctionAction =
    entry.workOrderId === null ||
    workOrder.data === undefined ||
    !CLOSABLE_STATUSES.includes(workOrder.data.statusCode) ||
    !hasResults ? null : (
      <ResultCorrectionAction
        workOrderId={entry.workOrderId}
        workOrderNo={workOrder.data.workOrderNo}
        workerNo={entry.workerNo}
        gate={gates.input}
        isOnline={outbox.isOnline}
        pendingCount={outbox.pendingCount}
        uomLabel={uom.labelOf(workOrder.data.uomId) ?? ''}
        decimal={uom.decimalScaleOf(workOrder.data.uomId) > 0}
        processId={workOrder.data.processId ?? null}
        onCorrected={applyCorrection}
        reprint={{
          gate: gates.print,
          currentLotId: lot?.lotId ?? null,
          itemCode: item.data?.itemCode ?? workOrder.data.itemCode,
          itemName: item.data?.itemName ?? workOrder.data.itemName ?? null,
          uomCodeOf: uom.labelOf,
          printerName: lotPrinter?.printerName ?? null,
          shellPrinterName,
        }}
      />
    );
  const sessionNote = (sessionPhase === 'failed' || sessionPhase === 'denied') && (
    <PuNote
      tone="warn"
      action={
        sessionPhase === 'failed' && canRetrySessionEnd ? (
          <PuButton size="sm" onClick={retrySessionEnd} disabled={sessionEnd.isSaving}>
            {t.flow.session.retry}
          </PuButton>
        ) : undefined
      }
    >
      {sessionStatusTitle}
    </PuNote>
  );

  const outputButton = (variant: 'filled' | 'outlined'): ReactNode => {
    const look = variant === 'filled' ? 'primary' : 'default';
    if (isDefectOnly && outputPhase === 'idle') {
      return (
        <PuButton
          variant={look}
          disabled={!canSaveDefectsOnly}
          aria-describedby={remainingId}
          onClick={() => setIsDefectConfirmOpen(true)}
        >
          {step === 'input' ? messages.common.confirm : t.flow.defects.saveOnly}
        </PuButton>
      );
    }
    if (outputPhase === 'scanReady') {
      return (
        <PuButton disabled={complete.isSaving} onClick={retryLotPrint}>
          {t.flow.output.reprint}
        </PuButton>
      );
    }
    return (
      <PuButton
        variant={look}
        disabled={!canOutput || isCheckingOver}
        aria-busy={isCheckingOver || undefined}
        aria-describedby={remainingId}
        onClick={requestOutput}
      >
        {step === 'scan' ? t.flow.output.issue : messages.common.confirm}
      </PuButton>
    );
  };

  const returnToScan = (): void => {
    setIsScanBack(false);
    requestAnimationFrame(() => scanInputRef.current?.focus());
  };
  const stepButtons = (variant: 'filled' | 'outlined'): ReactNode => {
    const look = variant === 'filled' ? 'primary' : 'default';
    if (step === 'scan') {
      if (isScanBack) {
        return (
          <PuButton variant={look} onClick={returnToScan}>
            {messages.common.confirm}
          </PuButton>
        );
      }
      const isOutputRunning =
        outputPhase === 'queued' ||
        outputPhase === 'issuing' ||
        outputPhase === 'printing' ||
        outputPhase === 'completing';
      return (
        <>
          <PuButton disabled={isOutputRunning} onClick={() => setIsScanBack(true)}>
            {t.flow.work.toGood}
          </PuButton>
          {outputButton(variant)}
        </>
      );
    }
    return outputButton(variant);
  };

  const defectOptions = defectMajors.flatMap((major) =>
    major.minors.map((code) => ({
      value: String(code.defectCodeId),
      label: `${major.name} › ${masterName(code, code.defectName)}`,
    })),
  );
  const isLotLoading = currentLot.data === undefined && !currentLot.isError;
  const isWorkFinished =
    isPlanAchieved ||
    (entry.workOrderId !== null && completedHereWorkOrderId === entry.workOrderId) ||
    (completedLots.data?.page.total ?? 0) > 0;
  const isCompletedLotsLoading = completedLots.data === undefined && !completedLots.isError;
  const areNoLotDefectsFolded =
    isWorkFinished && (entry.workOrderId === null || defectOpenWorkOrderId !== entry.workOrderId);
  const isNoLotDefectMode =
    entry.workOrderId !== null &&
    !isWorkOrderClosed &&
    currentLot.data === null &&
    !isCompletedLotsLoading &&
    !areNoLotDefectsFolded;
  const isNoLotBody =
    lot === null &&
    entry.workOrderId !== null &&
    !isWorkOrderClosed &&
    !isLotLoading &&
    !isCompletedLotsLoading;
  const showsDefectsWithoutLot = isNoLotBody && !areNoLotDefectsFolded;
  const showsDefectOpenButton = isNoLotBody && areNoLotDefectsFolded;

  const padTarget: 'good' | DefectLine | null =
    workerEntry.isMissing || isWorkOrderClosed || entry.workOrderId === null || isScanStep
      ? null
      : step === 'input'
        ? (activeDefectRow ?? 'good')
        : showsDefectsWithoutLot
          ? activeDefectRow
          : null;
  const padDecimal = uom.decimalScaleOf(lot?.uomId ?? workOrder.data?.uomId) > 0;
  const padLocked = isCheckingOver || (padTarget === 'good' ? isQuantityLocked : areDefectsLocked);
  const padLabel =
    padTarget === null
      ? null
      : padTarget === 'good'
        ? t.flow.quantity.actual
        : (defectLabelOf(defectMajors, padTarget.defectCodeId) ??
          t.flow.defects.row(defectLines.indexOf(padTarget) + 1));
  const pressKey = (key: PuKey): void => {
    if (padTarget === null || padLocked) return;
    const next = (value: string): string =>
      quantityInput(applyKeypadKey(value, key, { decimal: padDecimal }));
    if (padTarget === 'good') {
      setActualQty(actualQtyIsPrefill && key !== 'back' ? next('') : next);
      setActualQtyIsPrefill(false);
      return;
    }
    setDefectQty(padTarget, next(padTarget.qty));
  };
  const clearPad = (): void => {
    if (padTarget === null || padLocked) return;
    if (padTarget === 'good') {
      setActualQty('');
      setActualQtyIsPrefill(false);
      return;
    }
    setDefectQty(padTarget, '');
  };

  const shownDefectIds = new Set(defectLines.map((line) => line.defectCodeId));
  const addableDefectOptions = defectOptions.filter(
    (option) => !shownDefectIds.has(Number(option.value)),
  );
  const defectTotal = defectInputs.reduce((sum, input) => sum + input.qty, 0);

  const defectSection = (
    <section className="pr-defects" aria-label={t.flow.defects.title}>
      <div className="pr-sub">
        <h3>{t.flow.defects.title}</h3>
        {defectTotal > 0 && (
          <span className="pr-dtotal">{t.flow.defects.total(withUnit(defectTotal))}</span>
        )}
        {workOrderDefectQty !== null && (
          <span className="pr-dcum">{t.flow.defects.cumulative(withUnit(workOrderDefectQty))}</span>
        )}
        <div className="pr-dadd">
          <Select
            aria-label={t.flow.defects.type}
            value={null}
            options={addableDefectOptions}
            hideValue
            actionLabel={t.flow.defects.add}
            leadingIcon={<PuIcon name="plus" />}
            disabled={areDefectsLocked || addableDefectOptions.length === 0}
            aria-describedby={defectFallback !== null ? noProcessId : undefined}
            onChange={(value) => {
              if (value !== null) addDefectType(Number(value));
            }}
          />
        </div>
      </div>
      {defectFallback !== null && (
        <PuNote tone="warn" id={noProcessId}>
          {defectFallback === 'noProcess' ? t.flow.defects.noProcess : t.flow.defects.unlinked}
        </PuNote>
      )}
      {defectCodes.isError && <PuNote tone="bad">{t.flow.defects.loadFailed}</PuNote>}
      {defectLines.length > 0 ? (
        <>
          <ul ref={defectListRef} className="pr-dgrid pu-fit">
            {defectPage.items.map((row) => {
              const index = defectLines.indexOf(row);
              const name =
                defectLabelOf(defectMajors, row.defectCodeId) ?? t.flow.defects.row(index + 1);
              const { major, minor } = defectNameParts(defectMajors, row.defectCodeId);
              const cumulative =
                defectTotalsByCode === null || row.defectCodeId === null
                  ? null
                  : (defectTotalsByCode.get(row.defectCodeId) ?? 0);
              const check = defectChecks.get(row.key);
              const isTarget =
                padTarget !== null && padTarget !== 'good' && padTarget.key === row.key;
              return (
                <li
                  key={row.key}
                  className={['pr-dcell', isTarget && 'is-target', row.qty !== '' && 'is-filled']
                    .filter(Boolean)
                    .join(' ')}
                  aria-label={name}
                  onClick={() => {
                    if (!areDefectsLocked) setActiveQty(row.key);
                  }}
                >
                  <div className="pr-dlabel">
                    <span className="pr-dname">
                      {defectMajors.length > 1 && major !== null && (
                        <span className="pr-dmajor">{`${major} › `}</span>
                      )}
                      {minor ?? name}
                    </span>
                    {cumulative !== null && cumulative > 0 && (
                      <span className="pr-dcellcum">
                        {t.flow.defects.cumulative(formatQty(cumulative))}
                      </span>
                    )}
                    {!row.preset && (
                      <PuRemoveButton
                        label={t.flow.defects.remove(name)}
                        disabled={areDefectsLocked}
                        onClick={(event) => {
                          event.stopPropagation();
                          removeDefectRow(row.key);
                        }}
                      />
                    )}
                  </div>
                  <div className="pu-row">
                    <PuInput
                      aria-label={`${name} ${t.flow.defects.qty}`}
                      numeric
                      value={row.qty}
                      disabled={areDefectsLocked}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0"
                      target={isTarget}
                      need={check !== undefined && row.qty !== '' && check.qtyInvalid}
                      onFocus={() => setActiveQty(row.key)}
                      onChange={(event) => setDefectQty(row, quantityInput(event.target.value))}
                    />
                    <PuUnit>{uomLabel}</PuUnit>
                  </div>
                </li>
              );
            })}
          </ul>
          <PuPager
            label={t.flow.defects.pageNav}
            total={defectLines.length}
            page={defectPage.page}
            pages={defectPage.pages}
            onPage={(next) => {
              defectPage.setPage(next);
              const first = defectLines[(next - 1) * defectPageSize];
              if (first !== undefined) setActiveQty(first.key);
            }}
          />
        </>
      ) : defectCodes.data !== undefined ? (
        <PuEmpty icon="list" title={t.flow.defects.empty} />
      ) : null}
      {defectNotice !== null && (
        <PuNote live>
          {defectNotice === 'saved' ? t.flow.defects.saved : t.flow.defects.queued}
        </PuNote>
      )}
    </section>
  );

  const flow =
    step === null || isWorkOrderClosed ? null : (
      <PuFlow
        label={t.flow.work.stepsLabel}
        current={isScanView ? 1 : 0}
        steps={[
          {
            label: t.flow.work.steps.input,
            done: isScanStep,
            onGo: isScanView ? () => setIsScanBack(true) : undefined,
          },
          { label: t.flow.work.steps.scan, done: outputPhase === 'completed' },
        ]}
      />
    );
  const firstDefectKey = defectLines[0]?.key ?? null;
  useEffect(() => {
    if (!isNoLotDefectMode || firstDefectKey === null) return;
    setActiveQty((current) => (current === 'good' ? firstDefectKey : current));
  }, [isNoLotDefectMode, firstDefectKey]);
  const isPrinterLocked =
    outputPhase === 'queued' ||
    outputPhase === 'issuing' ||
    outputPhase === 'printing' ||
    lotPrint.state.phase === 'sending';

  const rejectionNote = outbox.rejection !== null && (
    <PuNote tone="bad">
      <b>{t.save.failTitle}</b> {rejectionText(outbox.rejection)}
    </PuNote>
  );

  const areResultsDone =
    currentLot.data !== undefined && (isPlanAchieved || (lot === null && isWorkFinished));
  const resultOnlyNote =
    entry.workOrderId !== null &&
    !isWorkOrderClosed &&
    !isScanView &&
    areResultsDone &&
    gates.input === 'allowed' &&
    gates.material === 'denied' ? (
      <div className="pr-role-done">
        <PuNote tone="ok">
          <b>{t.flow.work.resultOnly.title}</b> <span>{t.flow.work.resultOnly.body}</span>
        </PuNote>
      </div>
    ) : null;

  const stepTitle = workerEntry.isMissing
    ? t.flow.work.steps.input
    : isScanView && !isWorkOrderClosed
      ? t.flow.work.steps.scan
      : isNoLotDefectMode
        ? t.flow.work.steps.defect
        : t.flow.work.steps.input;

  const stepBody = ((): ReactNode => {
    if (workerEntry.isMissing) {
      return (
        <>
          {statusNote}
          <PuEmpty icon="list" title={messages.popChrome.workerNoDialog.empty}>
            <PuButton onClick={workerEntry.open}>{messages.popChrome.workerNoDialog.open}</PuButton>
          </PuEmpty>
        </>
      );
    }
    if (isScanView && !isWorkOrderClosed) {
      return (
        <>
          {flow}
          {statusNote}
          {outputResult !== null && (
            <PuNote
              tone={
                outputResult.tone === 'error'
                  ? 'bad'
                  : outputResult.tone === 'success'
                    ? 'ok'
                    : 'info'
              }
              live
              action={
                retryAction === null ? undefined : (
                  <PuButton
                    size="sm"
                    disabled={retryAction.disabled === true}
                    onClick={retryAction.run}
                  >
                    {retryAction.label}
                  </PuButton>
                )
              }
            >
              {outputResult.text}
            </PuNote>
          )}
          <PuScanField
            label={t.flow.scan.label}
            inputId={scanId}
            inputRef={scanInputRef}
            value={scanValue}
            disabled={!canScan || gates.complete !== 'allowed'}
            error={scanMismatch && lot !== null ? t.flow.scan.mismatch(lot.lotNo) : undefined}
            onChange={changeScan}
            onSubmit={clearMismatchedScan}
          />
          {completeFailure !== null && !scanMismatch && (
            <PuNote tone="bad">{completeFailure}</PuNote>
          )}
          {sessionNote}
        </>
      );
    }
    if (lot === null || isWorkOrderClosed) {
      return (
        <>
          {statusNote}
          {rejectionNote}
          {isWorkOrderClosed ? (
            <PuNote>{t.flow.work.closed}</PuNote>
          ) : entry.workOrderId !== null && currentLot.data === null && !currentLot.isError ? (
            <PuNote>
              {isPlanAchieved
                ? t.flow.work.planReachedNoLot
                : isWorkFinished
                  ? t.flow.work.finishedNoLot
                  : t.flow.work.noLot}
            </PuNote>
          ) : null}
          {sessionNote}
          {showsDefectsWithoutLot && defectSection}
          {showsDefectOpenButton && (
            <div>
              <PuButton onClick={() => setDefectOpenWorkOrderId(entry.workOrderId)}>
                {t.flow.defects.saveOnly}
              </PuButton>
            </div>
          )}
        </>
      );
    }
    return (
      <>
        {flow}
        {statusNote}
        {rejectionNote}
        {isPlanAchieved && <PuNote>{t.flow.work.planReached}</PuNote>}
        {showsOverrunNote && remaining !== null && parsedQty !== null && (
          <PuNote>
            {remaining > 0
              ? t.overrun.notice(withUnit(parsedQty - remaining), withUnit(remaining))
              : t.overrun.noticeNoRemaining}
          </PuNote>
        )}
        {lotExcess !== null && lot !== null && (
          <PuNote>{t.overrun.lotExcess(withUnit(lotExcess), withUnit(lot.initialQty))}</PuNote>
        )}
        <PuField className="pr-good" label={t.flow.quantity.actual} required htmlFor={actualQtyId}>
          <div className="pu-row">
            <PuInput
              id={actualQtyId}
              aria-label={t.flow.quantity.actual}
              numeric
              value={actualQty}
              disabled={isQuantityLocked || isCheckingOver}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              target={padTarget === 'good'}
              need={actualQty === ''}
              onFocus={(event) => {
                setActiveQty('good');
                if (actualQtyIsPrefill) event.currentTarget.select();
              }}
              onChange={(event) => {
                setActualQty(quantityInput(event.target.value));
                setActualQtyIsPrefill(false);
              }}
            />
            <PuUnit>{uomLabel}</PuUnit>
          </div>
        </PuField>
        {showsQtyInvalid && <PuNote tone="bad">{t.flow.quantity.invalid}</PuNote>}
        {isScanStep ? (
          <section className="pr-defects" aria-label={t.flow.defects.title}>
            <div className="pr-sub">
              <h3>{t.flow.defects.title}</h3>
            </div>
            {sentDefects === null ? null : sentDefects.length === 0 ? (
              <PuEmpty icon="list" title={t.flow.defects.emptyRows} />
            ) : (
              <ul className="pr-confirm-list">
                {sentDefects.map((row, index) => (
                  <li key={index}>
                    <span>{row.label}</span>
                    <b>{`${row.qty} ${uomLabel}`.trim()}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          defectSection
        )}
      </>
    );
  })();

  const leadRetry =
    !isWorkOrderClosed &&
    currentLot.isError &&
    !(currentLot.error instanceof CurrentLotUnreliableError) ? (
      <PuButton disabled={currentLot.isFetching} onClick={() => void currentLot.refetch()}>
        {t.flow.retry}
      </PuButton>
    ) : gates.input === 'unavailable' && step === 'input' ? (
      <PuButton onClick={gates.retry}>{t.flow.retry}</PuButton>
    ) : undefined;

  const hasBanner = outbox.isStalled || printerChoice.missingStoredName !== null;

  return (
    <main className="pr-uniform" aria-labelledby={titleId}>
      <PopHeader
        titleId={titleId}
        title={t.title}
        equipmentCode={identity.equipment?.equipmentCode ?? null}
        equipmentName={identity.equipment?.equipmentName ?? null}
        isConnected={outbox.isOnline}
        unsentCount={outbox.pendingCount}
        printer={
          <PrinterChip
            printers={lotPrinterViews}
            selected={printerChoice.printer}
            isLoading={lotPrinters.isPending}
            isError={lotPrinters.isError}
            isLocked={isPrinterLocked}
            onRetry={() => {
              void lotPrinters.refetch();
            }}
            noneLabel={t.flow.work.printerNone}
            showNone
            unknownLabel={t.flow.work.printerUnknown}
            retryLabel={messages.common.retry}
            onSelect={(name) => {
              setPickedPrinter(name);
              rememberPrinterName(name, LOT_PRINTER_STORAGE_KEY);
            }}
          />
        }
      />

      <PuScreen
        band={hasBanner}
        actionBar={
          <PuActionBar lead={leadRetry} label={messages.screenPatterns.actionBar.region}>
            {isWorkOrderClosed ? null : (
              <>
                {cancelStartAction}
                {correctionAction}
                {canCloseEarly && closeAction('outlined')}
                {isCloseMode
                  ? (lot !== null || isDefectOnly) && stepButtons('outlined')
                  : stepButtons('filled')}
                {isCloseMode && closeAction('filled')}
              </>
            )}
          </PuActionBar>
        }
      >
        {hasBanner && (
          <div className="pr-banners">
            {outbox.isStalled && <OutboxStallBanner onRetry={outbox.retryNow} />}
            {printerChoice.missingStoredName !== null && (
              <PuNote tone="warn">
                {messages.popMaterialLotLabel.printer.storedMissing(
                  printerChoice.missingStoredName,
                )}
              </PuNote>
            )}
          </div>
        )}

        <PuCols variant="lk">
          <PuSection
            title={
              entry.workOrderId === null ? (
                t.flow.currentLot.current
              ) : (
                <FitLine text={itemTitle} className="pr-item-title" />
              )
            }
            fold={{
              label: t.flow.currentLot.current,
              folded: isLotFolded,
              onChange: setIsLotFolded,
            }}
            meta={
              isPlanAchieved ? (
                <PuChip tone={overAchievedQty === null ? 'ok' : 'warn'}>
                  {overAchievedQty === null
                    ? t.overrun.achieved
                    : t.overrun.achievedOver(withUnit(overAchievedQty))}
                </PuChip>
              ) : undefined
            }
            className="pr-lot"
            labelId={lotTitleId}
            bodyClassName="pr-col-body"
          >
            {entry.workOrderId === null ? (
              <PuEmpty
                icon="list"
                title={t.flow.work.noWorkOrder}
                hint={t.flow.work.noWorkOrderHint}
              />
            ) : (
              <>
                {workOrder.data !== undefined && (
                  <dl className="pu-kv pr-wo-kv">
                    {itemCode !== null && (
                      <>
                        <dt>{t.flow.work.itemCode}</dt>
                        <dd className="pu-mono">{itemCode}</dd>
                      </>
                    )}
                    <dt>{t.flow.work.workOrder}</dt>
                    <dd>
                      {isEmergency(workOrder.data) && (
                        <PuChip tone="bad">{messages.popChrome.header.emergency}</PuChip>
                      )}
                      <span className="pu-mono">{workOrder.data.workOrderNo}</span>
                    </dd>
                    {workOrder.data.processName != null && workOrder.data.processName !== '' && (
                      <>
                        <dt>{t.flow.work.process}</dt>
                        <dd>
                          {localName(workOrder.data.processName, workOrder.data.processNameVi)}
                        </dd>
                      </>
                    )}
                    {openSession.isLoaded && (
                      <>
                        <dt>{popWorkStateLabel}</dt>
                        <dd>
                          <PopWorkStateValue
                            state={popWorkStateOf(openSession.shown, workOrder.data.statusCode)}
                          />
                        </dd>
                      </>
                    )}
                  </dl>
                )}

                {workOrder.isError && !isWorkOrderClosed && (
                  <LoadErrorBanner
                    error={workOrder.error}
                    onRetry={() => void workOrder.refetch()}
                  />
                )}

                {workOrder.data !== undefined && workOrderGoodQty !== null && (
                  <div className="pr-progress">
                    <span className="pu-label">{t.flow.work.workOrderProgress}</span>
                    <div className="pr-progress-head">
                      <b>
                        {t.flow.work.workOrderProgressText(
                          formatQty(workOrderGoodQty),
                          formatQty(workOrder.data.orderQty),
                          uom.labelOf(workOrder.data.uomId) ?? '',
                        )}
                      </b>
                      {remaining !== null && remaining > 0 && (
                        <span className="pr-rest">
                          {t.flow.work.remaining(withUnit(remaining))}
                        </span>
                      )}
                    </div>
                    <div
                      className={
                        workOrderGoodQty > workOrder.data.orderQty
                          ? 'pu-progress pr-over'
                          : 'pu-progress'
                      }
                      role="progressbar"
                      aria-label={t.flow.work.workOrderProgress}
                      aria-valuemin={0}
                      aria-valuemax={workOrder.data.orderQty > 0 ? workOrder.data.orderQty : 1}
                      aria-valuenow={Math.min(
                        workOrderGoodQty,
                        Math.max(workOrder.data.orderQty, 1),
                      )}
                    >
                      <i
                        style={{
                          width: `${String(
                            workOrder.data.orderQty > 0
                              ? Math.min(100, (workOrderGoodQty / workOrder.data.orderQty) * 100)
                              : 100,
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {lot !== null && outputPhase !== 'idle' && parsedQty !== null && (
                  <dl className="pu-kv">
                    <dt>{t.flow.work.enteredResult}</dt>
                    <dd>
                      <span>
                        {t.flow.work.enteredGood(formatQty(parsedQty), uomLabel)}
                        {sentDefects === null || sentDefects.length === 0
                          ? null
                          : ` · ${t.flow.work.enteredDefect(
                              formatQty(sentDefects.reduce((sum, row) => sum + Number(row.qty), 0)),
                              uomLabel,
                            )}`}
                      </span>
                      {sentDefects !== null && sentDefects.length > 0 && (
                        <ul className="pr-entered-defects">
                          {sentDefects.map((row, index) => (
                            <li key={index}>{`${row.label} ${row.qty} ${uomLabel}`.trim()}</li>
                          ))}
                        </ul>
                      )}
                    </dd>
                  </dl>
                )}
                {lot !== null && correctionReread?.lotId === lot.lotId && (
                  <PuNote
                    tone={correctionReread.phase === 'failed' ? 'warn' : 'info'}
                    action={
                      correctionReread.phase === 'failed' ? (
                        <PuButton size="sm" onClick={() => rereadAfterCorrection(lot.lotId)}>
                          {t.flow.retry}
                        </PuButton>
                      ) : undefined
                    }
                  >
                    {correctionReread.phase === 'failed'
                      ? t.flow.work.correctionRereadFailed
                      : t.flow.work.correctionRereading}
                  </PuNote>
                )}

                {isTagTarget === true && (
                  <div className="pu-stack">
                    <h3 className="pr-sub">{t.flow.tag.title}</h3>
                    {serials.isError ? (
                      <PuNote tone="bad">{t.flow.tag.loadFailed}</PuNote>
                    ) : (
                      <>
                        <p className="pu-help">
                          {t.flow.tag.issued} {t.flow.tag.count(serialCount ?? 0)}
                        </p>
                        {tagIssueSummary.isError && (
                          <PuNote tone="bad">{t.flow.tag.summaryFailed}</PuNote>
                        )}
                        {parsedQty !== null && serialCount !== null && serialCount > parsedQty && (
                          <PuNote tone="bad">{t.flow.tag.tooMany}</PuNote>
                        )}
                        {tagMissing === 0 && <p className="pu-help">{t.flow.tag.matched}</p>}
                        {retryableSerials.length > 0 && (
                          <PuNote tone="bad">
                            {t.flow.tag.printIncomplete(retryableSerials.length)}
                          </PuNote>
                        )}
                        {!IDENTIFICATION_TAG_ISSUE_LOCKED && (
                          <>
                            <div className="production-flow-serials" aria-label={t.flow.tag.issued}>
                              {issuedSerials.map((serial) => {
                                const summary = summaryBySerialId.get(serial.serialNumberId);
                                const outcome = summary?.lastPrintOutcome ?? 'PENDING';

                                return (
                                  <Checkbox
                                    key={serial.serialNumberId}
                                    checked={selectedTagIds.includes(serial.serialNumberId)}
                                    onChange={(event) =>
                                      setSelectedTagIds((current) =>
                                        event.target.checked
                                          ? [...new Set([...current, serial.serialNumberId])]
                                          : current.filter((id) => id !== serial.serialNumberId),
                                      )
                                    }
                                  >
                                    {`${serial.serialNo} ${t.flow.tag.printOutcome[outcome]}`}
                                  </Checkbox>
                                );
                              })}
                            </div>
                            {unissuedSerials.length > 0 && (
                              <Button
                                variant="outlined"
                                disabled={tagDocumentIssue.isSaving || tagPrinter === null}
                                onClick={restoreTagDocuments}
                              >
                                {t.flow.tag.restoreDocuments(unissuedSerials.length)}
                              </Button>
                            )}
                            <Button
                              variant="outlined"
                              disabled={
                                tagMissing === null ||
                                tagMissing <= 0 ||
                                !Number.isInteger(tagMissing) ||
                                gates.print !== 'allowed' ||
                                entry.workerNo === null ||
                                serialIssue.isSaving ||
                                tagDocumentIssue.isSaving ||
                                tagPrint.state.phase === 'sending' ||
                                tagPrinter === null
                              }
                              onClick={issueTags}
                            >
                              {tagMissing === null
                                ? t.flow.tag.title
                                : t.flow.tag.issueMissing(tagMissing)}
                            </Button>
                            {(tagPrint.state.phase === 'renditionFailed' ||
                              tagPrint.state.phase === 'printFailed') &&
                              tagPrintTargets.length > 0 && (
                                <Button
                                  variant="outlined"
                                  onClick={() => void tagPrint.run(tagPrintTargets)}
                                >
                                  {t.flow.output.retryPrint}
                                </Button>
                              )}
                            {tagPrint.state.phase === 'reportFailed' && (
                              <>
                                <p className="field-error">{t.flow.tag.reportFailed}</p>
                                <Button
                                  variant="outlined"
                                  onClick={() => void tagPrint.retryReport()}
                                >
                                  {t.flow.output.retryReport}
                                </Button>
                              </>
                            )}
                            {issuedSerials.length > 0 && (
                              <Button
                                variant="outlined"
                                disabled={selectedTagIds.length === 0 || tagPrinter === null}
                                onClick={() => setIsTagReissueOpen(true)}
                              >
                                {t.flow.tag.reissue}
                              </Button>
                            )}
                            {tagPrinter === null && !tagPrinters.isPending && (
                              <p className="field-error">{t.flow.tag.printerUnavailable}</p>
                            )}
                            {tagDocumentIssue.error !== null && pendingTagIssue !== null && (
                              <Button variant="outlined" onClick={retryTagDocumentIssue}>
                                {t.flow.retry}
                              </Button>
                            )}
                          </>
                        )}
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </PuSection>

          <PuSection
            title={t.flow.rounds.title}
            meta={
              roundRows.length > 0 && roundSummary !== null ? (
                <span className="pr-rounds-progress">
                  {t.flow.rounds.progress(roundSummary.doneCount, roundRows.length)}
                </span>
              ) : undefined
            }
            className="pr-rounds-card"
            labelId={roundsTitleId}
            bodyClassName="pr-col-body"
          >
            {entry.workOrderId === null ? null : (
              <div className="pr-rounds">
                {workOrderLots.isError ? (
                  <PuNote tone="bad">{t.flow.rounds.loadFailed}</PuNote>
                ) : roundSummary === null ? null : roundRows.length === 0 ? (
                  <PuEmpty icon="box" title={t.flow.rounds.empty} />
                ) : (
                  <>
                    <div ref={roundTableRef} className="pu-table-wrap pu-fit pr-round-wrap">
                      <table className="pu-table pr-round-table">
                        <RoundCols />
                        <thead>
                          <tr>
                            <th className="mid" data-align="center">
                              {t.flow.rounds.round}
                            </th>
                            <th className="num" data-align="center">
                              {t.flow.rounds.planned}
                            </th>
                            <th className="num" data-align="center">
                              {t.flow.rounds.good}
                            </th>
                            <th className="num" data-align="center">
                              {t.flow.rounds.defect}
                            </th>
                            <th className="mid" data-align="center">
                              {t.flow.rounds.state}
                            </th>
                            <th className="mid" data-align="center">
                              {t.flow.rounds.enteredAt}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {roundPage.items.map((row) => (
                            <tr
                              key={row.lotId}
                              className={row.state === 'current' ? 'is-current' : undefined}
                              aria-current={row.state === 'current' ? 'step' : undefined}
                            >
                              <td className="mid" data-align="center">
                                {row.round}
                              </td>
                              <td className="num" data-align="end">
                                {formatQty(row.plannedQty)}
                              </td>
                              <td className="num" data-align="end">
                                {row.state === 'waiting' ? '-' : qtyOrDash(row.goodQty)}
                              </td>
                              <td
                                className={
                                  row.defectQty !== null && row.defectQty > 0 ? 'num pr-bad' : 'num'
                                }
                                data-align="end"
                              >
                                {row.state === 'waiting' ? '-' : qtyOrDash(row.defectQty)}
                              </td>
                              <td className="mid" data-align="center">
                                <PuChip tone={roundStateTone[row.state]}>
                                  {row.lotId === justCompletedLotId
                                    ? t.flow.currentLot.justCompleted
                                    : t.flow.rounds.states[row.state]}
                                </PuChip>
                              </td>
                              <td className="mid pr-round-at" data-align="center">
                                {formatPlantShortDateTime(row.enteredAt) ?? '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <table className="pu-table pr-round-table pr-round-foot">
                      <RoundCols />
                      <tbody>
                        {roundSummary.unassignedDefectQty !== null &&
                          roundSummary.unassignedDefectQty > 0 && (
                            <tr>
                              <th colSpan={3} scope="row" data-align="start">
                                {t.flow.rounds.unassigned}
                              </th>
                              <td className="num pr-bad" data-align="end">
                                {formatQty(roundSummary.unassignedDefectQty)}
                              </td>
                              <td colSpan={2} data-align="center" />
                            </tr>
                          )}
                        <tr className="pr-round-total">
                          <th scope="row" data-align="start">
                            {t.flow.rounds.total}
                          </th>
                          <td className="num" data-align="end">
                            {formatQty(roundTotals.planned)}
                          </td>
                          <td className="num" data-align="end">
                            {qtyOrDash(roundTotals.good)}
                          </td>
                          <td className="num" data-align="end">
                            {qtyOrDash(roundTotals.defect)}
                          </td>
                          <td className="mid" data-align="center">
                            {uomLabel}
                          </td>
                          <td data-align="center" />
                        </tr>
                      </tbody>
                    </table>
                  </>
                )}
                <PuPager
                  label={t.flow.rounds.pageNav}
                  total={roundRows.length}
                  page={roundPage.page}
                  pages={roundPage.pages}
                  onPage={roundPage.setPage}
                />
              </div>
            )}
          </PuSection>

          <PuSection
            title={stepTitle}
            className="pr-step"
            labelId={stepTitleId}
            bodyClassName="pr-col-body"
          >
            {resultOnlyNote}
            {stepBody}
          </PuSection>

          <PuSection
            title={t.flow.keypad.title}
            labelId={keypadTitleId}
            meta={uomLabel === '' ? undefined : t.flow.keypad.unit(uomLabel)}
          >
            <PuKeypad
              targetLabel={padLabel}
              decimal={padDecimal}
              disabled={padLocked}
              onKey={pressKey}
              onClearAll={clearPad}
            />
          </PuSection>
        </PuCols>
      </PuScreen>

      <UnderReasonDialog
        open={isUnderReasonOpen}
        reasons={varianceReasons.data ?? []}
        isLoading={varianceReasons.isLoading}
        isError={varianceReasons.isError}
        error={reasonError}
        summary={
          lot === null
            ? null
            : {
                target: withUnit(lot.initialQty),
                actual: withUnit(lotDetail.data?.lot.progress?.goodQty ?? 0),
              }
        }
        onPick={completeUnder}
        onCancel={cancelUnder}
      />

      {wipShortage !== null && (
        <WipShortageNotice
          shortage={wipShortage}
          uomLabel={uomLabel}
          onClose={() => setWipShortage(null)}
        />
      )}

      {overOrder !== null && (
        <OverOrderConfirm
          check={overOrder}
          uomLabel={uomLabel}
          onCancel={() => setOverOrder(null)}
          onSave={() => {
            setOverOrder(null);
            queueOutputRef.current();
          }}
        />
      )}

      {isDefectConfirmOpen && (
        <PuConfirm
          title={t.flow.defects.confirmTitle}
          confirmLabel={t.flow.defects.confirmSave}
          cancelLabel={t.flow.defects.cancel}
          confirmDisabled={!canSaveDefectsOnly}
          onCancel={() => setIsDefectConfirmOpen(false)}
          onConfirm={() => {
            setIsDefectConfirmOpen(false);
            requestDefectsOnly();
          }}
        >
          <p className="pu-dialog-text">{t.flow.defects.confirmLead}</p>
          <ul className="pr-confirm-list">
            {filledDefectRows.map((row) => (
              <li key={row.key}>
                <span>{defectLabelOf(defectMajors, row.defectCodeId) ?? ''}</span>
                <b>{`${row.qty} ${uomLabel}`.trim()}</b>
              </li>
            ))}
          </ul>
          <PuNote>{t.flow.defects.confirmNote}</PuNote>
        </PuConfirm>
      )}

      <Dialog
        className="dialog-icon-print"
        open={isTagReissueOpen}
        onClose={() => setIsTagReissueOpen(false)}
        title={t.flow.tag.reissueReason}
        showCloseButton={false}
        closeOnBackdropClick={false}
        footer={
          <>
            <Button variant="outlined" onClick={() => setIsTagReissueOpen(false)}>
              {t.flow.close}
            </Button>
            <Button
              disabled={
                IDENTIFICATION_TAG_ISSUE_LOCKED ||
                tagReissueReason === null ||
                tagDocumentIssue.isSaving
              }
              onClick={reissueTags}
            >
              {t.flow.tag.reissue}
            </Button>
          </>
        }
      >
        {reissueReasons.isError ? (
          <AlertBanner variant="error">{t.flow.tag.reasonLoadFailed}</AlertBanner>
        ) : !reissueReasons.isPending && (reissueReasons.data?.length ?? 0) === 0 ? (
          <AlertBanner variant="warning">{t.flow.tag.reasonEmpty}</AlertBanner>
        ) : (
          <Select
            aria-label={t.flow.tag.reissueReason}
            value={tagReissueReason}
            placeholder={t.flow.tag.reissueReasonPlaceholder}
            options={(reissueReasons.data ?? []).map((reason) => ({
              value: reason.code,
              label: masterName(reason, reason.codeName),
            }))}
            onChange={setTagReissueReason}
          />
        )}
      </Dialog>

      {workerEntry.dialog}
    </main>
  );
};
