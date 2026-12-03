import type { ApiError, components } from '@omf-mes/api-client';
import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { PopSelect as Select } from '../../patterns/pop-select';

import { useApiClient } from '../../patterns/api-context';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  popGateDeniedText,
  popGateProcessId,
  popGateUnidentifiedText,
  usePopProcessGate,
} from '../../patterns/pop-process-gate';
import {
  PuActionBar,
  PuBand,
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuField,
  PuFlow,
  PuHelpButton,
  PuIcon,
  PuInput,
  PuKeypad,
  PuNote,
  PuPager,
  PuScreen,
  PuSection,
  PuUnit,
  applyKeypadKey,
  puToast,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import {
  drainReworkResults,
  enqueueReworkResult,
  pendingReworkResultCount,
  type DrainResult,
} from './outbox';
import {
  reworkResultKeys,
  useDispositionDecisions,
  useReworkDefectCodes,
  useReworkSource,
  useReworkSourceLot,
  useReworkWorkOrders,
} from './queries';
import {
  EMPTY_QUANTITIES,
  quantityTotal,
  quantityVerdict,
  readQuantity,
  reworkDispositionProgress,
  decidedOnText,
  toProductionResult,
  toTypedQuantity,
  type QuantityDrafts,
  type QuantityKey,
} from './result';
import { useFitCardCount } from './fit-cards';
import { useUomLookup } from './uom-lookup';
import { PopTopStatus } from '../../patterns/pop-top-status';
import { ListOrderFoot, listDateTimeText, type ListOrder } from '../../patterns/pop-list-order';
import './uniform.css';

type WorkOrder = components['schemas']['WorkOrder'];

const quantityKeys: QuantityKey[] = ['goodQty', 'defectQty', 'holdQty', 'scrapQty'];

/**
 * 구획 안 두 단계(#295): ① 실적 입력(양품·보류·폐기) › ② 불량 등록(불량 수량·불량 코드).
 *
 * ⭐ 차례대로만 간다(사용자 지시 2026-11-19 — 생산 작업과 같은 모양). ① [확인] → ②, ② [이전] → ①.
 *    저장 요청 하나(`POST /production/production-results`)가 불량 수량까지 싣기 때문에
 *    저장은 ②의 [실적 저장]에서 한 번만 나간다 — ① [확인]은 서버를 부르지 않는다.
 */
type Step = 'input' | 'defect';

const STEP_KEYS: Record<Step, QuantityKey[]> = {
  input: ['goodQty', 'holdQty', 'scrapQty'],
  defect: ['defectQty'],
};

/**
 * 서버가 실적을 받았으면 W/O 목록은 바로 다시 읽고, 처분 잔량은 낡음 표시만 한다(omf-all-around#388).
 * ⚠ 잔량을 바로 다시 읽으면 화면에 남은 저장 수량이 줄어든 잔량과 견줘져 「초과」로 보인다 —
 *    [입력 초기화]나 W/O 를 다시 고를 때 새로 읽는다.
 */
const refreshAfterDrain = (queryClient: QueryClient, result: DrainResult): void => {
  if (result.accepted === 0) return;
  void queryClient.invalidateQueries({ queryKey: reworkResultKeys.list });
  void queryClient.invalidateQueries({
    queryKey: reworkResultKeys.dispositionsAll,
    refetchType: 'none',
  });
};

export const ReworkResultRegisterScreen = () => {
  const t = messages.reworkResultRegister;
  /* 수량 칸 id 앞붙이. */
  const titleId = useId();
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const identity = usePopIdentity();
  const [listPage, setListPage] = useState(1);
  const [folded, setFolded] = useState(false);
  /* 목록 구획 높이에 들어가는 건수(#295 · 구획 안 스크롤 없음) — 배포된 쪽의 요청 크기가 된다. */
  const listRef = useRef<HTMLDivElement>(null);
  /* 고른 카드 한 장을 늘 큰 카드로 잡고 나머지는 접힌 카드로 센다 — 고르기 전·후 건수가 같다. */
  const [listTotals, setListTotals] = useState({ releasedTotal: 0, plannedTotal: 0 });
  const pageSize = useFitCardCount(listRef, listTotals, { fallback: 4 });
  /* 목록 정렬 [최신순 | 오래된순] — 계획 시작 일시(사용자 지시 2026-11-19). 배포된 것 먼저는 그대로 둔다. */
  const [listOrder, setListOrder] = useState<ListOrder>('newest');
  const { open: releasedOrders, planned: plannedOrders } = useReworkWorkOrders(
    listPage,
    pageSize,
    listOrder,
  );
  /*
   * 배포된 것 뒤에 **배포 전**을 잇는다 — 고를 수 있는 것이 위에 선다. 배포 전 줄은 표식만
   * 달고 고르지 못한다(서버가 그 상태의 실적을 받지 않는다 · omf-all-around#47).
   *
   * ⭐ 배포 전 줄은 배포된 줄이 끝난 «다음 자리»부터 잇는다(#295). 쪽 크기가 구획 높이로 정해져
   *    한 쪽에 더 얹으면 넘친다 — 배포된 줄이 다 찬 쪽 뒤로 이어 쪽을 나눈다.
   */
  const releasedItems = releasedOrders.data?.items ?? [];
  const releasedTotal = releasedOrders.data?.page.total ?? 0;
  const plannedAll = plannedOrders.data?.items ?? [];
  const plannedStart = Math.max(0, (listPage - 1) * pageSize - releasedTotal);
  const plannedRows =
    releasedOrders.isSuccess && listPage * pageSize > releasedTotal
      ? plannedAll.slice(plannedStart, plannedStart + Math.max(0, pageSize - releasedItems.length))
      : [];
  const plannedIds = new Set(plannedRows.map((row) => row.workOrderId));
  const rows = [...releasedItems, ...plannedRows];
  const listTotal = releasedTotal + plannedAll.length;
  useEffect(() => {
    setListTotals((prev) =>
      prev.releasedTotal === releasedTotal && prev.plannedTotal === plannedAll.length
        ? prev
        : { releasedTotal, plannedTotal: plannedAll.length },
    );
  }, [releasedTotal, plannedAll.length]);
  const listPages = Math.max(1, Math.ceil(listTotal / Math.max(1, pageSize)));
  /* 쪽 크기가 커져 쪽 수가 줄면 마지막 쪽으로 맞춘다 — 빈 쪽이 남지 않게. */
  const isListLoaded = releasedOrders.isSuccess && plannedOrders.isSuccess;
  useEffect(() => {
    if (isListLoaded && listPage > listPages) setListPage(listPages);
  }, [isListLoaded, listPage, listPages]);
  const defectCodeId = useId();
  /*
   * 작업지시 목록의 [재작업 실적 등록]은 그 W/O 를 `?workOrderId=` 로 실어 온다(#295) — 처음 한 번 고른 채로 연다.
   * 지금 쪽 목록에 없으면 고른 것이 없는 것과 같다(상세가 서지 않는다).
   */
  const [searchParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const id = Number(searchParams.get('workOrderId'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [step, setStep] = useState<Step>('input');
  /**
   * 지금 치고 있는 칸 — 오른쪽 키패드의 대상. 단계를 바꾸면 그 단계의 첫 칸이 된다(#295).
   */
  const [activeKey, setActiveKey] = useState<QuantityKey>('goodQty');
  const [drafts, setDrafts] = useState<QuantityDrafts>(EMPTY_QUANTITIES);
  /* 고른 불량 코드(`defectCodeId` 문자열). 비어 있으면 `null`. */
  const [defectCode, setDefectCode] = useState<string | null>(null);
  const defectCodes = useReworkDefectCodes();
  const [queued, setQueued] = useState(false);
  const [queueError, setQueueError] = useState(false);
  /** 서버가 거부한 까닭. 거부가 없으면 null */
  const [rejection, setRejection] = useState<ApiError | null>(null);
  const [pendingCount, setPendingCount] = useState(pendingReworkResultCount);
  const [isOnline, setIsOnline] = useState(() => globalThis.navigator.onLine);

  /*
   * 고른 W/O — 지금 쪽 목록에서 찾는다. 쪽 크기가 바뀌어 그 카드가 다른 쪽으로 밀려도 고른 것을 놓지 않게
   * 마지막으로 찾은 것을 붙든다(목록에서 처음부터 못 찾은 W/O 는 종전처럼 고른 것이 없는 것과 같다).
   */
  const foundSelected = rows.find((row) => row.workOrderId === selectedId) ?? null;
  const [heldSelected, setHeldSelected] = useState<WorkOrder | null>(null);
  useEffect(() => {
    if (foundSelected !== null) setHeldSelected(foundSelected);
  }, [foundSelected]);
  const selected =
    foundSelected ?? (heldSelected?.workOrderId === selectedId ? heldSelected : null);
  const nonconformanceId = selected?.reworkSourceNonconformanceId ?? null;
  const source = useReworkSource(nonconformanceId);
  const dispositions = useDispositionDecisions(nonconformanceId);
  const sourceLot = useReworkSourceLot(selected?.reworkSourceLotId ?? null);
  /*
   * 고른 W/O 의 공정으로 「실적 입력」을 판정한다 — 단말에 공정이 여럿이어도 그 W/O 가 어느 공정의
   * 일인지 안다. 고르기 전에는 판정할 공정이 없으므로 막지도 말하지도 않는다.
   */
  const selectedWorkOrder: WorkOrder | null = selected;
  const gate = usePopProcessGate({
    terminalId: identity.terminalId,
    processId: popGateProcessId(selectedWorkOrder?.processId, identity.processes),
    workOrder: { processName: selectedWorkOrder?.processName ?? null },
    flag: 'canInputResult',
  });
  const uom = useUomLookup();
  const progress = reworkDispositionProgress(dispositions.data?.items ?? []);
  /* 이 화면이 보이는 처분은 «재작업» 한 건이다 — 다른 유형은 이 W/O 의 근거가 아니다. */
  const reworkDecision =
    dispositions.data?.items.find((item) => item.dispositionTypeCode === 'REWORK') ?? null;
  const total = quantityTotal(drafts);
  const verdict = quantityVerdict(total, progress.remaining);
  const remaining = Math.max(0, progress.remaining - total);
  const uomLabel = selected === null ? '' : (uom.labelOf(selected.uomId) ?? '');
  const allowsDecimal = selected !== null && uom.decimalScaleOf(selected.uomId) > 0;
  useEffect(() => {
    setDrafts(EMPTY_QUANTITIES);
    /* 다른 작업지시로 옮기면 고른 불량 코드도 버린다(리뷰) — 앞 W/O 의 코드로 필수 검사를 넘지 않게. */
    setDefectCode(null);
    setQueued(false);
    setQueueError(false);
    setRejection(null);
    setStep('input');
    setActiveKey('goodQty');
  }, [selectedId]);
  useEffect(() => {
    const drain = () => {
      setIsOnline(true);
      void drainReworkResults(client)
        .then((result) => {
          setPendingCount(pendingReworkResultCount());
          setRejection(result.lastRejection);
          if (result.rejected > 0) setQueued(false);
          refreshAfterDrain(queryClient, result);
        })
        .catch(() => setPendingCount(pendingReworkResultCount()));
    };
    const offline = () => setIsOnline(false);
    if (globalThis.navigator.onLine) drain();
    globalThis.addEventListener('online', drain);
    globalThis.addEventListener('offline', offline);
    return () => {
      globalThis.removeEventListener('online', drain);
      globalThis.removeEventListener('offline', offline);
    };
  }, [client, queryClient]);
  const gateReason = ((): string | null => {
    if (selected === null) return null;
    switch (gate.verdict) {
      case 'unidentified':
        return popGateUnidentifiedText(t.gateUnidentified, null);
      case 'checking':
        return t.gateChecking;
      case 'unavailable':
        return t.gateUnavailable;
      case 'denied':
        return popGateDeniedText(gate, 'canInputResult');
      case 'allowed':
        return null;
    }
  })();
  /*
   * ⚠ **고를 목록이 없으면 필수로 막지 않는다**(리뷰 M1). 조회 실패·0건에 막으면 저장이 영영
   *    열리지 않는다 — 고른 코드는 아직 서버로 가지도 않는다. 칸 아래가 그 사정을 말하고 다시 부른다.
   */
  const defectCodeOptions = defectCodes.data?.items ?? [];
  const defectCodesUnavailable =
    defectCodes.isError || (defectCodes.isSuccess && defectCodeOptions.length === 0);
  const defectCodeRequired = readQuantity(drafts.defectQty) > 0 && !defectCodesUnavailable;
  const defectCodeMissing = defectCodeRequired && defectCode === null;
  const canSave =
    selected !== null &&
    source.isSuccess &&
    dispositions.isSuccess &&
    progress.remaining > 0 &&
    (verdict === 'partial' || verdict === 'complete') &&
    /* ⭐ 불량이 있으면 불량 코드가 필수다(스펙 §5-3 · 사용자 지시 2026-09-17). */
    !defectCodeMissing &&
    gateReason === null &&
    /* 사번이 없어 막힌 사유는 화면 맨 위 공용 띠가 말한다(사용자 지시 2026-09-17). */
    identity.workerNo !== null &&
    !queued;
  /*
   * ① [확인] — 저장 전 단계라 합계 «넘침»과 저장을 막는 사정만 본다. 합계 0 은 막지 않는다 —
   * 불량 수량이 ②에서 합계를 채울 수 있다(불량만 있는 실적도 지금 저장된다). 저장 조건은 ②의 `canSave` 그대로.
   */
  const canConfirm =
    selected !== null &&
    source.isSuccess &&
    dispositions.isSuccess &&
    progress.remaining > 0 &&
    verdict !== 'exceeded' &&
    gateReason === null &&
    identity.workerNo !== null &&
    !queued;
  const save = () => {
    if (!canSave || selected === null || identity.workerNo === null) return;
    try {
      enqueueReworkResult(identity.workerNo, toProductionResult(selected, drafts, new Date()));
    } catch {
      setQueueError(true);
      return;
    }
    setQueueError(false);
    setPendingCount(pendingReworkResultCount());
    setQueued(true);
    /* 결과는 아래 가운데 알림으로(규칙 13 · #295). 저장 뒤 다시 누르지 못하게 `queued` 가 막는다. */
    puToast(t.queued);
    if (globalThis.navigator.onLine) {
      void drainReworkResults(client)
        .then((result) => {
          setPendingCount(pendingReworkResultCount());
          setRejection(result.lastRejection);
          if (result.rejected > 0) setQueued(false);
          refreshAfterDrain(queryClient, result);
        })
        .catch(() => setPendingCount(pendingReworkResultCount()));
    }
  };
  /**
   * 「입력 초기화」가 열리는 조건 — **되돌릴 것이 있을 때만**.
   *
   * ⭐ **지우는 것과 짝을 맞춘다.** `reset` 은 수량뿐 아니라 저장 결과·오류 표시도 함께
   * 걷으므로, 저장 직후처럼 수량이 비고 진술만 남은 자리에서도 열려 있어야 한다.
   */
  const hasSomethingToReset =
    selected !== null &&
    (quantityKeys.some((key) => drafts[key] !== '') || queued || queueError || rejection !== null);

  const goStep = (next: Step) => {
    setStep(next);
    setActiveKey(STEP_KEYS[next][0] ?? 'goodQty');
  };

  const reset = () => {
    setDrafts(EMPTY_QUANTITIES);
    setDefectCode(null);
    setQueued(false);
    setQueueError(false);
    setRejection(null);
    goStep('input');
    /* 저장 뒤 낡음 표시된 처분 잔량을 이제 새로 읽는다(omf-all-around#388). */
    void queryClient.refetchQueries({
      queryKey: reworkResultKeys.dispositionsAll,
      type: 'active',
      stale: true,
    });
  };

  const setDraft = (key: QuantityKey, value: string) => {
    setDrafts((current) => ({ ...current, [key]: value }));
  };

  /* 카드의 「계획 시작」 줄 — 목록 정렬 기준(사용자 지시 2026-11-19). 값이 없으면 줄을 두지 않는다. */
  const plannedStartOf = (row: WorkOrder) => {
    const at = listDateTimeText(row.plannedStartAt);

    return at === null ? null : (
      <>
        <span>{t.list.plannedStart}</span>
        <b className="w">{at}</b>
      </>
    );
  };

  /* ── 왼쪽: 재작업 작업지시 목록 ── */
  const listSection = (
    <PuSection
      title={t.workOrders}
      fold={{ label: t.workOrders, folded, onChange: setFolded }}
      split
    >
      <div ref={listRef} className="pu-list pu-fit rwu-list">
        {(releasedOrders.isError || plannedOrders.isError) && (
          <PuNote tone="bad">
            <b>{t.loadError}</b>{' '}
            <span>{serverReasonOf(toApiError(releasedOrders.error ?? plannedOrders.error))}</span>
          </PuNote>
        )}
        {releasedOrders.isSuccess && plannedOrders.isSuccess && listTotal === 0 && (
          <PuEmpty icon="list" title={t.empty} />
        )}
        {rows.map((row) => {
          const qty = t.qtyWithUom(String(row.orderQty), uom.labelOf(row.uomId) ?? '');

          if (plannedIds.has(row.workOrderId)) {
            /* 배포 전 — 고를 수 없다. 왜 못 고르는지 그 자리에서 말한다. */
            return (
              <div key={`p-${String(row.workOrderId)}`} className="pu-item rwu-item is-dim">
                <div className="pu-item-top">
                  <span className="no">{row.workOrderNo}</span>
                  <span className="chips">
                    <PuChip>{t.list.plannedChip}</PuChip>
                  </span>
                </div>
                <div className="pu-item-sub rwu-sub">
                  <span>{t.list.item}</span>
                  <b>{row.itemCode ?? `#${String(row.itemId)}`}</b>
                  <span>{t.list.qty}</span>
                  <b>{qty}</b>
                  {plannedStartOf(row)}
                  <span>{t.list.status}</span>
                  <span className="w">{t.notReleased}</span>
                </div>
              </div>
            );
          }

          const isSelected = row.workOrderId === selectedId;
          /* 고른 작업지시는 지금 넣는 수량까지 더해 진행 막대가 따라 움직인다. */
          const current = Math.min(total, progress.remaining);
          const over = verdict === 'exceeded';
          const done = progress.completed + current;
          const pct = Math.min(100, (done / Math.max(progress.target, 1)) * 100);

          return (
            <button
              key={row.workOrderId}
              type="button"
              className={`pu-item rwu-item${isSelected ? ' is-selected' : ''}`}
              aria-pressed={isSelected}
              /* 고른 줄을 한 번 더 누르면 고르기를 푼다(사용자 지시 2026-11-24). */
              onClick={() =>
                setSelectedId((current) => (current === row.workOrderId ? null : row.workOrderId))
              }
            >
              <div className="pu-item-top">
                <span className="no">{row.workOrderNo}</span>
                <span className="chips">
                  <PuChip tone="info">{t.list.reworkChip}</PuChip>
                </span>
              </div>
              <div className="pu-item-sub rwu-sub">
                <span>{t.list.item}</span>
                <b>{row.itemCode ?? `#${String(row.itemId)}`}</b>
                {isSelected && reworkDecision !== null ? (
                  <>
                    <span>{t.list.disposition}</span>
                    <b>
                      {t.qtyWithUom(
                        String(reworkDecision.decisionQty),
                        uom.labelOf(reworkDecision.uomId) ?? '',
                      )}
                    </b>
                  </>
                ) : (
                  <>
                    <span>{t.list.qty}</span>
                    <b>{qty}</b>
                  </>
                )}
                {plannedStartOf(row)}
                {isSelected && sourceLot.data !== undefined && (
                  <>
                    <span>{t.list.sourceLot}</span>
                    <b className="w">{sourceLot.data.lot.lotNo}</b>
                  </>
                )}
                {isSelected && source.data !== undefined && (
                  <>
                    <span>{t.list.nonconformance}</span>
                    <b className="w">{source.data.description}</b>
                  </>
                )}
                {isSelected && dispositions.isSuccess && (
                  <>
                    <span>{t.list.progress}</span>
                    <span className="w rwu-prog">
                      <b>{t.progressValue(String(done), String(progress.target), uomLabel)}</b>
                      <span className="pu-progress">
                        <i className={over ? 'is-over' : undefined} style={{ width: `${pct}%` }} />
                      </span>
                    </span>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
      <ListOrderFoot
        order={listOrder}
        onOrder={(next) => {
          /* 정렬을 바꾸면 첫 쪽부터 — 쪽을 넘길 때처럼 고른 것을 놓는다. */
          setSelectedId(null);
          setListPage(1);
          setListOrder(next);
        }}
        showOrder={listTotal > 0}
      >
        <PuPager
          total={listTotal}
          page={listPage}
          pages={listPages}
          label={t.pageNav}
          onPage={(page) => {
            /* 쪽을 넘기면 고른 것을 놓는다 — 다른 쪽의 지시가 상세에 남지 않게 한다. */
            setSelectedId(null);
            setListPage(page);
          }}
        />
      </ListOrderFoot>
    </PuSection>
  );

  /* ── 가운데: 단계 줄 · 정보 띠 · 안내 · 수량 칸 ── */
  /* 비었을 때는 안내 줄을 세우지 않는다 — 꺼진 [실적 저장]이 이미 말한다(사용자 지시 2026-11-19). */
  const verdictNote =
    selected === null || !dispositions.isSuccess
      ? null
      : verdict === 'exceeded'
        ? { tone: 'bad' as const, text: t.exceeded(progress.remaining, uomLabel) }
        : verdict === 'partial'
          ? { tone: 'warn' as const, text: t.partial(remaining, uomLabel) }
          : null;

  const quantityField = (key: QuantityKey) => {
    const inputId = `${titleId}-${key}`;

    return (
      <PuField key={key} label={t.quantities[key]} htmlFor={inputId}>
        <div className="pu-row">
          <PuInput
            id={inputId}
            numeric
            placeholder="0"
            value={drafts[key]}
            target={activeKey === key}
            inputMode="decimal"
            autoComplete="off"
            /* 칸을 누르면 오른쪽 키패드의 대상이 이 칸이 된다. */
            onFocus={() => setActiveKey(key)}
            onClick={() => setActiveKey(key)}
            /*
             * ⭐ **키보드로도 친다**(사용자 지시 2026-09-17). 친 값은 키패드와 같은 규칙으로 거른다 —
             *    숫자만, 소수점은 단위가 허락할 때 하나만.
             */
            onChange={(event) => setDraft(key, toTypedQuantity(event.target.value, allowsDecimal))}
          />
          {uomLabel !== '' && <PuUnit>{uomLabel}</PuUnit>}
        </div>
      </PuField>
    );
  };

  const centerSection =
    selected === null ? (
      <PuSection title={t.steps.input}>
        <PuEmpty icon="list" title={t.pickTitle} hint={t.pickHint} />
      </PuSection>
    ) : (
      /* 단계 이름은 단계 줄이 이미 보인다 — 구획 제목을 겹쳐 쓰지 않는다(사용자 지시 2026-11-19). */
      <PuSection
        label={step === 'defect' ? t.steps.defect : t.steps.input}
        head={
          <PuFlow
            label={t.steps.label}
            current={step === 'defect' ? 1 : 0}
            steps={[
              /* 끝난 ①로는 눌러 돌아간다(값은 남는다). */
              {
                label: t.steps.input,
                done: step === 'defect',
                onGo: step === 'defect' ? () => goStep('input') : undefined,
              },
              /* ⛔ 단계 줄로 앞질러 가지 않는다 — ②는 ① [확인]으로만 간다(사용자 지시 2026-11-19). */
              { label: t.steps.defect },
            ]}
          />
        }
        meta={
          <>
            <PuChip tone={verdict === 'exceeded' ? 'bad' : verdict === 'complete' ? 'ok' : 'info'}>
              {`${t.total} ${String(total)} / ${String(progress.remaining)}`}
            </PuChip>
            <PuHelpButton title={t.helpTitle} closeLabel={t.helpConfirm}>
              <p className="pu-dialog-text">{t.reworkHint}</p>
              <p className="pu-dialog-text">{t.lotHint}</p>
            </PuHelpButton>
          </>
        }
      >
        <PuBand
          grid={3}
          label={t.workOrders}
          items={[
            {
              wide: true,
              label: (
                <>
                  <PuIcon name="list" />
                  {t.sourceLot}
                </>
              ),
              /* ⚠ 계약이 LOT 을 `lot` 아래에 감싸 준다 — 겉 응답이 곧 LOT 이 아니다. */
              value:
                sourceLot.data === undefined
                  ? t.unknown
                  : t.sourceLotValue(
                      sourceLot.data.lot.lotNo,
                      String(sourceLot.data.lot.initialQty),
                      uom.labelOf(sourceLot.data.lot.uomId) ?? '',
                    ),
            },
            {
              wide: true,
              label: (
                <>
                  <PuIcon name="check" />
                  {t.disposition}
                </>
              ),
              value:
                reworkDecision === null
                  ? t.unknown
                  : t.dispositionValue(
                      String(reworkDecision.decisionQty),
                      uom.labelOf(reworkDecision.uomId) ?? '',
                      decidedOnText(reworkDecision.decidedAt),
                    ),
            },
            {
              wide: true,
              label: (
                <>
                  <PuIcon name="warn" />
                  {t.nonconformance}
                </>
              ),
              value:
                source.data === undefined
                  ? t.unknown
                  : t.nonconformanceValue(source.data.nonconformanceNo, source.data.description),
            },
          ]}
        />
        {(source.isError || dispositions.isError) && (
          <PuNote tone="bad">
            <b>{t.loadError}</b>{' '}
            <span>{serverReasonOf(toApiError(source.error ?? dispositions.error))}</span>
          </PuNote>
        )}
        {verdictNote !== null && <PuNote tone={verdictNote.tone}>{verdictNote.text}</PuNote>}
        {gateReason !== null && <PuNote tone="warn">{gateReason}</PuNote>}
        {queueError && <PuNote tone="bad">{t.queueError}</PuNote>}
        {rejection !== null && (
          <PuNote tone="bad">
            <b>{t.rejected}</b> <span>{serverReasonOf(rejection) ?? t.rejectedHint}</span>
          </PuNote>
        )}
        {/* 칸이 셋이면 한 줄에 셋, 불량 단계는 불량 수량과 불량 코드를 한 줄에(사용자 지시 2026-11-19). */}
        <div className={STEP_KEYS[step].length === 3 ? 'pu-grid3' : 'pu-grid2'}>
          {STEP_KEYS[step].map(quantityField)}
          {step === 'defect' && (
            <PuField label={t.defectCode} htmlFor={defectCodeId} required={defectCodeRequired}>
              <Select
                id={defectCodeId}
                options={defectCodeOptions.map((code) => ({
                  value: String(code.defectCodeId),
                  label: `${code.defectCode} ${code.defectName}`,
                }))}
                value={defectCode}
                onChange={setDefectCode}
                invalid={defectCodeMissing}
                placeholder={
                  defectCodes.isSuccess && defectCodeOptions.length === 0
                    ? t.defectCodeEmpty
                    : t.defectCodePlaceholder
                }
                disabled={defectCodeOptions.length === 0}
              />
              {defectCodes.isError && (
                <PuNote
                  tone="warn"
                  action={
                    <PuButton size="sm" onClick={() => void defectCodes.refetch()}>
                      {t.defectCodeRetry}
                    </PuButton>
                  }
                >
                  {t.defectCodeLoadFailed}
                </PuNote>
              )}
            </PuField>
          )}
        </div>
      </PuSection>
    );

  /* ── 오른쪽: 수량 키패드(생산 작업과 같은 「수량」 구획) ── */
  const keypadSection = (
    <PuSection
      title={t.keypad.title}
      meta={uomLabel === '' ? undefined : t.keypad.unit(uomLabel)}
      disabled={selected === null}
    >
      <PuKeypad
        targetLabel={selected === null ? null : t.quantities[activeKey]}
        decimal={allowsDecimal}
        disabled={selected === null}
        onKey={(key) => {
          setDrafts((current) => ({
            ...current,
            [activeKey]: applyKeypadKey(current[activeKey], key, { decimal: allowsDecimal }),
          }));
        }}
        onClearAll={() => setDraft(activeKey, '')}
      />
    </PuSection>
  );

  return (
    <main className="pop-ui rwu-root" aria-label={t.title}>
      <PopTopStatus>
        {/* 연결은 공통 메뉴 맨 위 줄이 모든 화면에 같게 보인다(#291) — 여기서는 미전송이 있을 때만 알린다. */}
        {pendingCount > 0 && (
          <Chip variant="status" size="md" status="warning">
            {t.pending(pendingCount)}
          </Chip>
        )}
      </PopTopStatus>

      {/* ⭐ 사번 미확인은 모든 POP 화면이 같은 맨 위 띠로 말한다(사용자 지시 2026-09-17). */}
      <PopWorkerMissingBanner workerNo={identity.workerNo} />

      <PuScreen
        actionBar={
          <PuActionBar>
            {/* ① [입력 초기화] + [확인] · ② [이전] + [실적 저장](생산 작업과 같은 모양 · 사용자 지시 2026-11-19). */}
            {step === 'input' ? (
              <>
                <PuButton icon="reset" disabled={!hasSomethingToReset} onClick={reset}>
                  {t.reset}
                </PuButton>
                <PuButton variant="primary" disabled={!canConfirm} onClick={() => goStep('defect')}>
                  {t.confirm}
                </PuButton>
              </>
            ) : (
              <>
                <PuButton onClick={() => goStep('input')}>{t.prev}</PuButton>
                <PuButton variant="primary" disabled={!canSave} onClick={save}>
                  {t.save}
                </PuButton>
              </>
            )}
          </PuActionBar>
        }
      >
        <PuCols variant="lk">
          {listSection}
          {centerSection}
          {keypadSection}
        </PuCols>
      </PuScreen>
    </main>
  );
};
