import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { puToast } from '../../patterns/pop-uniform';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { useWorkerSession } from '../../patterns/worker-session';
import { CODE_GROUPS, labelOfCode, toCodeOptions } from '../oqc-inspection/code-options';
import { FIXED_AXES } from '../oqc-inspection/filters';
import {
  EMPTY_QUANTITY_DRAFT,
  canConfirm,
  hasQuantityError,
  toSendableNumber,
  type QuantityDraft,
} from '../oqc-inspection/quantity-draft';
import {
  useCodeValues,
  useInspectionQueue,
  useInspectionRequestDetail,
  useInspectionRounds,
  useSaveInspectionResult,
} from '../oqc-inspection/queries';
import { serialBlockedReason, toSerialInputs, type SerialRow } from '../oqc-inspection/serials';
import { isJudgedOpen, isShipmentOqc } from '../oqc-inspection/shipment-oqc';
import { latestRound, orderedRounds } from '../oqc-inspection/types';
import { useUomLookup } from '../oqc-inspection/uom-lookup';
import { targetSignatureOf, type WriteTargetSignature } from '../oqc-inspection/write-target';
import { usePopJudgment } from './judgment';
import { blockedTextOf, lotNoOfRequest } from './lot-model';
import { usePopLotOqc } from './lot-oqc';
import { useLotOqcLookup } from './lot-queries';
import { useDoneQueue } from './queries';
import { isUnjudgeable } from './queue-list';
import { usePopShipmentForm } from './shipment';

const PENDING_SIZE = 200;

const t = messages.popOqcInspection;

type Step = 'quantity' | 'judgment';
export type QueueView = 'pending' | 'done';

const draftOf = (
  source: { acceptedQty: number; rejectedQty: number; heldQty: number } | null,
): QuantityDraft =>
  source === null
    ? EMPTY_QUANTITY_DRAFT
    : {
        accepted: String(source.acceptedQty),
        rejected: String(source.rejectedQty),
        held: String(source.heldQty),
      };

