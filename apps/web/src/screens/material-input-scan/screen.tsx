import { isForbidden } from '@omf-mes/api-client';
import { messages, named } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { josa } from '../../patterns/josa';
import { describeLoadError } from '../../patterns/load-error-banner';
import { PopHeader } from '../../patterns/pop-header';
import { popWorkStepKeys } from '../../patterns/pop-production-tabs';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  popGateProcessId,
  usePopProcessGate,
  usePopWorkOrder,
  popWorkOrderKeys,
  usePopWorkOrderProcess,
} from '../../patterns/pop-process-gate';
import { POP_WORK_ENTRY_PATH } from '../../patterns/pop-screen-catalog';
import { shouldRecheckWorkOrder } from '../../patterns/pop-work-order-cancel-watch';
import {
  PuActionBar,
  PuBand,
  PuButton,
  PuChip,
  PuCols,
  PuNote,
  PuScreen,
  PuSection,
  puToast,
} from '../../patterns/pop-uniform';
import { usePopWorkerEntry } from '../../patterns/pop-worker-entry';
import { toApiError } from '../../patterns/request';
import { useWorkerSession } from '../../patterns/worker-session';

import { confirmBlockReason, inputScanModeOf, remainingText } from './block-reason';
import { useFourMChangeTypeLabels, useLotStatusLabels } from './lot-status-labels';
import {
  MaterialList,
  progressBaselineOf,
  progressStateOf,
  timeOf,
  toMaterialRows,
  type InputRecordView,
  type MaterialRow,
} from './material-list';
import { IssuedLotsBlock } from './issued-lots';
import {
  materialInputScanKeys,
  useInProcessLeft,
  useInputCheck,
  useIssuedLots,
  usePendingIssues,
  useReceiptLines,
  useRecordedConsumptions,
  useRecordedLotLabels,
  useWipCandidates,
  type IssuedLotsView,
  type RecordedItem,
} from './queries';
import { CancelInputDialog } from './cancel-input-dialog';
import { byTime, type ListOrder } from '../../patterns/pop-list-order';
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
import { appendToStoredOutbox, useOutbox } from './outbox';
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
import { useOpenWorkSession } from './session';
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
    case 'not-issued':
      return { tone: 'error', text: t.scan.outcomes.notIssued };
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

const manualReasonText = (reason: ManualReason | null): string =>
  reason === null
    ? t.scanned.manualDefault
    : reason === 'wipUnknown'
      ? t.wip.unknown
      : t.scanned.manualReasons[reason];

