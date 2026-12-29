import { messages, named } from '@omf-mes/i18n';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';

import { soleProcessIdOf, usePopIdentity } from '../../patterns/pop-identity';
import { PuButton, PuCols, PuNote, PuScreen, PuSection, puToast } from '../../patterns/pop-uniform';
import { serverReasonOf } from '../../patterns/server-reason';
import { restartPop, staleEquipmentNoticeOf } from '../../patterns/pop-terminal-revoked';
import { PrecheckGate } from '../work-precheck-gate/gate';
import { setWorkerSession, useWorkerSession } from '../../patterns/worker-session';
import { ActionBar } from './action-bar';
import { CancelStartDialog } from './cancel-start-dialog';
import { CrewPanel, type CrewMember } from './crew-panel';
import { useIsOnline } from './connection';
import { useCanCloseHere, useStartGate, useWorkStep } from './gating';
import {
  useCancelStart,
  useJoinSession,
  useLeaveSession,
  useResumeWork,
  useStartWork,
  toResumeBody,
} from './mutations';
import { isOtherEquipment, isOtherLine, plannedEquipmentText } from './row-view';
import { isOrderQtyFulfilled } from './quantity-fulfilled';
import { useFindPreviousWorkOrder, type PreviousWorkOrder } from './previous-work-order';
import { PreviousWorkOrderDialog } from './previous-work-order-dialog';
import { SelectionCard } from './selection-card';
import {
  useOpenSession,
  useSessionWorkers,
  useTerminal,
  useUomCodes,
  useEmergencyWorkOrders,
  useEquipmentChoices,
  useWorkOrders,
  useShifts,
} from './queries';
import { isOutsideShift, shiftOf } from './shift';
import { ScopeWarningDialog } from './scope-warning-dialog';
import { ShiftWarningDialog } from './shift-warning-dialog';
import { toSessionRequest } from './session-request';
import { assignedAtText, terminalNow } from '../../patterns/terminal-clock';
import type { ControlOverride, WorkOrder, Worker } from './types';
import { WorkOrderList, type ListKind, type ListScope } from './work-order-list';
import type { ListOrder } from '../../patterns/pop-list-order';
import { isNotStartedWorkOrder, popWorkStateOf } from '../../patterns/pop-work-state';
import { leftoverStepUrl } from '../../patterns/pop-work-steps';
import { isRework } from './work-order-type';
import { isHeld } from './work-order-status';
import { WorkerPanel } from './worker-panel';
import { verifyWorker } from '../../patterns/worker-verify';
import { fetchWorkersByNo, useWorkerLookup } from '../../patterns/worker-lookup';
import { entryStateOf } from './entry-state';
import './uniform.css';
import { localName } from '../../patterns/master-name';
import {
  MaterialShortageNotice,
  materialShortageOf,
  useResultOverCheck,
  type MaterialShortageItem,
} from '../production-result/over-check';

const LIST_KIND_PARAM = 'type';
const EMERGENCY_KIND_VALUE = 'emergency';

