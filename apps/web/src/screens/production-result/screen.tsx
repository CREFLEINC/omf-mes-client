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
import { formatPlantShortDateTime } from '../../patterns/plant-time';
import { PopHeader } from '../../patterns/pop-header';
import { soleProcessIdOf, usePopIdentity } from '../../patterns/pop-identity';
import { PopSelect as Select } from '../../patterns/pop-select';
import {
  applyKeypadKey,
  PuActionBar,
  PuBigQty,
  PuButton,
  PuChip,
  PuConfirm,
  PuEmpty,
  PuFlow,
  PuIcon,
  PuKeypad,
  puPadInputProps,
  PuNote,
  PuRemoveButton,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  puToast,
  type PuKey,
  type PuTone,
} from '../../patterns/pop-uniform';
import { usePopWorkerEntry } from '../../patterns/pop-worker-entry';
import {
  isPurgeTab,
  popWorkStepKeys,
  PRODUCTION_TAB_PATHS,
} from '../../patterns/pop-production-tabs';
import { isLeftoverStep, leftoverStepUrl, workOrderIdOf } from '../../patterns/pop-work-steps';
import { PopWorkStateValue, popWorkStateOf } from '../../patterns/pop-work-state';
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
  withoutDefectCodes,
  withPresetLines,
  type DefectLine,
  type DefectRowDraft,
} from './defect-draft';
import { DefectTypeSelect } from './defect-type-select';
import { useResultEntry } from './entry-context';
import { UnderReasonDialog } from './under-reason-dialog';
import {
  isOverOrder,
  OverOrderConfirm,
  useResultOverCheck,
  MaterialShortageNotice,
  materialShortageOf,
  WipShortageNotice,
  wipShortageOf,
  type ResultCheck,
  type MaterialShortage,
  type WipShortage,
} from './over-check';
import { ResultCorrectionAction } from './result-correction';
import { RESULT_CORRECTION_REISSUE_REASON, type ProductionResult } from './result-correction-model';
import { useHasResultRows, useWorkOrderResults } from './result-correction-queries';
import {
  addedQtyOf,
  foreignLotIds,
  isCarriedLot,
  ownQtyOnLot,
  useCarriedLots,
} from './carried-lot';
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
  useReadLotGoodQty,
  useItem,
  useLotIssues,
  usePrinters,
  LOT_PRINTER_STORAGE_KEY,
  useReissueReasons,
  useVarianceReasons,
  useSerials,
  useTagIssueSummary,
} from './flow-queries';
import { lotTargetsOf, type LabelIssue, type LotLabelSource } from './lot-label-targets';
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
import {
  enteredGoodQty,
  hasUnsavedLotResult,
  refilledGoodQty,
  rejectedForInput,
  type RejectedResult,
  withOriginalWorkTime,
  withRejectedDefects,
} from './rejected-results';
import { LotResizeDialog } from './lot-resize-dialog';
import { lotSizeOf } from './new-lot';
import { isOpenRound, plannedRounds, resizeOpenRounds, type ListedRound } from './planned-rounds';
import { buildRoundSummary, type RoundRow } from './round-summary';
import {
  GOOD_QTY_MAX_LENGTH,
  formatQty,
  parseGoodQty,
  remainingQty,
  quantityInput,
} from './quantity-draft';
import { applyResultProgress, useProcessDefectCodes, useWorkOrder } from './queries';
import './uniform.css';
import { buildSaveBody } from './save-request';
import { useUomLookup } from './uom-lookup';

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

const RoundCols = ({ isWide }: { isWide: boolean }) => (
  <colgroup className={isWide ? 'pr-round-cols is-wide' : 'pr-round-cols'}>
    <col />
    <col />
    <col />
    <col />
    <col />
    <col />
  </colgroup>
);

const nextUrlOf = (state: unknown): string | null => {
  const nextUrl = (state as { nextUrl?: unknown } | null)?.nextUrl;

  return typeof nextUrl === 'string' && nextUrl.startsWith('/pop/') ? nextUrl : null;
};