export const useOqcWork = ({ isCheckedPerItem }: { isCheckedPerItem: boolean }) => {
  const identity = usePopIdentity();
  const workerSession = useWorkerSession();
  const workerNo = identity.workerNo?.trim() || workerSession?.worker.workerNo?.trim() || null;

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const lot = usePopLotOqc({
    workerNo,
    onScan: () => {
      setSelectedId(null);
    },
    onOpenRequest: setSelectedId,
    isCheckedPerItem,
  });

  const [view, setView] = useState<QueueView>('pending');
  const pendingQueue = useInspectionQueue({
    inspectionTypeCode: FIXED_AXES.inspectionTypeCode,
    pendingOnly: true,
    page: 1,
    size: PENDING_SIZE,
  });
  const doneQueue = useDoneQueue(FIXED_AXES.inspectionTypeCode);
  const queue = view === 'pending' ? pendingQueue : doneQueue;
  const pendingRows = pendingQueue.data?.rows ?? [];
  const unsortedWaiting = pendingRows.filter((row) => !isJudgedOpen(row));
  const waitingRows = [
    ...unsortedWaiting.filter((row) => !isUnjudgeable(row)),
    ...unsortedWaiting.filter(isUnjudgeable),
  ];
  const judgedRows = pendingRows.filter(isJudgedOpen);
  const viewCount = {
    pending: waitingRows.length,
    done: judgedRows.length + (doneQueue.data?.total ?? 0),
  };
  const rows = view === 'pending' ? waitingRows : [...judgedRows, ...(doneQueue.data?.rows ?? [])];

  const detail = useInspectionRequestDetail(selectedId);
  const isNewFlow = detail.data !== undefined && isShipmentOqc(detail.data);
  const shipmentForm = usePopShipmentForm(
    isNewFlow ? selectedId : null,
    workerNo,
    isCheckedPerItem,
  );
  const uoms = useUomLookup();
  const uomCode = uoms.codeOf(detail.data?.uomId);
  const rounds = useInspectionRounds(selectedId);
  const round = latestRound(rounds.data ?? []);

  const [isReinspecting, setIsReinspecting] = useState(false);
  const previousResultId = isReinspecting ? (round?.inspectionResultId ?? null) : null;
  const isReinspectingNow = previousResultId !== null;

  const [isJustSaved, setIsJustSaved] = useState(false);
  const [draft, setDraft] = useState<QuantityDraft>(EMPTY_QUANTITY_DRAFT);
  const [step, setStep] = useState<Step>('quantity');
  const [keypadTarget, setKeypadTarget] = useState<keyof QuantityDraft>('accepted');
  const [serialOpen, setSerialOpen] = useState(false);

  const judgmentValues = useCodeValues(CODE_GROUPS.overallJudgment);
  const judgmentOptions = toCodeOptions(judgmentValues.data ?? []);
  const [judgment, setJudgment] = useState('');
  const autoJudgmentRef = useRef(false);
  const [serialRows, setSerialRows] = useState<SerialRow[]>([]);

  const writeTargetRef = useRef<WriteTargetSignature | null>(null);
  const writeTarget = selectedId === null ? null : targetSignatureOf(selectedId, previousResultId);
  const savedToastRef = useRef<string | null>(null);

  const save = useSaveInspectionResult(
    selectedId,
    () => {
      if (writeTargetRef.current === null || writeTargetRef.current !== writeTarget) return;

      writeTargetRef.current = null;
      setIsJustSaved(true);
      setSerialRows([]);
    },
    workerNo ?? undefined,
  );

  const roundId = round?.inspectionResultId ?? null;
  const { acceptedQty, rejectedQty, heldQty } = round ?? {
    acceptedQty: 0,
    rejectedQty: 0,
    heldQty: 0,
  };
  const storedJudgment = round?.overallJudgmentCode ?? '';

  const inspectedQty = isReinspectingNow
    ? (detail.data?.targetQty ?? 0)
    : (round?.inspectedQty ?? detail.data?.targetQty ?? 0);

  /* 회차가 없는 의뢰끼리 옮길 때도 되돌리려면 의존성에 selectedId 가 있어야 한다. */
  useEffect(() => {
    setIsReinspecting(false);
    autoJudgmentRef.current = false;
    setJudgment(storedJudgment);
    setDraft(draftOf(roundId === null ? null : { acceptedQty, rejectedQty, heldQty }));
    setStep('quantity');
    setKeypadTarget('accepted');
  }, [selectedId, roundId, acceptedQty, rejectedQty, heldQty, storedJudgment]);

  useEffect(() => {
    writeTargetRef.current = null;
    setIsJustSaved(false);
    setSerialRows([]);
    setSerialOpen(false);
  }, [selectedId]);

  useEffect(() => {
    if (!isJustSaved || savedToastRef.current === null) return;
    puToast(savedToastRef.current);
    savedToastRef.current = null;
  }, [isJustSaved]);

  useEffect(() => {
    if (!autoJudgmentRef.current) return;
    if (draft.accepted.trim() !== '' && Number(draft.accepted) === inspectedQty) return;
    autoJudgmentRef.current = false;
    setJudgment('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.accepted]);

  const storedDraft = draftOf(roundId === null ? null : { acceptedQty, rejectedQty, heldQty });
  useHoldWarehouse(
    'unsaved',
    !isJustSaved &&
      (serialRows.length > 0 ||
        judgment !== storedJudgment ||
        JSON.stringify(draft) !== JSON.stringify(storedDraft)),
  );

  const saveResult = (inspectionRequestId: number, uomId: number, inspectedAt: string): void => {
    if (writeTarget === null || workerNo === null) return;

    setIsJustSaved(false);
    writeTargetRef.current = writeTarget;
    savedToastRef.current = t.bar.saved(
      detail.data?.inspectionRequestNo ?? '',
      labelOfCode(judgmentOptions, judgment),
    );
    save.write({
      inspectionRequestId,
      inspectedQty,
      acceptedQty: toSendableNumber(draft.accepted),
      rejectedQty: toSendableNumber(draft.rejected),
      heldQty: toSendableNumber(draft.held),
      uomId,
      overallJudgmentCode: judgment,
      inspectedAt,
      previousResultId,
      serials: toSerialInputs(serialRows),
    });
  };

  const formReady =
    selectedId !== null && detail.data !== undefined && !rounds.isError && !rounds.isPending;
  const formRound = isReinspectingNow ? null : round;

  const judgmentState = usePopJudgment({
    active: formReady,
    idleReason: selectedId === null ? t.bar.blocked.noSelection : t.bar.blocked.loading,
    resetKey: selectedId,
    round: formRound,
    inspectedQty,
    draft,
    judgmentOptions,
    judgment,
    isSaving: save.isSaving,
    isJustSaved,
    workerNo,
    serialBlockedReason: serialBlockedReason(serialRows, inspectedQty, draft.rejected),
  });

  const confirmSave = (): void => {
    const openedAt = judgmentState.openedAt;
    if (openedAt === null || selectedId === null || detail.data === undefined) return;
    saveResult(selectedId, detail.data.uomId, openedAt);
  };

  const startReinspection = (): void => {
    const requestLotNo = lotNoOfRequest(detail.data);
    if (requestLotNo !== null) {
      lot.find(requestLotNo);
      return;
    }
    setIsJustSaved(false);
    setDraft(EMPTY_QUANTITY_DRAFT);
    setJudgment('');
    setSerialRows([]);
    setStep('quantity');
    setKeypadTarget('accepted');
    setIsReinspecting(true);
  };

  const cancelReinspection = (): void => {
    setIsReinspecting(false);
    setDraft(draftOf(round));
    setJudgment(storedJudgment);
    setSerialRows([]);
    setStep('quantity');
  };

  const showResult = selectedId === null ? view === 'done' : formReady && judgmentState.isLocked;
  const judgedLotNo = showResult && selectedId !== null ? lotNoOfRequest(detail.data) : null;
  const judgedLot = useLotOqcLookup(judgedLotNo);
  const lastJudgment = judgedLotNo === null ? null : (judgedLot.data?.lastJudgment ?? null);
  const cancelBlockedCode =
    lastJudgment === null || judgedLot.isFetching
      ? null
      : lastJudgment.inspectionResultId !== roundId
        ? 'NOT_LAST_JUDGMENT'
        : lastJudgment.cancelBlockedCode;
  const cancelTarget =
    lastJudgment === null || judgedLot.data == null
      ? null
      : {
          inspectionResultId: lastJudgment.inspectionResultId,
          lotNo: judgedLot.data.lotNo,
          itemName: judgedLot.data.itemName,
          judgment: lastJudgment.judgmentCode,
        };
  const canCancelJudgment =
    cancelBlockedCode === null && !judgedLot.isFetching && !rounds.isFetching;
  const lotBlockedCode = detail.data?.lotOqcBlockedCode;
  const lotBlocked = lotBlockedCode === undefined ? null : blockedTextOf(lotBlockedCode);
  const editable = formReady && !judgmentState.isLocked;
  const quantityBlockedReason: string | null = !formReady
    ? selectedId === null
      ? t.bar.blocked.noSelection
      : t.bar.blocked.loading
    : !canConfirm(judgmentState.totals) || hasQuantityError(judgmentState.errors)
      ? t.bar.blocked.totals
      : null;
  const allAccepted =
    draft.accepted.trim() !== '' && Number(draft.accepted) === inspectedQty && inspectedQty > 0;
  const suggestJudgment = (): void => {
    if (quantityBlockedReason !== null || judgment !== '' || !allAccepted) return;
    if (!judgmentOptions.some((option) => option.value === 'ACCEPTED')) return;
    setJudgment('ACCEPTED');
    autoJudgmentRef.current = true;
  };

  const lotMode = lot.active && selectedId === null;
  const lotRowId = lotMode
    ? (rows.find((row) => lotNoOfRequest(row) === lot.lotNo)?.inspectionRequestId ?? null)
    : null;

  return {
    workerNo,
    lot,
    lotMode,
    view,
    viewCount,
    queue,
    rows,
    changeView: (next: QueueView): void => {
      if (view === next || save.isSaving || lot.busy) return;
      setSelectedId(null);
      setView(next);
    },
    loadMore: (): void => {
      if (view !== 'done') return;
      if (doneQueue.hasNextPage && !doneQueue.isFetching && !doneQueue.isError)
        void doneQueue.fetchNextPage();
    },
    retryQueue: (): void => {
      void (view === 'done' && doneQueue.isFetchNextPageError
        ? doneQueue.fetchNextPage()
        : queue.refetch());
    },
    selectedId,
    currentRowId: selectedId ?? lotRowId,
    selectRow: (id: number): void => {
      if (save.isSaving || lot.busy) return;
      const rowLotNo = lotNoOfRequest(rows.find((row) => row.inspectionRequestId === id));
      if (view === 'pending' && rowLotNo !== null && id !== lotRowId) {
        lot.find(rowLotNo);
        return;
      }
      lot.close();
      if (id === lotRowId) return;
      setSelectedId((current) => (current === id ? null : id));
    },
    detail,
    isNewFlow,
    shipmentForm,
    uomOf: uoms.codeOf,
    uomCode,
    rounds,
    round,
    results: orderedRounds(rounds.data ?? []).reverse(),
    isReinspectingNow,
    startReinspection,
    cancelReinspection,
    draft,
    setDraft,
    step,
    setStep,
    keypadTarget,
    setKeypadTarget,
    serialOpen,
    setSerialOpen,
    serialRows,
    setSerialRows,
    ngSerials: serialRows.filter((row) => row.judgment === 'NG').length,
    judgmentOptions,
    judgment,
    pickJudgment: (code: string): void => {
      autoJudgmentRef.current = false;
      setJudgment(code);
    },
    suggestJudgment,
    judgmentState,
    inspectedQty,
    save,
    confirmSave,
    formReady,
    editable,
    showResult,
    quantityBlockedReason,
    isShipment: detail.data?.targetTypeCode === 'SHIPMENT_REQUEST',
    lotBlocked,
    cancelTarget,
    cancelBlockedCode,
    canCancelJudgment,
  };
};

export type OqcWork = ReturnType<typeof useOqcWork>;