interface LocalRecord {
  lotId: number;
  qty: number;
  uomId: number;
  occurredAt: string;
}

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
  const isWipOnly = scanMode === 'wipOnly';
  const [isWipPickOpen, setWipPickOpen] = useState(false);
  const { workSessionId, isNotStarted } = useOpenWorkSession(workOrderId);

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
  const [rowOrder, setRowOrder] = useState<readonly string[]>([]);
  const [resortTick, setResortTick] = useState(0);
  const [inputReveal, setInputReveal] = useState<{ lotId: number; tick: number } | null>(null);
  const autoLotId = pendingInput?.material.lotId ?? null;
  const [manualReasons, setManualReasons] = useState<Readonly<Record<number, ManualReason>>>({});

  const [toastOutcome, setToastOutcome] = useState<ScanOutcome | null>(null);

  const recorded = useRecordedConsumptions(workOrderId);
  const queryClient = useQueryClient();

  const prefillQty = (lotId: number, left: number | null): void => {
    setQtyDrafts((prev) => writeQty(prev, lotId, left !== null && left > 0 ? qtyText(left) : ''));
  };

  const handleScan = (code: string, inputPath?: InputPath, inProcessQty?: number): void => {
    if (!flushAuto()) return;
    scan.mutate(
      {
        draft,
        code,
        materialScanOff: isWipOnly,
        isIssuedLot,
        checkInput,
        inProcessLeftOf,
        ...(inputPath === undefined ? {} : { inputPath }),
        ...(inProcessQty === undefined ? {} : { inProcessQty }),
      },
      {
        onSuccess: (outcome) => {
          if (outcome.kind === 'material' || outcome.kind === 'duplicate') {
            setResortTick((prev) => prev + 1);
          }
          if (outcome.kind === 'material' || outcome.kind === 'mold') setToastOutcome(outcome);
          setDraft((prev) => applyScan(prev, outcome));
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
    const left = stock === null ? remainingQtyOf(lotId, uomId) : wipLeftOf(lotId, stock);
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

  const sendPending = (item: PendingInput): boolean => {
    if (gate.verdict !== 'allowed') return true;

    const lotId = item.material.lotId;
    const body = toPendingBody(item);
    if (body !== null && blockOverWipLeft(item.material, body.inputQty)) return false;
    removePendingInput(item.id);
    setPendingInput(null);
    if (body === null) return true;

    outbox.enqueue(item.workerNo, body);
    awaitingToast.current.push({ lotId });
    setLocalRecords((prev) => [
      ...prev,
      { lotId, qty: body.inputQty, uomId: body.uomId, occurredAt: body.occurredAt },
    ]);
    setQtyDrafts((prev) => dropQty(prev, lotId));
    disarm(lotId);
    scan.reset();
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

  const live = useRef({ beginInput, armedLotIds });
  live.current = { beginInput, armedLotIds };

  const flushAuto = (): boolean => {
    if (pendingInput === null) return true;

    return sendPending({ ...pendingInput, qty: readQty(qtyDrafts, pendingInput.material.lotId) });
  };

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

    outbox.enqueue(workerNo, body);
    awaitingToast.current.push({ lotId });
    setLocalRecords((prev) => [
      ...prev,
      { lotId, qty: body.inputQty, uomId: body.uomId, occurredAt: body.occurredAt },
    ]);
    setQtyDrafts((prev) => dropQty(prev, lotId));
    disarm(lotId);
    scan.reset();
    const next = pendingMaterials.find((candidate) => candidate.lotId !== lotId);
    if (next !== undefined) setSelectedLotId(next.lotId);
    setInputReveal((prev) => ({ lotId, tick: (prev?.tick ?? 0) + 1 }));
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
        text: outbox.isOnline ? t.scan.outcomes.failed : t.scan.outcomes.offline,
      }
    : outcome === undefined
      ? null
      : describeOutcome(outcome, statusLabels.describe, itemOfLotNo);

  const blockReason = confirmBlockReason({
    gate,
    processFailureReason: workOrderProcess.failureReason,
    hasWorker: workerNo !== null,
    hasPending: pendingMaterials.length > 0,
    isNotStarted,
  });
  const scanOff = scanMode === 'off';
  const isIssuedLotsShown =
    gate.verdict === 'allowed' && scanMode === 'on' && workOrder?.materialInputManaged !== false;
  const issuedLots = useIssuedLots(workOrderId, isIssuedLotsShown);
  const pendingIssues = usePendingIssues(workOrderId, isIssuedLotsShown);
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
  const isIssuedLot = async (lotId: number): Promise<boolean | null> => {
    if (issuedLots.data?.some((row) => row.lotId === lotId) === true) return true;
    if (!issuedLots.isEnabled) return null;
    const fresh = await issuedLots.refetch();
    if (fresh.isError || fresh.data === undefined || fresh.data.length === 0) return null;

    return fresh.data.some((row) => row.lotId === lotId);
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

  function remainingQtyOf(lotId: number, uomId: number): number | null {
    const line = receipt.lines.find((candidate) => candidate.lotId === lotId);
    const givenQty =
      line === undefined
        ? issuedQtyOf(lotId, uomId)
        : line.uomId === uomId
          ? line.receivedQty
          : null;
    if (givenQty === null) return null;

    if (recorded.byLot.get(lotId)?.hasMixedUom === true) return null;

    const done = recordedQtyOf(lotId);
    if (done !== null && done.uomId !== uomId) return null;

    return givenQty - (done?.qty ?? 0);
  }

  const rankOf = (row: MaterialRow): number => {
    if (row.material !== undefined && armedLotIds.includes(row.lotId)) return 0;
    const recordedQty = recordedQtyOf(row.lotId)?.qty ?? 0;
    const wip = row.material?.wip ?? null;
    const state = progressStateOf(
      progressBaselineOf(
        row.receipt?.receivedQty ?? null,
        recordedQty,
        wip === null ? null : wipLeftOf(row.lotId, wip),
      ),
      recordedQty,
    ).kind;

    return state === 'over' ? 2 : state === 'done' ? 3 : 1;
  };
  const isListReady = !receipt.isPending && !recorded.isPending;
  const [listOrder, setListOrder] = useState<ListOrder>('newest');
  useEffect(() => {
    if (!isListReady) return;
    const byReceived = byTime<MaterialRow>(listOrder, (row) => row.receipt?.receivedAt);
    setRowOrder(
      rows
        .map((row, index) => ({ row, rank: rankOf(row), index }))
        .sort((a, b) => a.rank - b.rank || byReceived(a.row, b.row) || a.index - b.index)
        .map((one) => one.row.key),
    );
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 화면을 열 때, 스캔할 때, 정렬을 바꿀 때만 다시 정렬한다. */
  }, [isListReady, resortTick, listOrder]);
  const orderedRows = [...rows].sort((a, b) => {
    const ai = rowOrder.indexOf(a.key);
    const bi = rowOrder.indexOf(b.key);

    return (ai === -1 ? Number.MAX_SAFE_INTEGER : ai) - (bi === -1 ? Number.MAX_SAFE_INTEGER : bi);
  });
  const isDoneLot = (lotId: number): boolean =>
    !armedLotIds.includes(lotId) &&
    autoLotId !== lotId &&
    recordsOf(lotId).some((record) => record.state === 'sent');
  const doneCount = rows.filter(
    (row) => rankOf(row) >= 2 || (row.receipt === undefined && isDoneLot(row.lotId)),
  ).length;
  const todoCount = rows.length - doneCount;
  const hasInput = rows.some((row) => (recordedQtyOf(row.lotId)?.qty ?? 0) > 0);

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

    return line?.itemName ?? line?.itemCode ?? labels.describeItem(itemId);
  }

  const remainingRaw = remainingText({
    blockReason,
    hasWorkOrder: workOrderId !== null,
    pendingItems: [...pendingMaterials]
      .sort((a, b) => Number(b.lotId === editingRow?.lotId) - Number(a.lotId === editingRow?.lotId))
      .map((material) => itemNameOf(material.lotId, material.itemId)),
    hasRecorded,
    autoSending: ((): { item: string; qty: string } | null => {
      if (!isAutoSendable) return null;
      const material = draft.materials.find((candidate) => candidate.lotId === autoLotId);
      if (material === undefined) return null;
      const unit = labels.describeUom(material.uomId);
      const qty = readQty(qtyDrafts, material.lotId);

      return {
        item: itemNameOf(material.lotId, material.itemId),
        qty: unit === '' ? qty : `${qty} ${unit}`,
      };
    })(),
  });
  const remaining =
    scanOff && blockReason === undefined
      ? t.inputScanOff.title
      : isWipOnly && remainingRaw === t.remaining.scan
        ? t.remaining.wip
        : remainingRaw;
  const lastRejection = outbox.rejections.at(-1) ?? null;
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
    rows.length > 0 &&
    todoCount === 0 &&
    armedLotIds.length === 0;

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
    scan.reset();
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
        band={workOrderId !== null}
        actionBar={
          <PuActionBar
            label={messages.screenPatterns.actionBar.region}
            lead={
              gate.verdict === 'unavailable' ? (
                <PuButton onClick={gate.retry}>{t.confirm.retry}</PuButton>
              ) : undefined
            }
          >
            <PuButton
              disabled={!hasInput}
              onClick={() => {
                void navigate(POP_WORK_ENTRY_PATH);
              }}
            >
              {t.scanned.toWorkOrders}
            </PuButton>
            <PuButton
              variant="primary"
              disabled={!canSubmit}
              aria-describedby={canSubmit ? undefined : remainingId}
              onClick={() => {
                if (inputLot !== null) recordMaterial(inputLot.lotId);
              }}
            >
              {t.scanned.keypadSubmit}
            </PuButton>
          </PuActionBar>
        }
      >
        {workOrderId !== null && (
          <PuBand
            title={t.band.title}
            label={t.band.title}
            no={
              <>
                {workOrder?.workOrderNo ?? DASH}
                {isEmergency && (
                  <>
                    {' '}
                    <PuChip tone="bad">{messages.popChrome.header.emergency}</PuChip>
                  </>
                )}
              </>
            }
            items={[
              {
                label: t.band.process,
                value: workOrder?.processName ?? workOrderProcess.processName ?? DASH,
              },
              { label: t.band.item, value: workOrder?.itemCode ?? DASH },
              {
                label: t.band.planQty,
                value:
                  workOrder === undefined
                    ? DASH
                    : qtyWithUnit(QTY_FORMAT.format(workOrder.orderQty), workOrder.uomId),
              },
              ...(draft.mold !== null
                ? [{ label: t.band.mold, value: named(draft.mold.moldName, draft.mold.moldCode) }]
                : workOrder !== undefined && needsMoldScan(workOrder)
                  ? [
                      {
                        label: t.band.mold,
                        value: <PuChip tone="warn">{messages.popChrome.header.moldMissing}</PuChip>,
                      },
                    ]
                  : []),
            ]}
          />
        )}

        <PuCols variant="k2">
          <PuSection
            className="mi-list"
            bodyClassName="mi-list-body"
            label={t.scanned.materialsLabel}
          >
            <ScanField
              isScanning={scan.isPending}
              onScan={handleScan}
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
              {editingRow !== null && editingRow.lotId === autoLotId && pendingInput !== null ? (
                <PuNote
                  live
                  action={
                    <PuButton
                      size="sm"
                      aria-label={t.scanned.undoMaterial(editingRow.lotNo)}
                      onClick={undoAuto}
                    >
                      {t.scanned.undo}
                    </PuButton>
                  }
                >
                  {pendingWipFilled === null ? (
                    <>
                      <b>
                        {t.scanned.pendingItem(
                          editingName,
                          qtyWithUnit(editingQty, pendingInput.material.uomId),
                        )}
                      </b>{' '}
                      <span>{t.scanned.pendingHint}</span>
                    </>
                  ) : (
                    <b>
                      {t.scanned.pendingItem(
                        editingName,
                        qtyWithUnit(editingQty, pendingInput.material.uomId),
                      )}
                    </b>
                  )}
                </PuNote>
              ) : isEditingPending && editingRow !== null ? (
                <PuNote
                  action={
                    <PuButton
                      size="sm"
                      aria-label={t.scanned.removeMaterial(editingRow.lotNo)}
                      onClick={() => {
                        removeMaterial(editingRow.lotId);
                      }}
                    >
                      {t.scanned.remove}
                    </PuButton>
                  }
                >
                  <span className="mi-note-text">
                    <b>{t.scanned.manualTitle}</b>
                    <span>{manualReasonText(editingReason)}</span>
                  </span>
                </PuNote>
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

            <MaterialList
              rows={
                receipt.isError
                  ? orderedRows.filter((row) => row.material !== undefined)
                  : orderedRows
              }
              isLoading={receipt.isPending && workOrderId !== null}
              hasWorkOrder={workOrderId !== null}
              isError={receipt.isError}
              hideEmpty={scanMode !== 'on'}
              describeItem={labels.describeItem}
              nameOfItem={labels.nameOfItem}
              describeUom={labels.describeUom}
              pendingLotIds={armedLotIds}
              recordedQtyOf={recordedQtyOf}
              wipLeftOf={wipLeftOf}
              selectedLotId={editingRow?.lotId ?? null}
              selectedRecords={editingRow === null ? [] : recordsOf(editingRow.lotId)}
              revealKey={resortTick}
              revealLot={inputReveal}
              summary={
                rows.length > 0 && !isWipOnly ? { waiting: todoCount, done: doneCount } : null
              }
              order={listOrder}
              onOrderChange={setListOrder}
              canCancelOf={canCancelOf}
              isDoneOf={isDoneLot}
              onCancelInput={(lotId) => {
                scan.reset();
                setCancelLotId(lotId);
              }}
              onSelect={(lotId) => {
                scan.reset();
                if (isWorkerMissing) {
                  openWorkerDialog();

                  return;
                }
                if (lotId !== autoLotId && !flushAuto()) return;
                setSelectedLotId(lotId);
                setScanFocusRequest((prev) => prev + 1);
              }}
            />
            {workOrderId !== null && scanMode === 'on' && gate.verdict === 'allowed' && (
              <IssuedLotsBlock
                rows={issuedLots.data}
                pendingIssues={pendingIssues.data ?? []}
                isError={issuedLots.isError}
                describeItem={labels.describeItem}
              />
            )}
          </PuSection>

          <QtySection
            lot={inputLot}
            qty={editingQty}
            uom={qtyUom}
            decimalScale={qtyDecimalScale ?? 0}
            onQtyChange={changeQty}
            extraError={editingOver ?? editingScaleError}
          />
        </PuCols>
      </PuScreen>

      {!isRemainingShown && !(scanOff && blockReason === undefined) && (
        <span id={remainingId} className="mi-visually-hidden">
          {remaining}
        </span>
      )}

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
            handleScan(picked.lotNo, 'LIST', picked.inProcessQty ?? undefined);
          }}
        />
      )}
    </main>
  );
};