export const WorkStartScreen = () => {
  const t = messages.workStart;

  const identity = usePopIdentity();
  const isOnline = useIsOnline();

  const uoms = useUomCodes();
  const uomCodeOf = (uomId: number | undefined): string | null =>
    uomId === undefined ? null : (uoms.data?.get(uomId) ?? null);

  const terminal = useTerminal(identity.terminalId);

  const equipmentId = terminal.data?.equipmentId ?? null;
  const equipmentCode = terminal.data?.equipmentCode ?? null;
  const equipmentName =
    localName(terminal.data?.equipmentName, terminal.data?.equipmentNameVi) ?? null;
  const isEquipmentMissing = terminal.isSuccess && equipmentId === null;

  const workerSession = useWorkerSession();
  const confirmedNo = identity.workerNo ?? workerSession?.worker.workerNo ?? null;

  const [submittedNo, setSubmittedNo] = useState<string | null>(null);
  const lookup = useWorkerLookup(submittedNo);
  const [isWorkerDialogOpen, setWorkerDialogOpen] = useState(false);

  useEffect(() => {
    if (confirmedNo !== null) setWorkerDialogOpen(false);
  }, [confirmedNo]);

  const homePlantId = terminal.data?.plantId ?? null;

  const verified = useMemo(
    () =>
      submittedNo !== null && lookup.data !== undefined
        ? verifyWorker(lookup.data, submittedNo, homePlantId)
        : null,
    [lookup.data, submittedNo, homePlantId],
  );

  const workerError = ((): string | null => {
    if (submittedNo === null || confirmedNo !== null) return null;
    if (lookup.isError) return t.worker.lookupFailed;
    if (verified === null) return null;
    if (verified.kind === 'unknown') return t.worker.unknown;
    if (verified.kind === 'inactive') return t.worker.inactive;

    return null;
  })();

  const [appliedNo, setAppliedNo] = useState<string | null>(null);

  useEffect(() => {
    if (verified === null || verified.kind !== 'ok') return;
    if (submittedNo === null || appliedNo === submittedNo) return;

    setAppliedNo(submittedNo);
    setWorkerSession({
      worker: verified.worker,
      assignedAt: assignedAtText(new Date()),
      isOtherPlant: verified.isOtherPlant,
    });
  }, [verified, submittedNo, appliedNo]);

  const entry = entryStateOf(useLocation().state);
  const [scope, setScope] = useState<ListScope>(entry?.allEquipment === true ? 'all' : 'default');
  const [isPickerOpened, setPickerOpened] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(entry?.workOrderId ?? null);
  const [searchParams, setSearchParams] = useSearchParams();
  const kind: ListKind =
    searchParams.get(LIST_KIND_PARAM) === EMERGENCY_KIND_VALUE ? 'emergency' : 'all';
  const isEmergencyView = kind === 'emergency';

  const listEquipmentId = scope === 'default' ? equipmentId : scope === 'all' ? null : scope;
  const isListAsked = scope !== 'default' || equipmentId !== null || isEquipmentMissing;
  const [listOrder, setListOrder] = useState<ListOrder>('oldest');
  const allList = useWorkOrders(
    listEquipmentId,
    isListAsked && !isEmergencyView,
    scope === 'default',
    listOrder,
  );
  const emergencyList = useEmergencyWorkOrders(listOrder);
  const list = isEmergencyView ? emergencyList : allList;
  const listAsked = isEmergencyView || isListAsked;
  const equipments = useEquipmentChoices(
    terminal.data?.plantId ?? null,
    isPickerOpened || (equipmentId !== null && (scope !== 'default' || isEmergencyView)),
  );
  const equipmentLineId =
    (equipments.data ?? []).find((equipment) => equipment.equipmentId === equipmentId)
      ?.productionLineId ?? null;
  const otherEquipments = (equipments.data ?? []).filter(
    (equipment) => equipment.equipmentId !== equipmentId,
  );

  const rows = list.data?.items;
  const selected = (rows ?? []).find((row) => row.workOrderId === selectedId) ?? null;
  const isHeldSelected = selected !== null && isHeld(selected);

  const gateProcessId = selected?.processId ?? soleProcessIdOf(identity.processes);
  const gate = useStartGate(identity.terminalId, gateProcessId);
  const canCloseHere = useCanCloseHere(identity.terminalId, gateProcessId);
  const workStep = useWorkStep(identity.terminalId, gateProcessId);
  const isContinueOnly = gate.verdict === 'denied' && workStep.canEnter;

  const carriedWorkOrderId =
    selected !== null && gate.verdict === 'denied' ? String(selected.workOrderId) : null;
  const carriedRef = useRef<string | null>(null);
  useEffect(() => {
    const current = searchParams.get('workOrderId');
    if (current === carriedWorkOrderId) return;
    if (
      carriedWorkOrderId === null &&
      (carriedRef.current === null || current !== carriedRef.current)
    )
      return;
    carriedRef.current = carriedWorkOrderId;
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        if (carriedWorkOrderId === null) params.delete('workOrderId');
        else params.set('workOrderId', carriedWorkOrderId);
        return params;
      },
      { replace: true },
    );
  }, [carriedWorkOrderId, searchParams, setSearchParams]);

  const openSession = useOpenSession(selected?.workOrderId ?? null, selected !== null);

  const isRestart = isHeldSelected && openSession.data === null;
  const isResume = isHeldSelected && openSession.data != null;

  const [writeMode, setWriteMode] = useState<'start' | 'restart' | 'resume' | null>(null);

  const { client } = useApiClient();
  const crewSessionId = selected === null ? null : (openSession.data?.workSessionId ?? null);
  const sessionCrew = useSessionWorkers(crewSessionId);
  const [pendingCrew, setPendingCrew] = useState<Worker[]>([]);
  const joiningNoRef = useRef<string | null>(null);
  const joinCrew = useJoinSession({
    workSessionId: crewSessionId,
    workerNo: confirmedNo ?? '',
    onSuccess: () => {
      if (joiningNoRef.current !== null) puToast(t.coWorkers.added(joiningNoRef.current));
      joiningNoRef.current = null;
    },
  });
  const leaveCrew = useLeaveSession({
    workSessionId: crewSessionId,
    workerNo: confirmedNo ?? '',
    onSuccess: () => undefined,
  });
  const mainWorker = verified?.kind === 'ok' ? verified.worker : (workerSession?.worker ?? null);
  const mainWorkerName = mainWorker?.workerName ?? null;
  const mainWorkerId = mainWorker?.workerId ?? 0;
  const crew: CrewMember[] =
    crewSessionId === null
      ? [
          ...(confirmedNo === null
            ? []
            : [
                {
                  key: 'main',
                  workerId: mainWorkerId,
                  workerNo: confirmedNo,
                  workerName: mainWorkerName,
                  role: 'MAIN' as const,
                  workSessionWorkerId: null,
                },
              ]),
          ...pendingCrew.map((worker) => ({
            key: `pending-${String(worker.workerId)}`,
            workerId: worker.workerId,
            workerNo: worker.workerNo,
            workerName: worker.workerName,
            role: 'SUB' as const,
            workSessionWorkerId: null,
          })),
        ]
      : (sessionCrew.data ?? []).map((member) => ({
          key: `session-${String(member.workSessionWorkerId)}`,
          workerId: member.workerId,
          workerNo: member.workerNo ?? null,
          workerName: member.workerName ?? null,
          role: member.workerRoleCode === 'MAIN' ? ('MAIN' as const) : ('SUB' as const),
          workSessionWorkerId: member.workSessionWorkerId,
        }));
  const crewWriteError = joinCrew.error ?? leaveCrew.error;

  useEffect(() => {
    joinCrew.reset();
    leaveCrew.reset();
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 쓰기 객체는 렌더마다 새로 생긴다. */
  }, [crewSessionId]);

  useEffect(() => {
    if (crewWriteError !== null) void sessionCrew.refetch();
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 조회 객체는 렌더마다 새로 생긴다. */
  }, [crewWriteError]);
  const crewError =
    crewSessionId !== null && sessionCrew.isError
      ? t.coWorkers.loadFailed
      : crewWriteError === null
        ? null
        : crewWriteError.kind === 'validation' || crewWriteError.kind === 'stateLocked'
          ? (crewWriteError.errors[0]?.message ?? t.coWorkers.failed)
          : t.coWorkers.failed;

  const addCrew = async (workerNo: string): Promise<string | null> => {
    if (crew.some((member) => member.workerNo === workerNo)) return t.coWorkers.duplicate;

    let found: Worker[];
    try {
      found = await fetchWorkersByNo(client, workerNo);
    } catch {
      return t.worker.lookupFailed;
    }

    const result = verifyWorker(found, workerNo, homePlantId);
    if (result.kind === 'unknown') return t.worker.unknown;
    if (result.kind === 'inactive') return t.worker.inactive;
    if (result.isOtherPlant) return t.coWorkers.otherPlant;
    if (crew.some((member) => member.workerId === result.worker.workerId)) {
      return t.coWorkers.duplicate;
    }

    if (crewSessionId === null) {
      setPendingCrew((current) => [...current, result.worker]);
      puToast(t.coWorkers.added(workerNo));
    } else {
      leaveCrew.reset();
      joiningNoRef.current = workerNo;
      joinCrew.write({ workerId: result.worker.workerId, joinedAt: terminalNow(new Date()) });
    }

    return null;
  };

  const removeCrew = (member: CrewMember) => {
    if (member.workSessionWorkerId === null) {
      setPendingCrew((current) => current.filter((worker) => worker.workerId !== member.workerId));
      return;
    }

    joinCrew.reset();
    leaveCrew.write({
      workSessionWorkerId: member.workSessionWorkerId,
      leftAt: terminalNow(new Date()),
    });
  };

  const submitAtRef = useRef<string | null>(null);

  const scopeCheckRef = useRef(entry !== null);
  const isListPlaceholder = list.isPlaceholderData;
  useEffect(() => {
    if (!scopeCheckRef.current || rows === undefined || isListPlaceholder) return;

    scopeCheckRef.current = false;
    if (selectedId === null) return;
    if (rows.some((row) => row.workOrderId === selectedId)) return;
    submitAtRef.current = null;
    setWriteMode(null);
    setSelectedId(null);
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 받은 목록이 바뀔 때만 잰다. */
  }, [rows, selectedId, isListPlaceholder]);

  const [attempt, setAttempt] = useState<{ at: string; workOrder: WorkOrder } | null>(null);

  const [chainError, setChainError] = useState<string | null>(null);

  const navigate = useNavigate();

  const closedPreviousIdRef = useRef<number | null>(null);
  const goToWorkStep = (workOrderId: number): void => {
    const nextUrl = `${workStep.path}?workOrderId=${String(workOrderId)}`;
    const closedPreviousId = closedPreviousIdRef.current;
    closedPreviousIdRef.current = null;
    if (closedPreviousId === null) void navigate(nextUrl);
    else void navigate(leftoverStepUrl(closedPreviousId), { state: { nextUrl } });
  };

  const startWork = useStartWork({
    workerNo: confirmedNo ?? '',
    onSuccess: () => {
      submitAtRef.current = null;
      setPendingCrew([]);
      puToast((isRestart ? t.result.restarted : t.result.started)(selected?.workOrderNo ?? ''));
      setSelectedId(null);

      if (selected !== null) goToWorkStep(selected.workOrderId);
    },
  });

  const resumeWork = useResumeWork({
    workSessionId: openSession.data?.workSessionId ?? null,
    workerNo: confirmedNo ?? '',
    onSuccess: () => {
      submitAtRef.current = null;
      puToast(t.result.resumed(selected?.workOrderNo ?? ''));
      setSelectedId(null);

      if (selected !== null) goToWorkStep(selected.workOrderId);
    },
  });

  const shifts = useShifts();
  const selectedShift = selected === null ? undefined : shiftOf(selected, shifts.data);

  const [shiftWarnOpen, setShiftWarnOpen] = useState(false);
  const checkResult = useResultOverCheck();
  const selectedIdRef = useRef<number | null>(null);
  selectedIdRef.current = selectedId;
  const [isCheckingMaterial, setIsCheckingMaterial] = useState(false);
  const [startShortage, setStartShortage] = useState<MaterialShortageItem[] | null>(null);
  const [scopeWarnOpen, setScopeWarnOpen] = useState(false);
  const findPrevious = useFindPreviousWorkOrder();
  const [isCheckingPrevious, setIsCheckingPrevious] = useState(false);
  const [previous, setPrevious] = useState<PreviousWorkOrder | null>(null);
  const isOutsideScope =
    selected !== null &&
    (scope !== 'default' || isEmergencyView) &&
    (isOtherEquipment(selected, equipmentId) || isOtherLine(selected, equipmentLineId));

  const [cancelOpen, setCancelOpen] = useState(false);
  const cancelStart = useCancelStart({
    workerNo: confirmedNo ?? '',
    onSuccess: () => {
      setCancelOpen(false);
      puToast(t.result.startCancelled(selected?.workOrderNo ?? ''));
      setSelectedId(null);
    },
  });
  useEffect(() => {
    if (cancelStart.error !== null) setCancelOpen(false);
  }, [cancelStart.error]);

  const block = ((): {
    code: 'notSelected' | 'alreadyOpen' | 'workerMissing' | 'other';
    text: string;
  } | null => {
    const other = (text: string) => ({ code: 'other' as const, text });

    if (gate.verdict === 'unidentified') {
      if (identity.terminalId === null || identity.processes === null) {
        return other(t.blocked.unidentified);
      }
      if (identity.processes.length === 0) return other(t.blocked.processNone);
      if (selected !== null) return other(t.blocked.processMultiple);
    }
    if (gate.verdict === 'checking') return other(t.blocked.checking);
    if (gate.verdict === 'unavailable') return other(t.blocked.unavailable);
    if (gate.verdict === 'denied' && !isContinueOnly) {
      return other(
        selected?.processName === undefined
          ? t.blocked.denied
          : t.blocked.deniedProcess(localName(selected.processName, selected.processNameVi)),
      );
    }
    if (!isOnline) return other(t.blocked.offline);
    if (confirmedNo === null) return { code: 'workerMissing', text: t.remaining.worker };
    if (selected === null) return { code: 'notSelected', text: t.remaining.select };

    if (openSession.isError) return other(t.resume.sessionLookupFailed);
    if (openSession.isPending) return other(t.resume.checking);

    if (isContinueOnly) {
      if (isHeldSelected) return other(t.blocked.heldElsewhere);
      if (isNotStartedWorkOrder(selected.statusCode, openSession.data !== null)) {
        return other(t.blocked.notStartedElsewhere);
      }

      return { code: 'alreadyOpen', text: t.remaining.continue };
    }

    if (!isHeldSelected && openSession.data !== null) {
      return { code: 'alreadyOpen', text: t.remaining.continue };
    }

    return null;
  })();

  const closeNotice = ((): string | null => {
    if (selected === null || !isOrderQtyFulfilled(selected)) return null;

    const here = messages.productionResult.title;
    if (openSession.data != null) {
      return canCloseHere
        ? t.closing.fulfilledHereWithOpenSession(here)
        : t.closing.fulfilledWithOpenSession;
    }
    return canCloseHere ? t.closing.fulfilledHere(here) : t.closing.fulfilled;
  })();

  const retryLabel = gate.verdict === 'unavailable' ? t.blocked.retry : null;

  const actionMode = (): 'start' | 'resume' | 'restart' | 'checking' => {
    if (isResume) return 'resume';
    if (isRestart) return 'restart';
    if (!isHeldSelected) return 'start';
    if (openSession.isPending) return 'checking';

    return 'resume';
  };

  const writeError =
    writeMode === null ? null : writeMode === 'resume' ? resumeWork.error : startWork.error;

  const isConflict = (error: NonNullable<typeof writeError>): boolean =>
    error.kind === 'conflict' || (error.kind === 'http' && error.status === 409);

  const refetchedForRef = useRef<unknown>(null);

  useEffect(() => {
    if (writeError === null || refetchedForRef.current === writeError) return;
    if (!isConflict(writeError)) return;

    refetchedForRef.current = writeError;
    void list.refetch();
    void openSession.refetch();
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 조회 객체는 렌더마다 새로 생긴다. */
  }, [writeError]);

  const workEquipmentIdOf = (workOrder: WorkOrder): number | null =>
    equipmentId ?? workOrder.plannedEquipmentId ?? null;

  const writeSession = (target: WorkOrder, at: string, override: ControlOverride | null) => {
    startWork.write(
      toSessionRequest({
        workOrder: target,
        equipmentId: workEquipmentIdOf(target),
        startedAt: at,
        controlOverride: override,
        coWorkerIds: pendingCrew.map((worker) => worker.workerId),
      }),
    );
  };

  const submit = () => {
    if (selected === null || confirmedNo === null) return;
    if (isHeldSelected && !isResume && !isRestart) return;

    setChainError(null);

    submitAtRef.current ??= terminalNow(new Date());
    const at = submitAtRef.current;

    setWriteMode(isResume ? 'resume' : isRestart ? 'restart' : 'start');

    if (isResume) {
      resumeWork.write(toResumeBody(at));

      return;
    }

    if (workEquipmentIdOf(selected) === null) {
      writeSession(selected, at, null);

      return;
    }

    setAttempt({ at, workOrder: selected });
  };

  // 공정 「자재 확보 확인」을 켠 W/O 는 제품 1개분 자재가 있어야 시작한다(사용자 결정 2026-12-24). 확인을 못 하면 막지 않는다.
  const afterMaterialCheck = (next: () => void) => {
    if (selected === null || selected.materialReadyRequired !== true) {
      next();

      return;
    }

    const requestedId = selected.workOrderId;
    setIsCheckingMaterial(true);
    void checkResult({ workOrderId: requestedId, goodQty: 1, purpose: 'START' }).then((check) => {
      setIsCheckingMaterial(false);
      // 기다리는 동안 선택이 바뀌거나 풀렸으면 그 응답으로 시작하지 않는다 — 다른 W/O 가 시작될 수 있다.
      if (selectedIdRef.current !== requestedId) return;
      // 작업 시작 확인은 출고 기준이다(#2824 · 시작 전 투입을 막는 공정이 있다).
      const shortage = materialShortageOf(check);
      if (shortage !== null) setStartShortage(shortage.items);
      else next();
    });
  };

  const afterPreviousClosed = (next: () => void) => {
    if (selected === null) return;

    const requestedId = selected.workOrderId;
    setIsCheckingPrevious(true);
    void findPrevious(selected, selected.plannedEquipmentId ?? equipmentId, canCloseHere).then(
      (found) => {
        setIsCheckingPrevious(false);
        if (selectedIdRef.current !== requestedId) return;
        if (found === null) next();
        else setPrevious(found);
      },
    );
  };

  const checkScopeThenSubmit = () => {
    if (isOutsideScope) {
      setScopeWarnOpen(true);

      return;
    }

    submitAfterShiftCheck();
  };

  const submitAfterShiftCheck = () => {
    if (selected !== null && isOutsideShift(selected, selectedShift)) {
      setShiftWarnOpen(true);

      return;
    }

    submit();
  };

  const startSession = (override: ControlOverride | null) => {
    const target = attempt?.workOrder ?? null;

    setAttempt(null);

    if (target === null) {
      setChainError(t.result.notOpened);

      return;
    }

    writeSession(target, attempt?.at ?? submitAtRef.current ?? terminalNow(new Date()), override);
  };

  const forgetWrite = () => {
    setWriteMode(null);
    startWork.reset();
    resumeWork.reset();
    cancelStart.reset();
  };

  const clearSelection = () => {
    submitAtRef.current = null;
    setAttempt(null);
    setChainError(null);
    forgetWrite();
    setSelectedId(null);
  };

  const selectWorkOrder = (workOrder: WorkOrder) => {
    if (workOrder.workOrderId === selectedId) {
      clearSelection();

      return;
    }

    submitAtRef.current = null;
    setAttempt(null);
    setChainError(null);
    forgetWrite();
    setSelectedId(workOrder.workOrderId);

    if (confirmedNo === null) setWorkerDialogOpen(true);
  };

  const isContinue = block?.code === 'alreadyOpen' && selected !== null;

  const cancelSession = openSession.data ?? null;
  const canCancelStart =
    isContinue &&
    cancelSession !== null &&
    identity.terminalId !== null &&
    cancelSession.terminalId === identity.terminalId &&
    cancelSession.statusCode === 'RUNNING' &&
    cancelSession.sessionNo === 1;

  const remaining: { text: string } =
    block !== null && block.code !== 'alreadyOpen'
      ? block
      : closeNotice !== null
        ? { text: closeNotice }
        : (block ?? {
            text: isResume
              ? t.remaining.resume
              : isRestart
                ? t.remaining.restart
                : t.remaining.ready,
          });

  const selectionEquipmentText =
    isEquipmentMissing && selected !== null
      ? plannedEquipmentText(selected)
      : equipmentCode === null || equipmentCode.trim() === ''
        ? null
        : named(equipmentName, equipmentCode);

  const isTransientBlock =
    remaining.text === t.blocked.checking || remaining.text === t.resume.checking;
  const showBlockNote = block !== null && block.code === 'other' && !isTransientBlock;
  /* 마감 안내는 「선택한 작업지시」 안 주의 줄이 말한다 — 같은 글을 두 번 두지 않는다. */
  const isCloseNoticeDescription = !showBlockNote && remaining.text === closeNotice;
  const describeId = useId();

  return (
    <main className="pop-shell pop-ui ws-root" aria-label={t.title}>
      <PuScreen
        actionBar={
          <ActionBar
            mode={isContinue || isContinueOnly ? 'continue' : actionMode()}
            isBlocked={block !== null && !isContinue}
            describedBy={describeId}
            isSaving={
              isResume
                ? resumeWork.isSaving
                : startWork.isSaving || attempt !== null || isCheckingMaterial || isCheckingPrevious
            }
            onSubmit={() => {
              if (isContinue) {
                goToWorkStep(selected.workOrderId);

                return;
              }

              const mode = actionMode();
              if (mode === 'start') {
                afterPreviousClosed(() => {
                  afterMaterialCheck(checkScopeThenSubmit);
                });

                return;
              }
              if (mode === 'restart') {
                afterMaterialCheck(checkScopeThenSubmit);

                return;
              }

              submit();
            }}
            secondary={
              <>
                {canCancelStart && (
                  <PuButton
                    disabled={cancelStart.isSaving}
                    onClick={() => {
                      cancelStart.reset();
                      setCancelOpen(true);
                    }}
                  >
                    {t.actions.cancelStart}
                  </PuButton>
                )}
                {selected !== null && isRework(selected) ? (
                  <PuButton
                    onClick={() => {
                      void navigate(
                        `/pop/rework-results?workOrderId=${String(selected.workOrderId)}`,
                      );
                    }}
                  >
                    {t.actions.reworkResult}
                  </PuButton>
                ) : null}
              </>
            }
            leading={
              retryLabel === null ? undefined : (
                <PuButton onClick={gate.retry}>{retryLabel}</PuButton>
              )
            }
          />
        }
      >
        <PuCols variant="list" className="ws-cols">
          <WorkOrderList
            uomCodeOf={uomCodeOf}
            workOrders={rows}
            isAsked={listAsked}
            isLoading={listAsked && list.isPending}
            isError={list.isError}
            staleNotice={staleEquipmentNoticeOf(
              list.error,
              messages.popChrome.staleEquipment.fallback,
            )}
            onRestart={restartPop}
            total={list.data?.total}
            onNearEnd={() => {
              if (list.hasNextPage && !list.isFetching) void list.fetchNextPage();
            }}
            scope={scope}
            equipmentName={equipmentName?.trim() || equipmentCode?.trim() || null}
            equipmentText={
              equipmentCode === null || equipmentCode.trim() === ''
                ? null
                : named(equipmentName, equipmentCode)
            }
            otherEquipments={otherEquipments}
            onEquipmentPickerOpen={() => {
              setPickerOpened(true);
            }}
            isEquipmentMissing={isEquipmentMissing}
            isEquipmentUnknown={equipmentId === null && !isEquipmentMissing}
            selectedId={selectedId}
            onSelect={selectWorkOrder}
            onScopeChange={(next) => {
              if (next === scope) return;
              scopeCheckRef.current = true;
              setScope(next);
            }}
            onRetry={() => {
              void list.refetch();
            }}
            terminalEquipmentId={equipmentId}
            order={listOrder}
            onOrderChange={(next) => {
              scopeCheckRef.current = true;
              setListOrder(next);
            }}
            kind={kind}
            shifts={shifts.data}
            emergencyCount={emergencyList.isError ? undefined : emergencyList.data?.total}
            onKindChange={(next) => {
              scopeCheckRef.current = true;
              setSearchParams(
                (current) => {
                  const params = new URLSearchParams(current);
                  if (next === 'emergency') params.set(LIST_KIND_PARAM, EMERGENCY_KIND_VALUE);
                  else params.delete(LIST_KIND_PARAM);
                  return params;
                },
                { replace: true },
              );
            }}
          />

          <PuSection label={t.side.title} className="ws-side" bodyClassName="ws-side-body">
            {chainError !== null && <PuNote tone="bad">{chainError}</PuNote>}

            {writeError !== null && (
              <PuNote tone="bad">
                {isConflict(writeError)
                  ? writeMode === 'restart'
                    ? (serverReasonOf(writeError) ?? t.result.conflict)
                    : t.result.conflict
                  : [
                      writeMode === 'resume' ? t.result.resumeFailed : t.result.startFailed,
                      serverReasonOf(writeError),
                    ]
                      .filter((line) => line !== null)
                      .join(' ')}
              </PuNote>
            )}

            {cancelStart.error !== null && (
              <PuNote tone="bad">
                {[t.result.cancelStartFailed, serverReasonOf(cancelStart.error)]
                  .filter((line) => line !== null)
                  .join(' ')}
              </PuNote>
            )}

            {showBlockNote && (
              <PuNote tone="warn" id={describeId}>
                {remaining.text}
              </PuNote>
            )}

            <SelectionCard
              workOrder={selected}
              equipmentId={equipmentId}
              equipmentText={selectionEquipmentText}
              isEquipmentUnassigned={
                isEquipmentMissing && selected !== null && selected.plannedEquipmentId == null
              }
              uomCodeOf={uomCodeOf}
              closeNotice={closeNotice}
              closeNoticeId={isCloseNoticeDescription ? describeId : undefined}
              shift={selectedShift}
              workState={
                selected === null || openSession.data === undefined
                  ? null
                  : popWorkStateOf(openSession.data, selected.statusCode)
              }
            />

            {confirmedNo === null ? (
              <WorkerPanel
                isOpen={isWorkerDialogOpen}
                onOpenChange={setWorkerDialogOpen}
                onSubmit={setSubmittedNo}
                onDiscard={() => {
                  setSubmittedNo(null);
                }}
                onRetry={() => {
                  void lookup.refetch();
                }}
                isChecking={submittedNo !== null && confirmedNo === null && lookup.isFetching}
                error={workerError}
              />
            ) : (
              <CrewPanel
                members={crew}
                disabled={!isOnline || joinCrew.isSaving || leaveCrew.isSaving}
                error={crewError}
                onAdd={addCrew}
                onRemove={removeCrew}
              />
            )}

            {!showBlockNote && !isCloseNoticeDescription && (
              <span id={describeId} className="ws-visually-hidden">
                {remaining.text}
              </span>
            )}
          </PuSection>
        </PuCols>
      </PuScreen>

      {attempt !== null && confirmedNo !== null && (
        <PrecheckGate
          workOrderId={attempt.workOrder.workOrderId}
          workOrderNo={attempt.workOrder.workOrderNo}
          workOrderTypeCode={attempt.workOrder.workOrderTypeCode}
          equipmentId={workEquipmentIdOf(attempt.workOrder)}
          equipmentCode={
            equipmentId === null ? (attempt.workOrder.plannedEquipmentCode ?? null) : equipmentCode
          }
          equipmentName={
            equipmentId === null
              ? (localName(
                  attempt.workOrder.plannedEquipmentName,
                  attempt.workOrder.plannedEquipmentNameVi,
                ) ?? null)
              : equipmentName
          }
          plantId={terminal.data?.plantId ?? null}
          processId={attempt.workOrder.processId ?? soleProcessIdOf(identity.processes)}
          workerNo={confirmedNo}
          decidedAt={attempt.at}
          today={attempt.at.slice(0, 10)}
          isOnline={isOnline}
          onCleared={startSession}
          onCancel={() => {
            setAttempt(null);
          }}
        />
      )}

      {previous !== null && selected !== null && (
        <PreviousWorkOrderDialog
          previous={previous}
          workerNo={confirmedNo}
          terminalId={identity.terminalId}
          uomLabel={uomCodeOf(previous.workOrder.uomId) ?? ''}
          onClosed={() => {
            closedPreviousIdRef.current = previous.workOrder.workOrderId;
            puToast(t.previousWorkOrder.closed(previous.workOrder.workOrderNo));
            setPrevious(null);
            afterMaterialCheck(checkScopeThenSubmit);
          }}
          onStartAnyway={() => {
            setPrevious(null);
            afterMaterialCheck(checkScopeThenSubmit);
          }}
          onCancel={() => {
            setPrevious(null);
          }}
        />
      )}

      {scopeWarnOpen && selected !== null && (
        <ScopeWarningDialog
          workOrderNo={selected.workOrderNo}
          kind={isOtherEquipment(selected, equipmentId) ? 'equipment' : 'line'}
          plannedEquipment={plannedEquipmentText(selected)}
          terminalEquipment={
            equipmentCode === null || equipmentCode.trim() === ''
              ? null
              : named(equipmentName, equipmentCode)
          }
          onClose={() => {
            setScopeWarnOpen(false);
          }}
          onConfirm={() => {
            setScopeWarnOpen(false);
            submitAfterShiftCheck();
          }}
        />
      )}

      {startShortage !== null && (
        <MaterialShortageNotice
          items={startShortage}
          forStart
          onClose={() => {
            setStartShortage(null);
          }}
        />
      )}

      {shiftWarnOpen && selected !== null && selectedShift !== undefined && (
        <ShiftWarningDialog
          workOrderNo={selected.workOrderNo}
          shift={selectedShift}
          onClose={() => {
            setShiftWarnOpen(false);
          }}
          onConfirm={() => {
            setShiftWarnOpen(false);
            submit();
          }}
        />
      )}

      {cancelOpen && selected !== null && cancelSession !== null && (
        <CancelStartDialog
          workOrderNo={selected.workOrderNo}
          isSaving={cancelStart.isSaving}
          onClose={() => {
            setCancelOpen(false);
          }}
          onConfirm={() => {
            cancelStart.write({ workSessionId: cancelSession.workSessionId });
          }}
        />
      )}
    </main>
  );
};
