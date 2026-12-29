import { isForbidden } from '@omf-mes/api-client';
import { messages, named } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { josa } from '../../patterns/josa';
import { describeLoadError } from '../../patterns/load-error-banner';
import { issuedLotUnitOf } from '../../patterns/lot-unit';
import { PopHeader } from '../../patterns/pop-header';
import { PRODUCTION_TAB_PATHS, popWorkStepKeys } from '../../patterns/pop-production-tabs';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  popGateProcessId,
  usePopProcessGate,
  usePopWorkOrder,
  popWorkOrderKeys,
  usePopWorkOrderProcess,
} from '../../patterns/pop-process-gate';
import { PopMissedScans } from '../../patterns/pop-missed-scans';
import { ScanTimeoutError } from '../../patterns/pop-scan-timeout';
import { shouldRecheckWorkOrder } from '../../patterns/pop-work-order-cancel-watch';
import {
  PuActionBar,
  PuButton,
  PuEmpty,
  PuNote,
  PuScreen,
  PuSection,
  puToast,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { usePopWorkerEntry } from '../../patterns/pop-worker-entry';
import { toApiError } from '../../patterns/request';
import { useWorkerSession } from '../../patterns/worker-session';

import { confirmBlockReason, inputScanModeOf, remainingText } from './block-reason';
import { useFourMChangeTypeLabels, useLotStatusLabels } from './lot-status-labels';
import { InputTable, type InputEntry } from './input-table';
import {
  RECEIPT_STATUS_LABEL,
  RECEIPT_STATUS_TONE,
  timeOf,
  toMaterialRows,
  wipBasisText,
  type InputRecordView,
  type MaterialRow,
} from './material-rows';
import { MoldSection } from './mold-section';
import { NeedTable } from './need-table';
import { toNeedRows } from './needs';
import { qtyDisplay } from './qty-display';
import { IssuedLotsBlock } from './issued-lots';
import {
  materialInputScanKeys,
  useInProcessLeft,
  useInputCheck,
  useInboundGroups,
  useIssuedLots,
  useItemRequirements,
  usePendingIssues,
  useReceiptLines,
  useRecordedConsumptions,
  useRecordedLotLabels,
  useWipCandidates,
  type IssuedLotsView,
  type RecordedItem,
} from './queries';
import { CancelInputDialog } from './cancel-input-dialog';
import { QtySection } from './qty-editor';
import { describeRecordError } from './record-error';
import { useReferenceLabels } from './reference-labels';
import {
  applyScan,
  EMPTY_SCAN_DRAFT,
  isShotCountExceeded,
  needsMoldScan,
  type ScanDraft,
  type ScannedMaterial,
  type InputPath,
  type ScanOutcome,
  type StockLeft,
} from './scan';
import { ScanField, type ScanOutcomeView } from './scan-field';
import { useScanLookup } from './scan-queries';
import {
  dropQty,
  EMPTY_QTY_DRAFTS,
  readQty,
  validateQty,
  exceedsDecimalScale,
  qtyText,
  writeQty,
  type QtyDrafts,
} from './input-qty';
import { toMaterialConsumption } from './post-request';
import { readWorkOrderId } from './screen-params';
import { appendToStoredOutbox, useOutbox, type OutboxRejection } from './outbox';
import {
  newPendingId,
  readPendingInputs,
  removePendingInput,
  savePendingInput,
  toPendingBody,
  type PendingInput,
} from './pending-input';
import { SEND_TIMING } from './send-timing';
import { WipPickDialog } from './wip-pick-dialog';
import { useConfirmSessionMold, useOpenWorkSession } from './session';
import { isEmergencyTypeCode } from './work-order-type';
import './uniform.css';

const t = messages.materialInputScan;

const DASH = '—';

const wipSourceLabel = (source: { operationSeq: number; processName: string }): string =>
  `${String(source.operationSeq)} ${source.processName}`.trim();

const QTY_FORMAT = new Intl.NumberFormat('ko-KR');

const describeOutcome = (
  outcome: ScanOutcome,
  describeStatus: (code: string) => string,
  itemOfLotNo: (lotNo: string) => string,
): ScanOutcomeView => {
  switch (outcome.kind) {
    case 'material':
      return {
        tone: 'success',
        text: t.scan.outcomes.material(josa(itemOfLotNo(outcome.material.lotNo), '을/를')),
      };
    case 'mold':
      return {
        tone: 'success',
        text: t.scan.outcomes.mold(josa(outcome.mold.moldName || outcome.mold.moldCode, '을/를')),
      };
    case 'duplicate':
      return {
        tone: 'warning',
        text: t.scan.outcomes.duplicate(josa(itemOfLotNo(outcome.lotNo), '은/는')),
      };
    case 'blocked-status': {
      const statusName = describeStatus(outcome.statusCode).trim();

      return {
        tone: 'error',
        text:
          statusName === ''
            ? t.scan.outcomes.blockedStatusUnknown(itemOfLotNo(outcome.lotNo))
            : t.scan.outcomes.blockedStatus(josa(itemOfLotNo(outcome.lotNo), '은/는'), statusName),
      };
    }
    case 'blocked-lifecycle':
      return {
        tone: 'error',
        text:
          outcome.lifecycle === 'WAITING' ? t.scan.outcomes.waitingLot : t.scan.outcomes.voidedLot,
      };
    case 'material-scan-off':
      return {
        tone: 'error',
        text: t.inputScanOff.materialRejected(josa(outcome.lotNo, '은/는')),
      };
    case 'rejected':
      return {
        tone: 'error',
        text: t.scan.outcomes.rejected(
          outcome.reason ?? t.scan.outcomes.rejectedUnknown,
          outcome.lotNo,
        ),
      };
    case 'ambiguous':
      return { tone: 'warning', text: t.scan.outcomes.ambiguous(outcome.count) };
    case 'not-found':
      return { tone: 'error', text: t.scan.outcomes.notFound(outcome.code) };
  }
};

type ManualReason = 'unknown' | 'none' | 'unit' | 'wipUnknown';

const manualReasonText = (reason: ManualReason): string =>
  reason === 'wipUnknown' ? t.wip.unknown : t.scanned.manualReasons[reason];

interface LocalRecord {
  lotId: number;
  qty: number;
  uomId: number;
  occurredAt: string;
}

interface QueuedScan {
  code: string;
  inputPath?: InputPath;
  inProcessQty?: number;
}

const MISSED_KINDS: readonly ScanOutcome['kind'][] = [
  'blocked-status',
  'blocked-lifecycle',
  'material-scan-off',
  'rejected',
  'ambiguous',
  'not-found',
];

export const MaterialInputScanScreen = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const workOrderId = readWorkOrderId(searchParams);
  const identity = usePopIdentity();
  const { terminalId, processes, equipment } = identity;
  const workerSession = useWorkerSession();
  const workerNo = identity.workerNo ?? workerSession?.worker.workerNo ?? null;
  const workerEntry = usePopWorkerEntry(workerNo, () => {
    setScanFocusRequest((prev) => prev + 1);
  });
  const isWorkerMissing = workerEntry.isMissing;
  const openWorkerDialog = workerEntry.open;

  const titleId = useId();
  const remainingId = useId();

  const receipt = useReceiptLines(workOrderId);
  const workOrder = usePopWorkOrder(workOrderId).data;
  const isEmergency = isEmergencyTypeCode(workOrder?.workOrderTypeCode ?? undefined);

  const [draft, setDraft] = useState<ScanDraft>(EMPTY_SCAN_DRAFT);
  const scan = useScanLookup();
  const clearOutcome = (): void => {
    if (!scan.isPending) scan.reset();
  };
  const [scanQueue, setScanQueue] = useState<readonly QueuedScan[]>([]);
  const [missedCodes, setMissedCodes] = useState<readonly string[]>([]);
  const markMissed = (codes: readonly string[]): void => {
    setMissedCodes((prev) => [...new Set([...prev, ...codes])]);
  };
  const enqueueScan = (next: QueuedScan): void => {
    setMissedCodes((prev) => prev.filter((code) => code !== next.code));
    if (scan.isPending && scan.variables.code === next.code) return;
    setScanQueue((prev) => (prev.some((one) => one.code === next.code) ? prev : [...prev, next]));
  };
  const statusLabels = useLotStatusLabels();
  const describeFourMType = useFourMChangeTypeLabels();
  const workOrderProcess = usePopWorkOrderProcess(workOrderId);
  const gate = usePopProcessGate({
    terminalId,
    processId: popGateProcessId(workOrderProcess.processId, processes),
    workOrder: workOrderProcess,
    flag: 'canInputMaterial',
  });
  const resultGate = usePopProcessGate({
    terminalId,
    processId: popGateProcessId(workOrderProcess.processId, processes),
    workOrder: workOrderProcess,
    flag: 'canInputResult',
  });
  const [cancelLotId, setCancelLotId] = useState<number | null>(null);
  const [cancelledIds, setCancelledIds] = useState<readonly number[]>([]);
  const scanMode = inputScanModeOf(gate, workOrder);
  const isIssuedLotsShown =
    gate.verdict === 'allowed' && scanMode === 'on' && workOrder?.materialInputManaged !== false;
  const issuedLots = useIssuedLots(workOrderId, isIssuedLotsShown);
  const pendingIssues = usePendingIssues(workOrderId, isIssuedLotsShown);
  const requirements = useItemRequirements(workOrderId, isIssuedLotsShown);
  const inboundGroups = useInboundGroups(workOrderId, isIssuedLotsShown);
  const isWipOnly = scanMode === 'wipOnly';
  const [isWipPickOpen, setWipPickOpen] = useState(false);
  const { workSessionId, isNotStarted, isMoldConfirmed } = useOpenWorkSession(workOrderId);
  const confirmSessionMold = useConfirmSessionMold();

  const [qtyDrafts, setQtyDrafts] = useState<QtyDrafts>(EMPTY_QTY_DRAFTS);
  const outbox = useOutbox();
  const [localRecords, setLocalRecords] = useState<readonly LocalRecord[]>([]);
  const [armedLotIds, setArmedLotIds] = useState<readonly number[]>([]);
  const arm = (lotId: number): void => {
    setArmedLotIds((prev) => (prev.includes(lotId) ? prev : [...prev, lotId]));
  };
  const disarm = (lotId: number): void => {
    setArmedLotIds((prev) => prev.filter((one) => one !== lotId));
  };
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const [scanFocusRequest, setScanFocusRequest] = useState(0);

  const [pendingInput, setPendingInput] = useState<PendingInput | null>(null);
  const [lastInputLotId, setLastInputLotId] = useState<number | null>(null);
  const autoLotId = pendingInput?.material.lotId ?? null;
  const [manualReasons, setManualReasons] = useState<Readonly<Record<number, ManualReason>>>({});

  const [toastOutcome, setToastOutcome] = useState<ScanOutcome | null>(null);

  const recorded = useRecordedConsumptions(workOrderId);
  const queryClient = useQueryClient();

  const prefillQty = (lotId: number, left: number | null): void => {
    setQtyDrafts((prev) => writeQty(prev, lotId, left !== null && left > 0 ? qtyText(left) : ''));
  };

  const startScan = ({ code, inputPath, inProcessQty }: QueuedScan): boolean => {
    if (!flushAuto()) return false;
    scan.mutate(
      {
        draft,
        code,
        materialScanOff: isWipOnly,
        checkInput,
        inProcessLeftOf,
        ...(inputPath === undefined ? {} : { inputPath }),
        ...(inProcessQty === undefined ? {} : { inProcessQty }),
      },
      {
        onError: () => {
          markMissed([code, ...live.current.scanQueue.map((one) => one.code)]);
          setScanQueue([]);
        },
        onSuccess: (outcome) => {
          if (MISSED_KINDS.includes(outcome.kind) && live.current.scanQueue.length > 0)
            markMissed([code]);
          if (outcome.kind === 'material' || outcome.kind === 'mold') setToastOutcome(outcome);
          setDraft((prev) => applyScan(prev, outcome));
          if (
            outcome.kind === 'mold' &&
            workOrderId !== null &&
            workSessionId !== null &&
            workerNo !== null &&
            workOrder?.plannedMoldId === outcome.mold.moldId
          ) {
            confirmSessionMold.mutate({
              workOrderId,
              workSessionId,
              moldId: outcome.mold.moldId,
              workerNo,
            });
          }
          if (outcome.kind === 'material') {
            setSelectedLotId(outcome.material.lotId);
            const reason = live.current.beginInput(outcome.material);
            if (reason === 'unknown') refreshIssuedLots();
          }
          if (outcome.kind === 'duplicate') {
            const scanned = draft.materials.find((material) => material.lotNo === outcome.lotNo);
            if (scanned !== undefined) {
              setSelectedLotId(scanned.lotId);
              if (!live.current.armedLotIds.includes(scanned.lotId)) {
                live.current.beginInput(scanned);
              } else if (isAwaitingIssuedQty(scanned.lotId)) {
                refreshIssuedLots();
              }
            }
          }
        },
      },
    );
    return true;
  };

  const dropMaterial = (lotId: number): void => {
    setDraft((prev) => ({
      ...prev,
      materials: prev.materials.filter((material) => material.lotId !== lotId),
    }));
    setQtyDrafts((prev) => dropQty(prev, lotId));
    disarm(lotId);
  };

  const removeMaterial = (lotId: number): void => {
    const removed = draft.materials.find((material) => material.lotId === lotId);
    if (removed !== undefined) {
      puToast(t.scanned.removed(itemNameOf(removed.lotId, removed.itemId)));
    }
    if (recordsOf(lotId).some((record) => record.state === 'sent')) {
      setQtyDrafts((prev) => dropQty(prev, lotId));
      disarm(lotId);
      return;
    }
    dropMaterial(lotId);
  };

  const canRecordNow =
    gate.verdict === 'allowed' && workerNo !== null && workOrderId !== null && !isNotStarted;

  const beginInput = (material: ScannedMaterial): ManualReason | null => {
    const { lotId, uomId } = material;
    const line = receipt.lines.find((candidate) => candidate.lotId === lotId);
    const stock = material.wip ?? material.inProcess ?? null;
    const left = stock === null ? remainingQtyOf(material) : wipLeftOf(lotId, stock);
    const reason: ManualReason | null =
      stock !== null
        ? left === null
          ? 'wipUnknown'
          : left <= 0
            ? 'none'
            : null
        : line !== undefined && line.uomId !== uomId
          ? 'unit'
          : left === null
            ? 'unknown'
            : left <= 0
              ? 'none'
              : null;

    setManualReasons((prev) => {
      const { [lotId]: _old, ...rest } = prev;

      return reason === null ? rest : { ...rest, [lotId]: reason };
    });

    if (reason === 'none') {
      setQtyDrafts((prev) => dropQty(prev, lotId));
      disarm(lotId);

      return reason;
    }

    prefillQty(lotId, left);
    arm(lotId);

    if (reason === null && canRecordNow && workOrderId !== null && workerNo !== null) {
      const item: PendingInput = {
        id: newPendingId(),
        workOrderId,
        workerNo,
        workSessionId,
        material,
        qty: left === null ? '' : qtyText(left),
        scannedAt: new Date().toISOString(),
      };
      if (SEND_TIMING === 'immediate') {
        sendPending(item);
      } else {
        savePendingInput(item);
        setPendingInput(item);
      }
    }

    return reason;
  };

  const [retriedRejections, setRetriedRejections] = useState<readonly OutboxRejection[]>([]);

  const dismissRejectionsOf = (lotId: number): void => {
    setRetriedRejections((prev) => [
      ...prev,
      ...outbox.rejections.filter((rejection) => rejection.entry.body.lotId === lotId),
    ]);
  };

  const sendPending = (item: PendingInput): boolean => {
    if (gate.verdict !== 'allowed') return true;

    const lotId = item.material.lotId;
    const body = toPendingBody(item);
    if (body !== null && blockOverWipLeft(item.material, body.inputQty)) return false;
    removePendingInput(item.id);
    setPendingInput(null);
    if (body === null) return true;

    dismissRejectionsOf(lotId);
    outbox.enqueue(item.workerNo, body);
    awaitingToast.current.push({ lotId });
    setLocalRecords((prev) => [
      ...prev,
      { lotId, qty: body.inputQty, uomId: body.uomId, occurredAt: body.occurredAt },
    ]);
    setQtyDrafts((prev) => dropQty(prev, lotId));
    disarm(lotId);
    clearOutcome();
    return true;
  };

  const awaitingToast = useRef<{ lotId: number }[]>([]);
  const handledAccepted = useRef(0);
  useEffect(() => {
    if (outbox.accepted.length < handledAccepted.current) handledAccepted.current = 0;
    const fresh = outbox.accepted.slice(handledAccepted.current);
    handledAccepted.current = outbox.accepted.length;
    for (const recordedOne of fresh) {
      const index = awaitingToast.current.findIndex((one) => one.lotId === recordedOne.lotId);
      if (index < 0) continue;
      awaitingToast.current.splice(index, 1);
      const unit = labels.describeUom(recordedOne.uomId);
      puToast(
        t.scan.outcomes.recorded(
          itemNameOf(recordedOne.lotId, recordedOne.itemId),
          unit === '' ? String(recordedOne.inputQty) : `${String(recordedOne.inputQty)} ${unit}`,
        ),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 받아 준 기록이 늘 때만 본다
  }, [outbox.accepted]);

  const blockOverWipLeft = (material: ScannedMaterial, inputQty: number): boolean => {
    const wip = material.wip ?? null;
    if (wip === null) return false;
    const left = wipLeftOf(material.lotId, wip);
    if (left === null || inputQty <= left) return false;
    puToast(t.scan.outcomes.overWipLeft(qtyWithUnit(String(left), material.uomId)), 'bad');
    return true;
  };

  const live = useRef({ beginInput, armedLotIds, scanQueue });
  live.current = { beginInput, armedLotIds, scanQueue };

  const flushAuto = (): boolean => {
    if (pendingInput === null) return true;

    return sendPending({ ...pendingInput, qty: readQty(qtyDrafts, pendingInput.material.lotId) });
  };

  useEffect(() => {
    const [next] = scanQueue;
    if (next === undefined || scan.isPending) return;
    if (startScan(next)) {
      setScanQueue((prev) => prev.slice(1));
      return;
    }
    markMissed(scanQueue.map((one) => one.code));
    setScanQueue([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 대기 줄이나 조회 상태가 바뀔 때만 다음 스캔을 시작한다
  }, [scanQueue, scan.isPending]);

  const undoAuto = (): void => {
    if (pendingInput === null) return;

    const { lotId, itemId } = pendingInput.material;
    removePendingInput(pendingInput.id);
    setPendingInput(null);
    removeMaterial(lotId);
    puToast(t.scan.outcomes.undone(itemNameOf(lotId, itemId)));
  };

  const startExtraInput = (lotId: number): void => {
    setQtyDrafts((prev) => writeQty(prev, lotId, ''));
    arm(lotId);
  };

  const isAutoSendable = autoLotId !== null && validateQty(readQty(qtyDrafts, autoLotId)) === null;
  const pendingMaterials = draft.materials.filter(
    (material) =>
      armedLotIds.includes(material.lotId) && !(material.lotId === autoLotId && isAutoSendable),
  );

  const recordedLots = useRecordedLotLabels(
    [...recorded.byLot.keys()].filter(
      (lotId) =>
        !receipt.lines.some((line) => line.lotId === lotId) &&
        !draft.materials.some((material) => material.lotId === lotId),
    ),
  );
  const labels = useReferenceLabels([
    ...receipt.lines.map((line) => line.itemId),
    ...draft.materials.map((material) => material.itemId),
    ...recordedLots.map((lot) => lot.itemId),
  ]);
  const rows = toMaterialRows(receipt.lines, draft.materials, recordedLots);

  const editingRow =
    rows.find((row) => row.lotId === selectedLotId) ??
    rows.find((row) => row.lotId === pendingMaterials[0]?.lotId) ??
    null;

  const changeQty = (lotId: number, value: string): void => {
    setQtyDrafts((prev) => writeQty(prev, lotId, value));
    if (pendingInput !== null && pendingInput.material.lotId === lotId) {
      const next = { ...pendingInput, qty: value };
      savePendingInput(next);
      setPendingInput(next);
    }
  };

  const recordMaterial = (lotId: number): void => {
    if (workOrderId === null || workerNo === null) return;

    if (gate.verdict !== 'allowed') return;

    const material = draft.materials.find((candidate) => candidate.lotId === lotId);
    if (material === undefined) return;

    const body = toMaterialConsumption(workOrderId, material, qtyDrafts, new Date(), workSessionId);
    if (body === null) return;

    if (blockOverWipLeft(material, body.inputQty)) return;

    if (pendingInput !== null && pendingInput.material.lotId === lotId) {
      removePendingInput(pendingInput.id);
      setPendingInput(null);
    }

    dismissRejectionsOf(lotId);
    outbox.enqueue(workerNo, body);
    awaitingToast.current.push({ lotId });
    setLocalRecords((prev) => [
      ...prev,
      { lotId, qty: body.inputQty, uomId: body.uomId, occurredAt: body.occurredAt },
    ]);
    setQtyDrafts((prev) => dropQty(prev, lotId));
    disarm(lotId);
    clearOutcome();
    const next = pendingMaterials.find((candidate) => candidate.lotId !== lotId);
    if (next !== undefined) setSelectedLotId(next.lotId);
    setLastInputLotId(lotId);
    setScanFocusRequest((prev) => prev + 1);
  };

  useEffect(() => {
    if (workOrderId === null || outbox.accepted.length === 0) return;

    void queryClient.invalidateQueries({
      queryKey: materialInputScanKeys.consumptions(workOrderId),
    });
    void queryClient.invalidateQueries({
      queryKey: materialInputScanKeys.issuedLots(workOrderId),
    });
    void queryClient.invalidateQueries({ queryKey: popWorkStepKeys.issuedLots(workOrderId) });
    void queryClient.invalidateQueries({ queryKey: popWorkStepKeys.inputs(workOrderId) });
  }, [outbox.accepted.length, queryClient, workOrderId]);

  const handledRejections = useRef(0);
  useEffect(() => {
    if (outbox.rejections.length < handledRejections.current) handledRejections.current = 0;
    const fresh = outbox.rejections.slice(handledRejections.current);
    const rejected = fresh.map((one) => one.entry.body.lotId);
    handledRejections.current = outbox.rejections.length;
    if (rejected.length === 0) return;
    if (workOrderId !== null && fresh.some((one) => shouldRecheckWorkOrder(one.error))) {
      void queryClient.invalidateQueries({ queryKey: popWorkOrderKeys.detail(workOrderId) });
    }

    setDraft((prev) => ({
      ...prev,
      materials: prev.materials.filter((material) => !rejected.includes(material.lotId)),
    }));
    setArmedLotIds((prev) => prev.filter((lotId) => !rejected.includes(lotId)));
  }, [outbox.rejections, queryClient, workOrderId]);

  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;

    return () => {
      isMounted.current = false;
      globalThis.setTimeout(() => {
        if (isMounted.current) return;
        for (const item of readPendingInputs()) {
          const body = toPendingBody(item);
          removePendingInput(item.id);
          if (body !== null) appendToStoredOutbox(item.workerNo, body);
        }
      }, 0);
    };
  }, []);

  const leftoversHandled = useRef(false);
  useEffect(() => {
    if (leftoversHandled.current || workOrderId === null || workerNo === null) return;
    leftoversHandled.current = true;

    const stored = readPendingInputs();
    const restore = stored
      .filter((item) => item.workOrderId === workOrderId && item.workerNo === workerNo)
      .at(-1);
    let sentCount = 0;

    for (const item of stored) {
      if (item === restore) continue;
      removePendingInput(item.id);
      const body = toPendingBody(item);
      if (body === null) continue;
      outbox.enqueue(item.workerNo, body);
      sentCount += 1;
    }

    if (restore !== undefined) {
      const { material } = restore;
      setDraft((prev) =>
        prev.materials.some((one) => one.lotId === material.lotId)
          ? prev
          : { ...prev, materials: [...prev.materials, material] },
      );
      setQtyDrafts((prev) => writeQty(prev, material.lotId, restore.qty));
      arm(material.lotId);
      setSelectedLotId(material.lotId);
      setPendingInput(restore);
    }
    if (sentCount > 0) puToast(t.scan.outcomes.leftoversSent(sentCount));
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 화면이 열릴 때 한 번만 정리한다. */
  }, [workOrderId, workerNo]);

  const outcome = scan.data;

  useEffect(() => {
    if (toastOutcome === null) return undefined;
    const announce = (): void => {
      puToast(describeOutcome(toastOutcome, statusLabels.describe, itemOfLotNo).text);
      setToastOutcome(null);
    };
    const isNamed =
      toastOutcome.kind !== 'material' ||
      itemNameOf(toastOutcome.material.lotId, toastOutcome.material.itemId) !==
        String(toastOutcome.material.itemId);
    if (isNamed) {
      announce();
      return undefined;
    }
    const timer = globalThis.setTimeout(announce, 1500);

    return () => {
      globalThis.clearTimeout(timer);
    };
  });

  const outcomeView: ScanOutcomeView | null = scan.isError
    ? {
        tone: 'error',
        text: !outbox.isOnline
          ? t.scan.outcomes.offline
          : scan.error instanceof ScanTimeoutError
            ? messages.popUniform.scan.timedOut
            : t.scan.outcomes.failed,
      }
    : outcome === undefined
      ? null
      : describeOutcome(outcome, statusLabels.describe, itemOfLotNo);

  const earlierStock =
    outcome?.kind === 'material' && armedLotIds.includes(outcome.material.lotId)
      ? (outcome.earlierStock ?? null)
      : null;

  const blockReason = confirmBlockReason({
    gate,
    processFailureReason: workOrderProcess.failureReason,
    hasWorker: workerNo !== null,
    hasPending: pendingMaterials.length > 0,
    isNotStarted,
  });
  const scanOff = scanMode === 'off';
  const isAwaitingIssuedQty = (lotId: number): boolean =>
    manualReasons[lotId] === 'unknown' &&
    armedLotIds.includes(lotId) &&
    readQty(qtyDrafts, lotId) === '';
  const refreshIssuedLots = (): void => {
    if (issuedLots.isEnabled) void issuedLots.refetch();
  };
  useEffect(() => {
    if (issuedLots.data === undefined || selectedLotId === null || pendingInput !== null) return;
    if (!isAwaitingIssuedQty(selectedLotId)) return;
    const material = draft.materials.find((candidate) => candidate.lotId === selectedLotId);
    if (material !== undefined) live.current.beginInput(material);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 출고 LOT 목록이 새로 들어올 때만 다시 채운다
  }, [issuedLots.data]);
  const inProcessLeftOf = useInProcessLeft(workOrderId);
  const checkInput = useInputCheck(workOrderId);
  const issuedQtyOf = (lotId: number, uomId: number): number | null => {
    if (workOrderId === null) return null;
    const row = queryClient
      .getQueryData<IssuedLotsView>(materialInputScanKeys.issuedLots(workOrderId))
      ?.items?.find((one) => one.lotId === lotId);

    return row !== undefined && row.lotTypeCode === 'MATERIAL' && row.uomId === uomId
      ? row.remainingQty
      : null;
  };
  const sameMoment = (a: string, b: string): boolean => Date.parse(a) === Date.parse(b);
  const recordedQtyOf = (lotId: number): { qty: number; uomId: number } | null => {
    const server = recorded.byLot.get(lotId);
    let qty = server?.qty ?? 0;
    let uomId = server?.uomId;

    for (const local of localRecords) {
      if (local.lotId !== lotId) continue;
      const isRejected = outbox.rejections.some(
        (one) =>
          one.entry.body.lotId === lotId && sameMoment(one.entry.body.occurredAt, local.occurredAt),
      );
      if (isRejected) continue;
      const accepted = outbox.accepted.find(
        (one) => one.lotId === lotId && sameMoment(one.occurredAt, local.occurredAt),
      );
      const isInServer =
        accepted !== undefined &&
        (server?.consumptionIds.includes(accepted.materialConsumptionId) === true ||
          cancelledIds.includes(accepted.materialConsumptionId));
      if (isInServer) continue;
      qty += local.qty;
      uomId ??= local.uomId;
    }

    return qty > 0 && uomId !== undefined ? { qty, uomId } : null;
  };

  const recordsOf = (lotId: number): InputRecordView[] => {
    const server = recorded.byLot.get(lotId);
    const list: InputRecordView[] = (server?.items ?? []).map((item) => ({
      key: `server-${String(item.materialConsumptionId)}`,
      qty: item.qty,
      uomId: item.uomId,
      occurredAt: item.occurredAt,
      state: 'sent',
    }));
    for (const local of localRecords) {
      if (local.lotId !== lotId) continue;
      const isRejected = outbox.rejections.some(
        (one) =>
          one.entry.body.lotId === lotId && sameMoment(one.entry.body.occurredAt, local.occurredAt),
      );
      const accepted = outbox.accepted.find(
        (one) => one.lotId === lotId && sameMoment(one.occurredAt, local.occurredAt),
      );
      const isInServer =
        accepted !== undefined &&
        (server?.consumptionIds.includes(accepted.materialConsumptionId) === true ||
          cancelledIds.includes(accepted.materialConsumptionId));
      if (isRejected || isInServer) continue;
      list.push({
        key: `local-${local.occurredAt}`,
        qty: local.qty,
        uomId: local.uomId,
        occurredAt: local.occurredAt,
        state: 'sent',
      });
    }
    if (pendingInput !== null && pendingInput.material.lotId === lotId) {
      const qty = Number(readQty(qtyDrafts, lotId));
      list.push({
        key: `pending-${pendingInput.id}`,
        qty: Number.isFinite(qty) ? qty : 0,
        uomId: pendingInput.material.uomId,
        occurredAt: pendingInput.scannedAt,
        state: 'pending',
      });
    }

    return list.sort((x, y) =>
      x.state !== y.state
        ? x.state === 'pending'
          ? 1
          : -1
        : Date.parse(x.occurredAt) - Date.parse(y.occurredAt),
    );
  };

  function wipLeftOf(lotId: number, wip: StockLeft): number | null {
    if (wip.remainingQty === null) return null;
    const since = Math.floor(Date.parse(wip.lookedUpAt) / 1000) * 1000;
    let sent = 0;

    for (const local of localRecords) {
      if (local.lotId !== lotId || Date.parse(local.occurredAt) < since) continue;
      const isRejected = outbox.rejections.some(
        (one) =>
          one.entry.body.lotId === lotId && sameMoment(one.entry.body.occurredAt, local.occurredAt),
      );
      if (!isRejected) sent += local.qty;
    }

    return Number((wip.remainingQty - sent).toFixed(6));
  }

  function remainingQtyOf({ lotId, uomId, givenQty: checkedQty }: ScannedMaterial): number | null {
    const line = receipt.lines.find((candidate) => candidate.lotId === lotId);
    const givenQty =
      line === undefined
        ? (checkedQty ?? issuedQtyOf(lotId, uomId))
        : line.uomId === uomId
          ? line.receivedQty
          : null;
    if (givenQty === null) return null;

    if (recorded.byLot.get(lotId)?.hasMixedUom === true) return null;

    const done = recordedQtyOf(lotId);
    if (done !== null && done.uomId !== uomId) return null;

    return givenQty - (done?.qty ?? 0);
  }

  const isListReady = !receipt.isPending && !recorded.isPending;
  const isRecordedLot = (lotId: number): boolean => {
    const qty = recordedQtyOf(lotId)?.qty ?? 0;
    const received = receipt.lines.find((line) => line.lotId === lotId)?.receivedQty ?? 0;

    return qty > 0 && qty >= received;
  };
  const issuedRowOf = (lotId: number) => issuedLots.data?.find((lot) => lot.lotId === lotId);
  const labelOfRow = (row: MaterialRow): { code: string; name: string } => {
    const issued = issuedRowOf(row.lotId);

    return {
      code: row.receipt?.itemCode ?? issued?.itemCode ?? labels.describeItem(row.itemId),
      name: row.receipt?.itemName ?? issued?.itemName ?? labels.nameOfItem(row.itemId) ?? '',
    };
  };
  const isReceiptRead = !receipt.isPending && !receipt.isError;
  const needRows = receipt.isError
    ? []
    : toNeedRows({
        issuedLots: issuedLots.data ?? [],
        pendingIssues: pendingIssues.data ?? [],
        requirements: requirements.data ?? [],
        rows,
        isRecorded: isRecordedLot,
        recordedOf: (lotId) => {
          const done = recordedQtyOf(lotId);

          return done === null ? null : { qty: done.qty, uom: labels.describeUom(done.uomId) };
        },
        uomOf: labels.describeUom,
        labelOf: labelOfRow,
      });
  const isAllInput = needRows.length > 0 && needRows.every((row) => !row.isOpen);

  const hasRecorded =
    isAutoSendable ||
    recorded.byLot.size > 0 ||
    draft.materials.some((material) => recordedQtyOf(material.lotId) !== null);
  function itemOfLotNo(lotNo: string): string {
    const line = receipt.lines.find((candidate) => candidate.lotNo === lotNo);
    if (line !== undefined) return itemNameOf(line.lotId, line.itemId);
    const scanned = draft.materials.find((material) => material.lotNo === lotNo);

    return scanned === undefined ? lotNo : itemNameOf(scanned.lotId, scanned.itemId);
  }

  function itemNameOf(lotId: number, itemId: number): string {
    const line = receipt.lines.find((candidate) => candidate.lotId === lotId);

    return (
      line?.itemName ??
      issuedLots.data?.find((lot) => lot.lotId === lotId)?.itemName ??
      line?.itemCode ??
      labels.describeItem(itemId)
    );
  }

  const remainingRaw = remainingText({
    blockReason,
    hasWorkOrder: workOrderId !== null,
    pendingItems: [...pendingMaterials]
      .sort((a, b) => Number(b.lotId === editingRow?.lotId) - Number(a.lotId === editingRow?.lotId))
      .map((material) => itemNameOf(material.lotId, material.itemId)),
    hasRecorded,
    isAllInput,
    isAutoSending: isAutoSendable,
  });
  const remaining =
    scanOff && blockReason === undefined
      ? t.inputScanOff.title
      : isWipOnly && remainingRaw === t.remaining.scan
        ? t.remaining.wip
        : remainingRaw;
  const lastRejection =
    outbox.rejections.filter((one) => !retriedRejections.includes(one)).at(-1) ?? null;
  const rejection = lastRejection?.error ?? null;
  const rejectionUom =
    lastRejection === null ? '' : labels.describeUom(lastRejection.entry.body.uomId);

  const editingMaterial = editingRow?.material;
  const isEditingPending =
    editingRow !== null && editingMaterial !== undefined && armedLotIds.includes(editingRow.lotId);
  const inputLot =
    isEditingPending && editingRow !== null
      ? { lotId: editingRow.lotId, lotNo: editingRow.lotNo }
      : null;
  const editingQty = editingRow === null ? '' : readQty(qtyDrafts, editingRow.lotId);
  const canRecord =
    gate.verdict === 'allowed' &&
    workerNo !== null &&
    workOrderId !== null &&
    !scanOff &&
    !isNotStarted;
  const qtyWithUnit = (qty: string, uomId: number): string => {
    const unit = labels.describeUom(uomId);

    return unit === '' ? qty : `${qty} ${unit}`;
  };
  const wipOverText = (lotId: number, qty: string, material: ScannedMaterial | undefined) => {
    const wip = material?.wip ?? null;
    if (material === undefined || wip === null || validateQty(qty) !== null) return undefined;
    const left = wipLeftOf(lotId, wip);
    if (left === null || Number(qty) <= left) return undefined;
    return t.scanned.qtyProblems.overWipLeft(qtyWithUnit(String(left), material.uomId));
  };
  const editingOver =
    inputLot === null ? undefined : wipOverText(inputLot.lotId, editingQty, editingMaterial);
  const pendingOver =
    pendingInput === null
      ? undefined
      : wipOverText(
          pendingInput.material.lotId,
          readQty(qtyDrafts, pendingInput.material.lotId),
          pendingInput.material,
        );
  const editingUomId = editingMaterial?.uomId ?? editingRow?.receipt?.uomId;
  const qtyUom =
    editingUomId !== undefined
      ? labels.describeUom(editingUomId)
      : workOrder === undefined
        ? ''
        : labels.describeUom(workOrder.uomId);
  const qtyDecimalScale =
    editingUomId !== undefined
      ? labels.decimalScaleOf(editingUomId)
      : workOrder === undefined
        ? undefined
        : labels.decimalScaleOf(workOrder.uomId);
  const editingScaleError =
    qtyDecimalScale !== undefined && exceedsDecimalScale(editingQty, qtyDecimalScale)
      ? t.scanned.qtyProblems.tooManyDecimals(qtyDecimalScale)
      : undefined;
  const canSubmit =
    inputLot !== null &&
    canRecord &&
    validateQty(editingQty) === null &&
    editingOver === undefined &&
    editingScaleError === undefined;
  const editingName = editingRow === null ? '' : itemNameOf(editingRow.lotId, editingRow.itemId);
  const cancellableItemsOf = (lotId: number): RecordedItem[] =>
    (recorded.byLot.get(lotId)?.items ?? []).filter((item) => !item.isServerMade);
  const canCancelOf = (lotId: number): boolean =>
    gate.verdict === 'allowed' &&
    workerNo !== null &&
    !armedLotIds.includes(lotId) &&
    autoLotId !== lotId &&
    cancellableItemsOf(lotId).length > 0;
  const cancelRecord =
    cancelLotId === null
      ? null
      : (cancellableItemsOf(cancelLotId).sort(
          (a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt),
        )[0] ?? null);
  const cancelRow =
    cancelLotId === null ? undefined : rows.find((row) => row.lotId === cancelLotId);
  const cancelTarget =
    cancelRow === undefined
      ? null
      : { name: itemNameOf(cancelRow.lotId, cancelRow.itemId), lotNo: cancelRow.lotNo };
  const editingReason = editingRow === null ? null : (manualReasons[editingRow.lotId] ?? null);
  const editingWip = editingMaterial?.wip ?? null;
  const fourM = editingMaterial?.fourMChange ?? null;
  const fourMText =
    fourM === null
      ? ''
      : [describeFourMType(fourM.changeTypeCode ?? ''), fourM.remarks]
          .filter((part) => part !== undefined && part !== '')
          .join(', ');

  const isInputOnlyDone =
    workOrderId !== null &&
    gate.verdict === 'allowed' &&
    resultGate.verdict === 'denied' &&
    scanMode === 'on' &&
    isListReady &&
    isAllInput &&
    hasRecorded &&
    armedLotIds.length === 0;

  // 투입을 다 마친(서버에 다 간) 실적 입력 단말은 우측 하단 버튼으로 실적 등록에 이어 간다(#3136). 새 LOT 을 입력하는 동안은 「투입 등록」이다.
  const canContinueToResult =
    workOrderId !== null &&
    gate.verdict === 'allowed' &&
    resultGate.verdict === 'allowed' &&
    scanMode === 'on' &&
    isListReady &&
    // 출고 LOT · 출고 대기 · 소요를 못 읽었으면 미완료를 모른다(#3136 검토).
    (!isIssuedLotsShown || issuedLots.isSuccess) &&
    isAllInput &&
    inputLot === null &&
    armedLotIds.length === 0 &&
    // 투입 전송 대기열은 이 화면에서만 돈다 — 미전송이 남은 채 떠나면 다시 열 때까지 멈춘다(#3136 검토).
    outbox.pendingCount === 0;

  const isGateBlocked =
    gate.verdict === 'denied' || gate.verdict === 'unavailable' || gate.verdict === 'unidentified';
  const blockNote =
    blockReason !== undefined &&
    (isGateBlocked ||
      blockReason === t.confirm.reasons.workerMissing ||
      blockReason === t.confirm.reasons.notStarted)
      ? blockReason
      : null;
  const isRemainingShown = blockNote !== null && blockNote === remaining;
  const loadError = receipt.isError ? toApiError(receipt.error) : null;
  const pendingWipFilled = ((): string | null => {
    const wip = pendingInput?.material.wip ?? null;
    if (pendingInput === null || wip === null) return null;
    const left = wipLeftOf(pendingInput.material.lotId, wip);

    return left === null ? null : qtyWithUnit(String(left), pendingInput.material.uomId);
  })();

  const notesOf = (row: MaterialRow): { text: string; tone: PuChipTone }[] => {
    const { material, receipt: line } = row;
    const done = recordedQtyOf(row.lotId);
    const over = line === undefined || done === null ? 0 : done.qty - line.receivedQty;
    const wip = material?.wip ?? null;

    return [
      wip === null
        ? null
        : { text: t.wip.chip(wip.operationSeq, wip.processName), tone: 'idle' as const },
      material?.inputPath === 'LIST' ? { text: t.wipPick.listMark, tone: 'idle' as const } : null,
      line === undefined || line.status === 'matched'
        ? null
        : { text: RECEIPT_STATUS_LABEL[line.status], tone: RECEIPT_STATUS_TONE[line.status] },
      material !== undefined && line !== undefined && material.uomId !== line.uomId
        ? { text: t.scanned.unitMismatch, tone: 'warn' as const }
        : null,
      material?.isHeld === true ? { text: t.scanned.heldMark, tone: 'warn' as const } : null,
      material != null && material.fourMChange !== null
        ? { text: t.scanned.fourMChangeMark, tone: 'warn' as const }
        : null,
      over > 0 && line !== undefined
        ? {
            text: t.scanned.overMark(
              qtyDisplay(Number(over.toFixed(6)), labels.describeUom(line.uomId)),
            ),
            tone: 'warn' as const,
          }
        : null,
    ].filter((note) => note !== null);
  };
  const lastInputAt = (lotId: number): number =>
    Math.max(
      0,
      ...recordsOf(lotId)
        .filter((record) => record.state === 'sent')
        .map((record) => Date.parse(record.occurredAt)),
    );
  const isPendingRow = (row: MaterialRow): boolean =>
    row.material !== undefined && (armedLotIds.includes(row.lotId) || row.lotId === autoLotId);
  const entryBaseOf = (row: MaterialRow) => {
    const { code, name } = labelOfRow(row);

    return {
      lotId: row.lotId,
      lotNo: row.lotNo,
      unit: issuedLotUnitOf({
        lotNo: row.lotNo,
        lotTypeCode: issuedRowOf(row.lotId)?.lotTypeCode,
      }),
      itemCode: code,
      itemName: name,
      notes: notesOf(row),
    };
  };
  const entries: InputEntry[] = [
    ...rows
      .filter(isPendingRow)
      .reverse()
      .map((row): InputEntry => {
        const qty = readQty(qtyDrafts, row.lotId);
        const uomId = row.material?.uomId ?? 0;

        return {
          ...entryBaseOf(row),
          key: `pending-${String(row.lotId)}`,
          state: 'pending',
          qtyText: qty === '' ? null : qtyWithUnit(qty, uomId),
          cancelLabel:
            row.lotId === autoLotId
              ? t.scanned.undoMaterial(row.lotNo)
              : t.scanned.removeMaterial(row.lotNo),
        };
      }),
    ...rows
      .flatMap((row) => {
        const done = recordedQtyOf(row.lotId);
        return done === null ? [] : [{ row, done, at: lastInputAt(row.lotId) }];
      })
      .sort((a, b) => b.at - a.at)
      .map(({ row, done }): InputEntry => ({
        ...entryBaseOf(row),
        key: `sent-${String(row.lotId)}`,
        state: 'sent',
        qtyText: qtyDisplay(done.qty, labels.describeUom(done.uomId)),
        cancelLabel: canCancelOf(row.lotId) ? t.cancelInput.openLabel(row.lotNo) : null,
      })),
  ];
  const revealEntryKey =
    inputLot !== null
      ? `pending-${String(inputLot.lotId)}`
      : lastInputLotId === null
        ? null
        : `sent-${String(lastInputLotId)}`;
  const cancelEntry = (entry: InputEntry): void => {
    if (entry.state === 'sent') {
      clearOutcome();
      setCancelLotId(entry.lotId);
    } else if (entry.lotId === autoLotId) undoAuto();
    else removeMaterial(entry.lotId);
  };
  const selectEntry = (lotId: number): void => {
    clearOutcome();
    if (isWorkerMissing) {
      openWorkerDialog();

      return;
    }
    if (lotId !== autoLotId && !flushAuto()) return;
    setSelectedLotId(lotId);
    setScanFocusRequest((prev) => prev + 1);
  };
  const isWaitingLot = (lotId: number): boolean =>
    !armedLotIds.includes(lotId) && lotId !== autoLotId && !isRecordedLot(lotId);
  const wipBasis =
    editingRow === null || editingWip === null
      ? null
      : wipBasisText(
          editingWip,
          wipLeftOf(editingRow.lotId, editingWip),
          labels.describeUom(editingMaterial?.uomId ?? 0),
        );
  const moldId = draft.mold?.moldId ?? workOrder?.plannedMoldId ?? null;
  const isMoldMounted =
    draft.mold !== null ||
    isMoldConfirmed ||
    (workOrder !== undefined && !needsMoldScan(workOrder));

  const wipSource = workOrder?.wipSourceOperation ?? null;
  const inProcessProbe = useWipCandidates(
    workOrderId,
    'desc',
    null,
    workOrder !== undefined &&
      wipSource === null &&
      gate.verdict === 'allowed' &&
      scanMode === 'on',
  );
  const hasInProcessPick = (inProcessProbe.data?.inProcessItems ?? []).length > 0;
  const canPickWip =
    workOrderId !== null &&
    (wipSource !== null || hasInProcessPick) &&
    gate.verdict === 'allowed' &&
    !scanOff &&
    !isNotStarted;
  const openWipPick = (): void => {
    clearOutcome();
    if (isWorkerMissing) {
      openWorkerDialog();

      return;
    }
    if (!outbox.isOnline) {
      puToast(t.wipPick.offline, 'warn');

      return;
    }
    setWipPickOpen(true);
  };

  return (
    <main className="pop-shell pop-ui mi-root" aria-labelledby={titleId}>
      <PopHeader
        titleId={titleId}
        title={t.title}
        equipmentCode={equipment?.equipmentCode ?? null}
        equipmentName={equipment?.equipmentName ?? null}
        isConnected={outbox.isOnline}
        unsentCount={outbox.pendingCount}
      />

      <PuScreen
        actionBar={
          <PuActionBar
            label={messages.screenPatterns.actionBar.region}
            lead={
              <>
                {gate.verdict === 'unavailable' && (
                  <PuButton onClick={gate.retry}>{t.confirm.retry}</PuButton>
                )}
                {!isRemainingShown && !(scanOff && blockReason === undefined) && (
                  <span id={remainingId} className="pu-lead">
                    {remaining}
                  </span>
                )}
              </>
            }
          >
            {canContinueToResult && workOrderId !== null ? (
              <PuButton
                variant="primary"
                onClick={() => {
                  void navigate(
                    `${PRODUCTION_TAB_PATHS.result}?workOrderId=${String(workOrderId)}`,
                  );
                }}
              >
                {t.confirm.continueWork}
              </PuButton>
            ) : (
              <PuButton
                variant="primary"
                disabled={!canSubmit}
                aria-describedby={canSubmit ? undefined : remainingId}
                onClick={() => {
                  if (inputLot !== null) recordMaterial(inputLot.lotId);
                }}
              >
                {canSubmit
                  ? t.scanned.submitQty(
                      editingUomId === undefined
                        ? editingQty
                        : qtyWithUnit(editingQty, editingUomId),
                    )
                  : t.scanned.keypadSubmit}
              </PuButton>
            )}
          </PuActionBar>
        }
      >
        <div className="pu-cols mi-cols">
          <div className="mi-side">
            <NeedTable
              rows={needRows}
              isEmptyKnown={
                workOrderId !== null &&
                scanMode === 'on' &&
                isReceiptRead &&
                (!issuedLots.isEnabled || issuedLots.isSuccess)
              }
            />
            {moldId !== null && <MoldSection moldId={moldId} isMounted={isMoldMounted} />}
          </div>

          <PuSection
            className="mi-list"
            bodyClassName="mi-list-body"
            label={t.scanned.materialsLabel}
          >
            <ScanField
              isScanning={scan.isPending || scanQueue.length > 0}
              waitingCount={Math.max(0, scanQueue.length - (scan.isPending ? 0 : 1))}
              onScan={(code) => {
                enqueueScan({ code });
              }}
              outcome={outcomeView}
              focusRequest={scanFocusRequest}
              isLocked={isWorkerMissing || scanOff}
              lockedText={scanOff ? t.inputScanOff.field : undefined}
              onLockedPress={scanOff ? undefined : openWorkerDialog}
              {...(isWipOnly ? { label: t.scan.wipLabel } : {})}
              headAction={
                canPickWip ? (
                  <PuButton size="sm" icon="list" onClick={openWipPick}>
                    {t.wipPick.open}
                  </PuButton>
                ) : undefined
              }
            >
              <PopMissedScans
                codes={missedCodes}
                onDismiss={() => {
                  setMissedCodes([]);
                }}
              />
              {isInputOnlyDone && (
                <div className="mi-role-done">
                  <PuNote tone="ok">
                    <b>{t.inputOnly.title}</b> <span>{t.inputOnly.body}</span>
                  </PuNote>
                </div>
              )}
              {scanOff && (
                <PuNote id={blockReason === undefined ? remainingId : undefined}>
                  <b>{t.inputScanOff.title}</b> <span>{t.inputScanOff.body}</span>
                </PuNote>
              )}
              {isWipOnly && (
                <PuNote tone="warn">
                  <b>{t.inputScanOff.wipOnlyTitle}</b> <span>{t.inputScanOff.wipOnlyBody}</span>
                </PuNote>
              )}
              {outbox.isStalled && (
                <PuNote
                  tone="bad"
                  action={
                    <PuButton size="sm" onClick={outbox.retryNow}>
                      {messages.common.connection.stalledRetry}
                    </PuButton>
                  }
                >
                  <b>{messages.common.connection.stalledTitle}</b>{' '}
                  <span>{messages.common.connection.stalledBody}</span>
                </PuNote>
              )}
              {loadError !== null && (
                <PuNote
                  tone="bad"
                  action={
                    isForbidden(loadError) ? undefined : (
                      <PuButton size="sm" onClick={() => void receipt.refetch()}>
                        {messages.common.retry}
                      </PuButton>
                    )
                  }
                >
                  <b>
                    {isForbidden(loadError)
                      ? messages.httpError.title
                      : messages.httpError.loadTitle}
                  </b>{' '}
                  <span>{describeLoadError(loadError)}</span>
                </PuNote>
              )}
              {rejection !== null && (
                <PuNote tone="bad">
                  <b>{t.confirm.failed}</b>{' '}
                  <span>{describeRecordError(rejection, rejectionUom)}</span>
                </PuNote>
              )}
              {blockNote !== null && (
                <PuNote
                  tone="warn"
                  id={isRemainingShown ? remainingId : undefined}
                  action={
                    blockNote === t.confirm.reasons.workerMissing ? (
                      <PuButton size="sm" onClick={openWorkerDialog}>
                        {messages.popChrome.workerNoDialog.open}
                      </PuButton>
                    ) : undefined
                  }
                >
                  {blockNote}
                </PuNote>
              )}
              {draft.mold !== null && isShotCountExceeded(draft.mold) && (
                <PuNote tone="warn">
                  {t.scanned.shotCountExceeded(draft.mold.moldName || draft.mold.moldCode)}
                </PuNote>
              )}
              {earlierStock !== null && (
                <PuNote tone="warn" live>
                  {earlierStock.expiryDate === undefined
                    ? t.scan.outcomes.earlierReceived(
                        earlierStock.receivedDate,
                        qtyDisplay(earlierStock.remainingQty, earlierStock.uomCode),
                      )
                    : t.scan.outcomes.earlierExpiry(
                        earlierStock.expiryDate,
                        qtyDisplay(earlierStock.remainingQty, earlierStock.uomCode),
                      )}
                </PuNote>
              )}
              {wipBasis !== null && <PuNote>{wipBasis}</PuNote>}
              {isEditingPending && editingReason !== null ? (
                <PuNote tone="warn">{manualReasonText(editingReason)}</PuNote>
              ) : editingRow !== null &&
                editingMaterial !== undefined &&
                editingReason === 'none' ? (
                <PuNote
                  tone="ok"
                  action={
                    <PuButton
                      size="sm"
                      onClick={() => {
                        startExtraInput(editingRow.lotId);
                      }}
                    >
                      {t.scanned.extraInput}
                    </PuButton>
                  }
                >
                  {editingWip === null
                    ? t.scan.outcomes.allInput(editingName)
                    : t.wip.allInput(editingName)}
                </PuNote>
              ) : null}
              {fourMText !== '' && (
                <PuNote tone="warn">{t.scanned.fourMChangeLine(fourMText)}</PuNote>
              )}
            </ScanField>

            {workOrderId === null ? (
              <PuEmpty icon="list" title={t.empty.notQueriedTitle} hint={t.empty.notQueriedHint} />
            ) : receipt.isError ? null : receipt.isPending && rows.length === 0 ? (
              <PuEmpty icon="clock" title={t.loading.receipt} />
            ) : (
              <>
                {(scanMode === 'on' || entries.length > 0) && (
                  <InputTable
                    entries={entries}
                    selectedLotId={inputLot?.lotId ?? null}
                    revealKey={revealEntryKey}
                    onSelect={selectEntry}
                    onCancel={cancelEntry}
                  />
                )}
                <IssuedLotsBlock
                  rows={issuedLots.data?.filter((lot) => isWaitingLot(lot.lotId))}
                  hasIssued={(issuedLots.data ?? []).length > 0}
                  inboundGroups={inboundGroups.data ?? null}
                  pendingIssues={pendingIssues.data ?? []}
                  receiptRows={rows.filter(
                    (row) =>
                      row.receipt !== undefined &&
                      issuedRowOf(row.lotId) === undefined &&
                      isWaitingLot(row.lotId),
                  )}
                  isError={issuedLots.isError}
                  inputQtyOf={(lotId) => recordedQtyOf(lotId)?.qty ?? 0}
                  itemLabelOf={(itemId) => {
                    const need = needRows.find((row) => row.itemId === itemId);

                    return {
                      code: need?.itemCode ?? labels.describeItem(itemId),
                      name: need?.itemName ?? '',
                    };
                  }}
                  describeItem={labels.describeItem}
                  describeUom={labels.describeUom}
                />
              </>
            )}
          </PuSection>

          <QtySection
            lot={inputLot}
            itemName={editingName}
            qty={editingQty}
            uom={qtyUom}
            decimalScale={qtyDecimalScale ?? 0}
            onQtyChange={changeQty}
            extraError={editingOver ?? editingScaleError}
          />
        </div>
      </PuScreen>

      {workerEntry.dialog}
      {cancelLotId !== null &&
        cancelRecord !== null &&
        workOrderId !== null &&
        workerNo !== null && (
          <CancelInputDialog
            workOrderId={workOrderId}
            workerNo={workerNo}
            itemName={cancelTarget?.name ?? ''}
            lotNo={cancelTarget?.lotNo ?? ''}
            record={cancelRecord}
            timeOf={(iso) => timeOf(iso)}
            qtyWithUnit={(qty, uomId) => qtyWithUnit(String(qty), uomId)}
            isOnline={outbox.isOnline}
            onClose={() => {
              setCancelLotId(null);
            }}
            onCancelled={(record) => {
              setCancelledIds((prev) => [...prev, record.materialConsumptionId]);
              const remaining = recordsOf(cancelLotId).filter(
                (one) =>
                  one.state === 'sent' &&
                  one.key !== `server-${String(record.materialConsumptionId)}`,
              );
              if (remaining.length === 0) dropMaterial(cancelLotId);
              puToast(t.cancelInput.done(cancelTarget?.name ?? ''));
              setCancelLotId(null);
            }}
          />
        )}
      {isWipPickOpen && workOrderId !== null && (
        <WipPickDialog
          workOrderId={workOrderId}
          itemLabel={workOrder?.itemCode ?? ''}
          operationLabel={wipSource === null ? null : wipSourceLabel(wipSource)}
          onClose={() => {
            setWipPickOpen(false);
          }}
          onPick={(picked) => {
            setWipPickOpen(false);
            enqueueScan({
              code: picked.lotNo,
              inputPath: 'LIST',
              ...(picked.inProcessQty === null || picked.inProcessQty === undefined
                ? {}
                : { inProcessQty: picked.inProcessQty }),
            });
          }}
        />
      )}
    </main>
  );
};