export const ProductionFlowScreen = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const workOrderId = workOrderIdOf(location.search);
  const nextUrl = nextUrlOf(location.state);
  const leave = useCallback(() => {
    void navigate(nextUrl ?? '/pop/work-start', nextUrl === null ? undefined : { replace: true });
  }, [navigate, nextUrl]);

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
  const stepTitleId = useId();
  const keypadTitleId = useId();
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
  // 자재 부족 창의 「투입 스캔하러 가기」 — 이 단말이 자재를 투입하고 공정이 투입 스캔을 쓸 때만.
  const canGoMaterialInput =
    gates.material === 'allowed' && workOrder.data?.materialInputManaged !== false;
  const materialInputUrl = `${PRODUCTION_TAB_PATHS.input}?workOrderId=${String(entry.workOrderId ?? '')}`;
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
  const [defectOpenWorkOrderId, setDefectOpenWorkOrderId] = useState<number | null>(null);
  const [completedHereWorkOrderId, setCompletedHereWorkOrderId] = useState<number | null>(null);
  const [restoredRejections, setRestoredRejections] = useState<string[]>(
    restoredDraft?.restoredRejections ?? [],
  );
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
  const [materialShortage, setMaterialShortage] = useState<MaterialShortage | null>(null);
  const [isCheckingOver, setIsCheckingOver] = useState(false);
  const checkOverOrder = useResultOverCheck();
  const navigate = useNavigate();
  const [appliedLotId, setAppliedLotId] = useState<number | null>(null);
  const [confirmedResultLotId, setConfirmedResultLotId] = useState<number | null>(null);
  const [reissueLotId, setReissueLotId] = useState<number | null>(null);
  const [scanOnlyLotId, setScanOnlyLotId] = useState<number | null>(null);
  const [correctionReread, setCorrectionReread] = useState<{
    lotId: number;
    phase: 'checking' | 'failed';
  } | null>(null);
  const [lotPrintIssues, setLotPrintIssues] = useState<LabelIssue[]>([]);
  const [tagPrintTargets, setTagPrintTargets] = useState<PrintTarget[]>([]);
  const [pendingTagIssue, setPendingTagIssue] = useState<DocumentIssueCreate | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [isTagReissueOpen, setIsTagReissueOpen] = useState(false);
  const [tagReissueReason, setTagReissueReason] = useState<string | null>(null);
  const [pendingSerialQuantity, setPendingSerialQuantity] = useState(0);
  const [pendingTagDocuments, setPendingTagDocuments] = useState<DocumentIssueCreate[]>([]);
  const [isResizing, setIsResizing] = useState(false);
  const [extraLotWorkOrderId, setExtraLotWorkOrderId] = useState<number | null>(null);
  const inputLotKeyRef = useRef<number | null>(null);
  const createdLotIdRef = useRef<number | null>(null);
  const endAfterRefetchRef = useRef<number | null>(null);
  const sessionEndBodyRef = useRef<ReturnType<typeof buildSessionEnd> | null>(null);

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
  const outbox = useOutbox({
    onApplied: (sent, result) => {
      onResultApplied(sent, result);
    },
  });
  const isCurrentCarried = isCarriedLot(lot, entry.workOrderId);
  const resultItems = workOrderResults.data?.items;
  const usedForeignLotIds =
    resultItems === undefined || workOrderLots.data === undefined
      ? []
      : foreignLotIds(resultItems, workOrderLots.data.items);
  const carriedLots = useCarriedLots(entry.workOrderId, [
    ...new Set([...(isCurrentCarried && lot !== null ? [lot.lotId] : []), ...usedForeignLotIds]),
  ]);
  const carriedLot = lot === null ? undefined : carriedLots.byId.get(lot.lotId);
  const lotGoodQty = appliedGoodQty(lotDetail.data?.lot);
  const canRefillLot =
    lot !== null &&
    !isCurrentCarried &&
    lot.lotId !== confirmedResultLotId &&
    lot.lotId !== scanOnlyLotId &&
    (lotGoodQty ?? 0) < lot.initialQty &&
    hasUnsavedLotResult(outbox.rejected, entry.workOrderId, lot.lotId);
  const isRefillUnknown = canRefillLot && !lotDetail.isSuccess;
  const refillQty = canRefillLot && !isRefillUnknown ? lotGoodQty : null;
  const carriedQty = isCurrentCarried ? (carriedLot?.carriedQty ?? 0) : (refillQty ?? 0);
  const isCarriedUnknown = (isCurrentCarried && carriedLot === undefined) || isRefillUnknown;
  const roundSummary =
    workOrderLots.data === undefined
      ? null
      : buildRoundSummary(
          workOrderLots.data.items,
          workOrderResults.data === undefined || workOrderResults.data.truncated
            ? null
            : workOrderResults.data.items,
          lot?.lotId ?? null,
          [...carriedLots.byId.values()].map((one) => ({
            ...one,
            isFinished: currentLot.data !== undefined && one.lot.lotId !== lot?.lotId,
          })),
        );
  const withPlannedRounds = (rows: readonly RoundRow[], lotSize: number | null): ListedRound[] => [
    ...rows,
    ...(workOrder.data === undefined || workOrderResults.data === undefined
      ? []
      : plannedRounds({
          rows,
          orderQty: workOrder.data.orderQty,
          goodQty: resultsGood ?? workOrder.data.progress?.goodQty ?? 0,
          lotSize,
          isPlanAchieved,
          isExtraLotOpen: extraLotWorkOrderId === workOrder.data.workOrderId,
        })),
  ];
  const roundRows =
    roundSummary === null ? [] : withPlannedRounds(roundSummary.rows, lotSizeOf(workOrder.data));
  const currentRound = roundRows.find((row) => row.state === 'current') ?? null;
  const nextRound =
    currentLot.data === null && !currentLot.isError && currentRound?.lotId === null
      ? currentRound
      : null;
  const inputLot =
    lot !== null
      ? {
          lotId: lot.lotId,
          lotSize: lot.initialQty,
          uomId: lot.uomId,
          takesUnsavedNewLot: canRefillLot,
        }
      : nextRound !== null && workOrder.data !== undefined
        ? {
            lotId: null,
            lotSize: nextRound.plannedQty,
            uomId: workOrder.data.uomId,
            takesUnsavedNewLot: true,
          }
        : null;
  const inputLotKey = lot?.lotId ?? (nextRound === null ? null : -nextRound.round);
  const addedQty = addedQtyOf(parsedQty, carriedQty);
  const isBelowCarried =
    (isCurrentCarried || refillQty !== null) &&
    !isCarriedUnknown &&
    addedQty !== null &&
    addedQty <= 0 &&
    parsedQty !== 0;
  const isOverrun = addedQty !== null && remaining !== null && addedQty > remaining;
  const serverAppliedQty =
    canRefillLot ||
    (isCurrentCarried && lot !== null && ownQtyOnLot(resultItems ?? [], lot.lotId) === 0)
      ? null
      : lotGoodQty;
  const lotJudgment = lotDetail.data?.lot.progress?.completionJudgmentCode ?? null;
  const hasAppliedResult =
    lot !== null && (serverAppliedQty !== null || confirmedResultLotId === lot.lotId);
  const isReopenedLot =
    lot !== null &&
    serverAppliedQty === null &&
    currentIssue !== null &&
    (isCurrentCarried || canRefillLot || hasResultOnLot(workOrderResults.data?.items, lot.lotId));
  const inputIssue = isReopenedLot ? null : currentIssue;
  const lotIssueBody = (lotId: number): DocumentIssueCreate => ({
    ...buildLotIssue(lotId, lotPrinter?.printerName ?? null),
    ...(reissueLotId === lotId ? { reissueReasonCode: RESULT_CORRECTION_REISSUE_REASON } : {}),
  });

  const lotLabelSource: Omit<LotLabelSource, 'qty'> | null =
    lot === null
      ? null
      : {
          lotNo: lot.lotNo,
          itemCode: item.data?.itemCode ?? workOrder.data?.itemCode,
          itemName: item.data?.itemName ?? workOrder.data?.itemName ?? null,
          producedAt: lot.manufacturedAt,
          uomCode: uom.labelOf(lot.uomId ?? workOrder.data?.uomId),
          wip:
            lot.lotTypeCode === 'WIP'
              ? { operationSeq: lot.producedOperation?.operationSeq ?? null }
              : null,
        };

  const lotPrint = useLabelPrintRunner(entry.workerNo, shellPrinterName);
  const tagPrint = useLabelPrintRunner(entry.workerNo);
  const readLotGoodQty = useReadLotGoodQty();

  const printLotLabels = async (
    issues: readonly LabelIssue[],
    method: 'run' | 'reprint' = 'run',
  ): Promise<void> => {
    if (lot === null || lotLabelSource === null || issues.length === 0) return;

    setLotPrintIssues([...issues]);
    setOutputPhase('printing');
    lotPrint.reset();
    const qty = await readLotGoodQty(lot.lotId);
    if (inputLotKeyRef.current !== lot.lotId) return;
    if (qty === null) {
      setOutputPhase('printFailed');
      return;
    }
    await lotPrint[method](lotTargetsOf(issues, { ...lotLabelSource, qty }));
  };

  const lotIssue = useDocumentIssue({
    workerNo: entry.workerNo ?? '',
    onSuccess: (result) => void printLotLabels(result.items),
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
      setCompletedHereWorkOrderId(entry.workOrderId);
      void completedLots.refetch();
      const refreshed = Promise.all([workOrderLots.refetch(), workOrder.refetch()]);
      setScanValue('');
      setScanMismatch(false);
      setActualQty('');
      void lotDetail.refetch();
      endAfterRefetchRef.current = currentLot.data?.lotId ?? null;
      if (lotSizeOf(workOrder.data) === null) void currentLot.refetch();
      else void refreshed.then(() => currentLot.refetch());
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
    if (sessionEnd.error === null) return;

    setSessionPhase(sessionEnd.error.kind === 'stateLocked' ? 'alreadyEnded' : 'failed');
  }, [sessionEnd.error]);

  useEffect(() => {
    const armedLotId = endAfterRefetchRef.current;
    if (
      armedLotId !== null &&
      !currentLot.isFetching &&
      ((currentLot.data !== null &&
        currentLot.data !== undefined &&
        currentLot.data.lotId !== armedLotId) ||
        nextRound !== null)
    ) {
      endAfterRefetchRef.current = null;
    }

    const verdict = judgeSessionEnd({
      triggered: endAfterRefetchRef.current !== null,
      isFetching: currentLot.isFetching,
      hasLot: currentLot.data !== null || nextRound !== null,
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
    if (outboxEntry.body.workOrderId !== entry.workOrderId) {
      applyResultProgress(queryClient, result);
      return;
    }
    const createdLotId =
      outboxEntry.body.newLot === true ? (result.lotAllocations?.[0]?.lotId ?? null) : null;
    if (createdLotId === null) void workOrderResults.refetch();
    const sentKeys = sentDefectRowKeys.current.get(outboxEntry.idempotencyKey);
    if (sentKeys !== undefined) {
      sentDefectRowKeys.current.delete(outboxEntry.idempotencyKey);
      setDefectRows((rows) =>
        rows.map((row) => (sentKeys.includes(row.key) ? { ...row, qty: '' } : row)),
      );
      setActiveQty((current) => (sentKeys.includes(current) ? 'good' : current));
    }
    const allocation = (createdLotId === null ? outboxEntry.body : result).lotAllocations?.[0];
    const lotId = allocation?.lotId;
    if (lotId === undefined) {
      syncWorkOrderProgress(result);
      return;
    }

    setAppliedLotId(lotId);
    setConfirmedResultLotId(lotId);
    setOutputPhase('issuing');
    if (createdLotId === null) {
      void lotDetail.refetch();
    } else {
      createdLotIdRef.current = createdLotId;
      setExtraLotWorkOrderId(null);
      if (sentDefects !== null) rememberSentDefects(createdLotId, sentDefects);
      void workOrderLots
        .refetch()
        .then(() => Promise.all([currentLot.refetch(), workOrderResults.refetch()]));
    }
    syncWorkOrderProgress(result);
  };

  const rejection =
    outbox.rejection !== null && outbox.rejection.workOrderId === entry.workOrderId
      ? outbox.rejection
      : null;
  const rejectedForRetry =
    entry.workOrderId === null
      ? []
      : rejectedForInput(outbox.rejected, entry.workOrderId, inputLot);
  const retriedResults = rejectedForRetry.filter((one) =>
    restoredRejections.includes(one.idempotencyKey),
  );
  const unrestoredResults = rejectedForRetry.filter(
    (one) => !restoredRejections.includes(one.idempotencyKey),
  );
  const unsavedInputQty = (entries: readonly RejectedResult[]): string | null =>
    refillQty === null ? enteredGoodQty(entries) : refilledGoodQty(entries, refillQty);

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
    if (currentIssue !== null && reissueLotId !== lot.lotId) {
      void printLotLabels([currentIssue]);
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
    if (rejection === null || outputPhase !== 'queued') return;
    setOutputPhase('idle');
    setRestoredRejections((keys) => [...keys, rejection.idempotencyKey]);
    if (currentLot.data !== null && currentLot.data !== undefined) {
      forgetSentDefects(currentLot.data.lotId);
    }
    setSentDefects(null);
    if (lot !== null && !isCurrentCarried) void lotDetail.refetch();
    void workOrderLots
      .refetch()
      .then(() =>
        Promise.all([
          currentLot.refetch(),
          ...(isCurrentCarried ? [] : [workOrderResults.refetch()]),
        ]),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rejection, outputPhase, currentLot.data]);

  useEffect(() => {
    if (rejection !== null) setDefectNotice(null);
  }, [rejection]);

  useEffect(() => {
    if (inputLotKeyRef.current === inputLotKey) return;
    if (inputLotKeyRef.current !== null) void refetchWorkOrder();
    inputLotKeyRef.current = inputLotKey;
    const createdLotId = createdLotIdRef.current;
    if (createdLotId !== null && (inputLotKey === null || inputLotKey === createdLotId)) {
      if (inputLotKey === createdLotId) createdLotIdRef.current = null;
      return;
    }
    createdLotIdRef.current = null;
    const nextLotId = lot?.lotId ?? null;
    const restore = pendingRestoreRef.current;
    if (inputLot !== null) pendingRestoreRef.current = null;
    const isRestored = inputLot !== null && restore !== null && restore.lotId === nextLotId;
    const rejectedQty = unsavedInputQty(retriedResults);
    if (!isRestored) {
      setActualQty(inputLot === null ? '' : (rejectedQty ?? String(inputLot.lotSize)));
    }
    setActualQtyIsPrefill(!isRestored && inputLot !== null && rejectedQty === null);
    lotPrint.reset();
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
    setLotPrintIssues([]);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputLotKey, refetchWorkOrder]);

  const unrestoredKeys = unrestoredResults.map((one) => one.idempotencyKey).join();
  useEffect(() => {
    if (unrestoredKeys === '' || currentLot.data === undefined || outputPhase !== 'idle') return;
    const goodQty = unsavedInputQty(unrestoredResults);
    if (goodQty !== null) {
      setActualQty(goodQty);
      setActualQtyIsPrefill(false);
    }
    setDefectRows((rows) => withRejectedDefects(rows, unrestoredResults));
    setRestoredRejections((keys) => [
      ...keys,
      ...unrestoredResults.map((one) => one.idempotencyKey),
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unrestoredKeys, currentLot.data === undefined, outputPhase]);

  useEffect(() => {
    if (refillQty === null || outputPhase !== 'idle') return;
    const goodQty = refilledGoodQty(rejectedForRetry, refillQty);
    if (goodQty === null) return;
    setActualQty(goodQty);
    setActualQtyIsPrefill(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refillQty, lot?.lotId]);

  const draftLotSize = currentLot.data === undefined ? undefined : (inputLot?.lotSize ?? null);
  const draftLotId = lot?.lotId ?? null;
  useEffect(() => {
    if (entry.workerNo === null || entry.workOrderId === null) return;
    if (draftLotSize === undefined || outputPhase !== 'idle') return;
    if (inputLotKeyRef.current !== inputLotKey) return;
    const planned = draftLotSize === null ? '' : String(draftLotSize);
    const isTouched =
      actualQty !== planned ||
      defectRows.some((row) => row.qty !== '') ||
      restoredRejections.length > 0;
    keepInputDraft(
      entry.workerNo,
      entry.workOrderId,
      isTouched ? { lotId: draftLotId, goodQty: actualQty, defectRows, restoredRejections } : null,
    );
  }, [
    entry.workerNo,
    entry.workOrderId,
    draftLotSize,
    draftLotId,
    inputLotKey,
    outputPhase,
    actualQty,
    defectRows,
    restoredRejections,
  ]);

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
  const isResultPending =
    inputLot !== null &&
    (inputLot.lotId === null
      ? entry.workOrderId !== null && outbox.isPendingForNewLot(entry.workOrderId)
      : outbox.isPendingForLot(inputLot.lotId));
  const lotExcess = lotExcessQty(parsedQty, inputLot?.lotSize);
  const isQuantityLocked =
    inputLot === null || outputPhase !== 'idle' || hasAppliedResult || isResultPending;
  const canOutput =
    inputLot !== null &&
    parsedQty !== null &&
    parsedQty > 0 &&
    lotExcess === null &&
    !isCarriedUnknown &&
    !isBelowCarried &&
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
    !isResultPending &&
    inputIssue === null &&
    !hasAppliedResult &&
    !isNotStarted;

  const canResize =
    !isQuantityLocked &&
    !isCheckingOver &&
    !isCarriedUnknown &&
    outbox.isOnline &&
    entry.workerNo !== null &&
    gates.input === 'allowed' &&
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
  // 저장 전 확인을 기다리는 동안도 잠근다 — 확인한 수량과 저장할 수량이 갈리면 자재 · 반제품 확인이 헛돈다(#2681).
  const areDefectsLocked = outputPhase !== 'idle' || entry.workOrderId === null || isCheckingOver;

  const queueDefectsOnly = (): void => {
    const uomId = lot?.uomId ?? workOrder.data?.uomId;
    if (!canSaveDefectsOnly || entry.workerNo === null || entry.workOrderId === null) return;
    if (uomId === undefined) return;

    outbox.enqueue(
      entry.workerNo,
      withOriginalWorkTime(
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
        retriedResults,
      ),
      { replaces: retriedResults.map((one) => one.idempotencyKey) },
    );
    setRestoredRejections([]);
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
      const material = materialShortageOf(check);
      if (shortage !== null) setWipShortage(shortage);
      else if (material !== null) setMaterialShortage(material);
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
    if (!canOutput || inputLot === null || addedQty === null || entry.workOrderId === null) return;
    if (entry.workerNo === null) return;

    setOutputPhase('queued');
    setReissueLotId(isReopenedLot ? inputLot.lotId : null);
    setIsScanBack(false);
    const sentRows = filledDefectRows.map((row) => ({
      label: defectLabelOf(defectMajors, row.defectCodeId) ?? '',
      qty: row.qty,
    }));
    setSentDefects(sentRows);
    if (inputLot.lotId !== null) rememberSentDefects(inputLot.lotId, sentRows);
    const sentKey = outbox.enqueue(
      entry.workerNo,
      withOriginalWorkTime(
        buildSaveBody({
          workOrderId: entry.workOrderId,
          lotId: inputLot.lotId,
          makesLot: inputLot.lotId === null,
          uomId: inputLot.uomId,
          goodQty: addedQty,
          draft: { goodQty: actualQty, remarks: '' },
          occurredAt: new Date().toISOString(),
          defects: defectInputs,
          session: openSession.session,
        }),
        retriedResults,
      ),
      {
        enteredGoodQty: actualQty,
        replaces: retriedResults.map((one) => one.idempotencyKey),
      },
    );
    setRestoredRejections([]);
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
    if (!canOutput || isCheckingOver || addedQty === null || entry.workOrderId === null) return;
    if (!outbox.isOnline) {
      queueOutput();
      return;
    }

    setIsCheckingOver(true);
    void Promise.all([
      checkOverOrder({
        workOrderId: entry.workOrderId,
        goodQty: addedQty,
        defectQty: sumDefectQty(defectInputs),
      }),
      canRefillLot ? lotIssues.refetch() : null,
    ]).then(([check]) => {
      setIsCheckingOver(false);
      const shortage = wipShortageOf(check);
      const material = materialShortageOf(check);
      if (shortage !== null) setWipShortage(shortage);
      else if (material !== null) setMaterialShortage(material);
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
    const issues =
      lotPrintIssues.length > 0 ? lotPrintIssues : currentIssue === null ? [] : [currentIssue];

    void printLotLabels(issues, isLotLabelPrinted.current ? 'reprint' : 'run');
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
    inputLot === null
      ? null
      : outputPhase === 'idle' && inputIssue === null && !hasAppliedResult && !isResultPending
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
        return {
          tone: 'error',
          text:
            rejection !== null && lotIssue.error === null
              ? t.flow.output.issueMissing
              : t.flow.output.issueFailed,
        };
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
    (inputLot === null || (isPlanAchieved && step === 'input'));
  const closeBlock =
    workOrder.data === undefined
      ? null
      : closeBlockedReason({
          workOrderId: workOrder.data.workOrderId,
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
      const outputReason = inputLot !== null && !canOutput ? inputStepText(false) : null;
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

  const workState =
    openSession.isLoaded && workOrder.data !== undefined
      ? popWorkStateOf(openSession.shown, workOrder.data.statusCode)
      : null;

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
    isOverrun && !isQuantityLocked && lotExcess === null && addedQty !== null && remaining !== null;
  const uomLabel = uom.labelOf(lot?.uomId ?? workOrder.data?.uomId) ?? '';
  const openRoundCount = roundRows.filter(isOpenRound).length;
  const openRoundCountAt = (lotSize: number): number =>
    withPlannedRounds(resizeOpenRounds(roundSummary?.rows ?? [], lotSize), lotSize).filter(
      isOpenRound,
    ).length;
  const qtyOrDash = (qty: number | null): string => (qty === null ? '-' : formatQty(qty));
  const roundGoodText = (carried: number, own: number | null): string => {
    if (carried <= 0) return qtyOrDash(own);
    if (own === null || own === 0) return `(${formatQty(carried)})`;

    return `(${formatQty(carried)}) + ${formatQty(own)}`;
  };
  const roundStateTone = {
    done: 'ok',
    current: 'info',
    waiting: 'idle',
    voided: 'warn',
  } as const;
  const withUnit = (qty: number): string => `${formatQty(qty)} ${uomLabel}`.trim();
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
        canInputResult={gates.input === 'allowed'}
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
      if (total - (carriedLots.byId.get(lotId)?.carriedQty ?? 0) <= 0) {
        reopenLot(lotId);
        return;
      }
      setActualQty(String(total));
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
        canMakeLot={currentLot.data === null && lotSizeOf(workOrder.data) !== null}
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
        <PuIcon name="print" />
        {step === 'scan' ? t.flow.output.issue : t.flow.output.saveAndIssue}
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
          <PuButton disabled={isOutputRunning} onClick={() => goBackToInput()}>
            {t.flow.work.toGood}
          </PuButton>
          {outputButton(variant)}
        </>
      );
    }
    return outputButton(variant);
  };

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
    inputLot === null &&
    !isCompletedLotsLoading &&
    !areNoLotDefectsFolded;
  const isNoLotBody =
    inputLot === null &&
    entry.workOrderId !== null &&
    !isWorkOrderClosed &&
    !isLotLoading &&
    !isCompletedLotsLoading;
  const canAddLot = isNoLotBody && isPlanAchieved && lotSizeOf(workOrder.data) !== null;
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
  const padTitle =
    padTarget === null || padLabel === null
      ? t.flow.keypad.title
      : padTarget === 'good'
        ? padLabel
        : t.flow.defects.padTitle(
            defectNameParts(defectMajors, padTarget.defectCodeId).minor ?? padLabel,
          );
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
  const addableMajors = withoutDefectCodes(defectMajors, shownDefectIds);
  const defectTotal = defectInputs.reduce((sum, input) => sum + input.qty, 0);

  const defectHeading = (
    <div className="pr-sub">
      <h3>{t.flow.defects.title}</h3>
      {defectTotal > 0 && <b className="pr-dtotal">{withUnit(defectTotal)}</b>}
      {workOrderDefectQty !== null && (
        <span className="pr-dcum">{t.flow.defects.cumulative(withUnit(workOrderDefectQty))}</span>
      )}
      <div className="pr-dadd">
        <DefectTypeSelect
          label={t.flow.defects.type}
          majors={addableMajors}
          addLabel={t.flow.defects.add}
          disabled={areDefectsLocked || addableMajors.length === 0}
          describedBy={defectFallback !== null ? noProcessId : undefined}
          onChange={addDefectType}
        />
      </div>
    </div>
  );

  const defectSection = (
    <section className="pr-defects" aria-label={t.flow.defects.title}>
      {defectLines.length > 0 ? (
        <PuScrollList
          compact
          heading={defectHeading}
          label={t.flow.defects.title}
          revealKey={activeQty === 'good' ? null : activeQty}
        >
          <ul className="pr-dgrid">
            {defectLines.map((row) => {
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
                  data-scroll-row={row.key}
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
                  <PuBigQty
                    size="row"
                    aria-label={`${name} ${t.flow.defects.qty}`}
                    value={row.qty}
                    disabled={areDefectsLocked}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    unit={uomLabel}
                    target={isTarget}
                    need={check !== undefined && row.qty !== '' && check.qtyInvalid}
                    onFocus={() => setActiveQty(row.key)}
                    onChange={(event) => setDefectQty(row, quantityInput(event.target.value))}
                  />
                </li>
              );
            })}
          </ul>
        </PuScrollList>
      ) : (
        <>
          {defectHeading}
          {defectCodes.data !== undefined && <PuEmpty icon="list" title={t.flow.defects.empty} />}
        </>
      )}
      {defectFallback !== null && (
        <PuNote tone="warn" id={noProcessId}>
          {defectFallback === 'noProcess' ? t.flow.defects.noProcess : t.flow.defects.unlinked}
        </PuNote>
      )}
      {defectCodes.isError && <PuNote tone="bad">{t.flow.defects.loadFailed}</PuNote>}
      {defectNotice !== null && (
        <PuNote live>
          {defectNotice === 'saved' ? t.flow.defects.saved : t.flow.defects.queued}
        </PuNote>
      )}
    </section>
  );

  const goBackToInput = (): void => {
    if (lot !== null && lot.lotId === scanOnlyLotId) {
      setScanOnlyLotId(null);
      setOutputPhase('idle');
      return;
    }
    setIsScanBack(true);
  };

  const flow =
    step === null || isWorkOrderClosed ? null : (
      <PuFlow
        label={t.flow.work.stepsLabel}
        current={isScanView ? 1 : 0}
        steps={[
          {
            label: t.flow.work.steps.input,
            done: isScanStep,
            onGo: isScanView ? goBackToInput : undefined,
          },
          {
            label: t.flow.work.steps.scan,
            done: outputPhase === 'completed',
            onGo:
              refillQty === null || lot === null ? undefined : () => setScanOnlyLotId(lot.lotId),
          },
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

  const unsavedGoodQty =
    rejection === null
      ? 0
      : (outbox.rejected.find((one) => one.idempotencyKey === rejection.idempotencyKey)?.body
          .goodQty ?? 0);
  const rejectionNote = rejection !== null && (
    <PuNote tone="bad">
      <b>{t.save.failTitle}</b> {rejectionText(rejection.reason)}
      {isScanView && unsavedGoodQty > 0 && (
        <> {t.save.unsavedGood(formatQty(unsavedGoodQty), uomLabel)}</>
      )}
    </PuNote>
  );

  const areResultsDone =
    currentLot.data !== undefined && (isPlanAchieved || (inputLot === null && isWorkFinished));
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

  const lotStep = (label: string): string =>
    inputLot === null || currentRound === null
      ? label
      : t.flow.work.lotStep(currentRound.round, label);
  const inputTitle = lotStep(t.flow.work.inputTitle);
  const stepTitle = workerEntry.isMissing
    ? t.flow.work.inputTitle
    : isScanView && !isWorkOrderClosed
      ? lotStep(t.flow.work.steps.scan)
      : isNoLotDefectMode
        ? t.flow.work.steps.defect
        : inputTitle;

  const enteredResult = inputLot !== null && outputPhase !== 'idle' && parsedQty !== null && (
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
  );
  const correctionNote = lot !== null && correctionReread?.lotId === lot.lotId && (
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
  );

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
          {statusNote}
          {rejectionNote}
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
    if (inputLot === null || isWorkOrderClosed) {
      return (
        <>
          {statusNote}
          {rejectionNote}
          {isWorkOrderClosed ? (
            <PuNote>{t.flow.work.closed}</PuNote>
          ) : entry.workOrderId !== null && currentLot.data === null && !currentLot.isError ? (
            <PuNote>
              {isPlanAchieved
                ? canAddLot
                  ? t.flow.work.planReachedAddLot
                  : t.flow.work.planReachedNoLot
                : isWorkFinished
                  ? t.flow.work.finishedNoLot
                  : t.flow.work.noLot}
            </PuNote>
          ) : null}
          {sessionNote}
          {showsDefectsWithoutLot && defectSection}
          {(showsDefectOpenButton || canAddLot) && (
            <div className="pr-no-lot-actions">
              {canAddLot && (
                <PuButton onClick={() => setExtraLotWorkOrderId(entry.workOrderId)}>
                  {t.flow.work.addLot}
                </PuButton>
              )}
              {showsDefectOpenButton && (
                <PuButton onClick={() => setDefectOpenWorkOrderId(entry.workOrderId)}>
                  {t.flow.defects.saveOnly}
                </PuButton>
              )}
            </div>
          )}
        </>
      );
    }
    return (
      <>
        {statusNote}
        {rejectionNote}
        {refillQty !== null &&
          lotExcess === null &&
          addedQty !== null &&
          addedQty > 0 &&
          parsedQty !== null && (
            <PuNote tone="warn">
              {t.flow.carried.refill(withUnit(refillQty), withUnit(addedQty), withUnit(parsedQty))}
            </PuNote>
          )}
        {isPlanAchieved && <PuNote>{t.flow.work.planReached}</PuNote>}
        {showsOverrunNote && remaining !== null && addedQty !== null && (
          <PuNote>
            {remaining > 0
              ? t.overrun.notice(withUnit(addedQty - remaining), withUnit(remaining))
              : t.overrun.noticeNoRemaining}
          </PuNote>
        )}
        {lotExcess !== null && !isQuantityLocked && (
          <PuNote tone="bad">
            {t.overrun.lotExcess(withUnit(lotExcess), withUnit(inputLot.lotSize))}
          </PuNote>
        )}
        <div className="pr-good">
          <div className="pr-sub">
            <label htmlFor={actualQtyId}>{t.flow.quantity.actual}</label>
            <span className="pr-plan">
              {t.flow.quantity.planned(withUnit(inputLot.lotSize))}
              {!isQuantityLocked && (
                <PuButton
                  size="sm"
                  disabled={!canResize}
                  aria-label={t.flow.lotResize.title}
                  onClick={() => setIsResizing(true)}
                >
                  {t.flow.lotResize.open}
                </PuButton>
              )}
            </span>
          </div>
          <div className="pr-main-qty">
            <PuBigQty
              size="main"
              id={actualQtyId}
              value={actualQty}
              disabled={isQuantityLocked || isCheckingOver}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              unit={uomLabel}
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
            {carriedQty > 0 && addedQty !== null && addedQty > 0 && (
              <span className="pr-qty-split">{roundGoodText(carriedQty, addedQty)}</span>
            )}
          </div>
        </div>
        {showsQtyInvalid && <PuNote tone="bad">{t.flow.quantity.invalid}</PuNote>}
        {isBelowCarried && !isQuantityLocked && (
          <PuNote tone="bad">
            {refillQty === null
              ? t.flow.carried.belowCarried(withUnit(carriedQty))
              : t.flow.carried.belowRefill(withUnit(refillQty))}
          </PuNote>
        )}
        {isCarriedUnknown &&
          (carriedLots.isError ? (
            <PuNote
              tone="bad"
              action={
                <PuButton size="sm" onClick={carriedLots.retry}>
                  {t.flow.retry}
                </PuButton>
              }
            >
              {t.flow.carried.loadFailed}
            </PuNote>
          ) : (
            <PuNote>{t.flow.carried.loading}</PuNote>
          ))}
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
          <PuActionBar
            lead={
              leadRetry ??
              (!isWorkOrderClosed && openRoundCount > 0 ? (
                <span className="pu-lead">{t.flow.rounds.left(openRoundCount)}</span>
              ) : undefined)
            }
            label={messages.screenPatterns.actionBar.region}
          >
            {isWorkOrderClosed ? null : (
              <>
                {cancelStartAction}
                {correctionAction}
                {canCloseEarly && closeAction('outlined')}
                {isCloseMode
                  ? (inputLot !== null || isDefectOnly) && stepButtons('outlined')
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

        <div className="pu-cols pr-cols">
          <PuSection label={t.flow.rounds.title} className="pr-lot" bodyClassName="pr-col-body">
            {entry.workOrderId === null ? (
              <PuEmpty
                icon="list"
                title={t.flow.work.noWorkOrder}
                hint={t.flow.work.noWorkOrderHint}
              />
            ) : (
              <>
                {workOrder.isError && !isWorkOrderClosed && (
                  <LoadErrorBanner
                    error={workOrder.error}
                    onRetry={() => void workOrder.refetch()}
                  />
                )}

                {workOrder.data !== undefined && workOrderGoodQty !== null && (
                  <div className="pr-progress">
                    <div className="pr-progress-head">
                      <div className="pr-left">
                        <span className="pr-left-label">
                          {t.flow.work.goodOfPlan}
                          {workState?.kind === 'stopped' && <PopWorkStateValue state={workState} />}
                          {isPlanAchieved && (
                            <PuChip tone={overAchievedQty === null ? 'ok' : 'warn'}>
                              {overAchievedQty === null
                                ? t.overrun.achieved
                                : t.overrun.achievedOver(withUnit(overAchievedQty))}
                            </PuChip>
                          )}
                        </span>
                        <b>
                          {formatQty(workOrderGoodQty)}
                          <small>
                            {`/ ${formatQty(workOrder.data.orderQty)} ${uom.labelOf(workOrder.data.uomId) ?? ''}`.trim()}
                          </small>
                        </b>
                      </div>
                      {workOrderDefectQty !== null && (
                        <dl className="pr-sums">
                          <dt>{t.flow.defects.title}</dt>
                          <dd>{withUnit(workOrderDefectQty)}</dd>
                        </dl>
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
                {workOrderLots.isError ? (
                  <PuNote tone="bad">{t.flow.rounds.loadFailed}</PuNote>
                ) : roundSummary === null ? null : roundRows.length === 0 ? (
                  <PuEmpty icon="box" title={t.flow.rounds.empty} />
                ) : (
                  <PuScrollList
                    compact
                    label={t.flow.rounds.title}
                    className="table pr-rounds"
                    revealKey={currentRound?.round ?? null}
                    heading={
                      <div className="pr-rounds-head">
                        <h2>{t.flow.rounds.title}</h2>
                        <span>
                          {t.flow.rounds.progress(roundSummary.doneCount, roundRows.length)}
                        </span>
                      </div>
                    }
                  >
                    <table className="pu-table lg pr-round-table" aria-label={t.flow.rounds.title}>
                      <RoundCols isWide={carriedLots.byId.size > 0} />
                      <thead>
                        <tr>
                          <th scope="col" data-align="center">
                            {t.flow.rounds.round}
                          </th>
                          <th scope="col" data-align="center">
                            {t.flow.rounds.planned}
                          </th>
                          <th scope="col" data-align="center">
                            {t.flow.rounds.good}
                          </th>
                          <th scope="col" data-align="center">
                            {t.flow.rounds.defect}
                          </th>
                          <th scope="col" data-align="center">
                            {t.flow.rounds.state}
                          </th>
                          <th scope="col" data-align="center">
                            {t.flow.rounds.enteredAt}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {roundRows.map((row) => (
                          <tr
                            key={row.round}
                            data-scroll-row={row.round}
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
                              {row.state === 'waiting'
                                ? '-'
                                : roundGoodText(row.carriedQty, row.goodQty)}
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
                                {t.flow.rounds.states[row.state]}
                              </PuChip>
                            </td>
                            <td className="mid pr-round-at" data-align="center">
                              {formatPlantShortDateTime(row.enteredAt) ?? '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      {roundSummary.unassignedDefectQty !== null &&
                        roundSummary.unassignedDefectQty > 0 && (
                          <tfoot>
                            <tr>
                              <th colSpan={3} scope="row">
                                {t.flow.rounds.unassigned}
                              </th>
                              <td className="num pr-bad" data-align="end">
                                {formatQty(roundSummary.unassignedDefectQty)}
                              </td>
                              <td colSpan={2} />
                            </tr>
                          </tfoot>
                        )}
                    </table>
                  </PuScrollList>
                )}
              </>
            )}
          </PuSection>

          <PuSection
            title={stepTitle}
            meta={flow ?? undefined}
            className="pr-step"
            labelId={stepTitleId}
            bodyClassName="pr-col-body"
          >
            {resultOnlyNote}
            {correctionNote}
            {stepBody}
            {enteredResult}
          </PuSection>

          <PuSection title={padTitle} labelId={keypadTitleId} className="pu-pad">
            <PuBigQty
              aria-hidden
              tabIndex={-1}
              {...puPadInputProps({ onKey: pressKey, onClearAll: clearPad, disabled: padLocked })}
              disabled={padTarget === null || padLocked}
              target={padTarget !== null}
              value={padTarget === null ? '' : padTarget === 'good' ? actualQty : padTarget.qty}
              placeholder="0"
              unit={uomLabel}
            />
            <PuKeypad
              targetLabel={padLabel}
              showTarget={false}
              decimal={padDecimal}
              disabled={padLocked}
              onKey={pressKey}
              onClearAll={clearPad}
            />
          </PuSection>
        </div>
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

      {materialShortage !== null && (
        <MaterialShortageNotice
          items={materialShortage.items}
          byInput={materialShortage.byInput}
          onClose={() => setMaterialShortage(null)}
          {...(canGoMaterialInput
            ? {
                onGoInput: () => {
                  setMaterialShortage(null);
                  void navigate(materialInputUrl);
                },
              }
            : {})}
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

      {isResizing &&
        inputLot !== null &&
        currentRound !== null &&
        entry.workOrderId !== null &&
        entry.workerNo !== null && (
          <LotResizeDialog
            workOrderId={entry.workOrderId}
            workerNo={entry.workerNo}
            currentLotId={inputLot.lotId}
            lotSize={inputLot.lotSize}
            filledQty={carriedQty}
            suggestedQty={lotExcess === null ? null : parsedQty}
            uomLabel={uomLabel}
            decimal={padDecimal}
            round={currentRound.round}
            openCount={openRoundCount}
            openCountAt={openRoundCountAt}
            onResized={(lotSize) => {
              setIsResizing(false);
              if (actualQtyIsPrefill) setActualQty(String(lotSize));
            }}
            onCancel={() => setIsResizing(false)}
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
