import { isForbidden } from '@omf-mes/api-client';
import { messages, named } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { josa } from '../../patterns/josa';
import { describeLoadError } from '../../patterns/load-error-banner';
import { PopHeader } from '../../patterns/pop-header';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  popGateProcessId,
  usePopProcessGate,
  usePopWorkOrder,
  usePopWorkOrderProcess,
} from '../../patterns/pop-process-gate';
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
  useIssuedLots,
  useReceiptLines,
  useRecordedConsumptions,
  useRecordedLotLabels,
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
  type ScanDraft,
  type ScannedMaterial,
  type InputPath,
  type ScanOutcome,
  type WipLotInfo,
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
import { CancelStartButton } from '../work-start/cancel-start-button';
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

/** 못 받은 값. 지어내지 않는다. */
const DASH = '—';

/** 앞 공정 「10 가공」(피처 018 — 반제품 목록 창 머리). */
const wipSourceLabel = (source: { operationSeq: number; processName: string }): string =>
  `${String(source.operationSeq)} ${source.processName}`.trim();

const QTY_FORMAT = new Intl.NumberFormat('ko-KR');

/** 스캔 한 번의 결과를 사람의 말로 옮긴다. 실패도 성공과 **같은 자리**에 선다. */
/**
 * 스캔 한 번의 결과 — **무게까지 함께 정한다.**
 *
 * ⭐ **성공과 실패가 같은 모양이면 실패를 놓친다.** 이 화면 사용자는 손과 눈이 자재에 가 있고
 * 연달아 읽는다. 다섯 결과가 모두 같은 회색 한 줄이던 때는 「찾을 수 없습니다」가 「담았습니다」와
 * 구분되지 않아 **담긴 줄 알고 넘어갈** 수 있었다 — 이 슬라이스가 다른 자리에서 계속 경계해 온
 * 바로 그 형태다(`scan-field.tsx` 머리말 「읽었다고 믿고 넘어간다」).
 */
const describeOutcome = (
  outcome: ScanOutcome,
  /** 상태 코드를 사람이 읽는 말로 옮긴다. 화면이 그 말을 지어내지 않는다. */
  describeStatus: (code: string) => string,
  /** LOT 번호의 품목 이름(C-21 대상은 이름으로). 모르면 품목 코드나 LOT 번호. */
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
    /* 담기지 «않았다» — 실패는 아니지만 그냥 넘어가면 같은 것을 또 읽는다. */
    case 'duplicate':
      return {
        tone: 'warning',
        text: t.scan.outcomes.duplicate(josa(itemOfLotNo(outcome.lotNo), '은/는')),
      };
    /*
     * 담기 전에 막은 것이다(스펙 §6 R37). 다 담고 수량까지 넣은 뒤 서버에 거부당하는
     * 헛수고를 여기서 끊는다. 서버 거부는 그대로 둔다 — 최종 판정은 서버다.
     */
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
    /* 대기 · 폐기 자재 관리 LOT — 담지 않고 투입도 요청하지 않는다(005 US1-6). 모바일과 같은 말이다. */
    case 'blocked-lifecycle':
      return {
        tone: 'error',
        text:
          outcome.lifecycle === 'WAITING' ? t.scan.outcomes.waitingLot : t.scan.outcomes.voidedLot,
      };
    /*
     * 「자재 투입 스캔」 끔 공정에서 읽은 자재 LOT(피처 018 FR-015) — 담지 않고 서버와 같은 문구로 말한다. 다음 스캔이
     * 반제품이면 그대로 받는다.
     */
    case 'material-scan-off':
      return {
        tone: 'error',
        text: t.inputScanOff.materialRejected(josa(outcome.lotNo, '은/는')),
      };
    /* 이 작업지시로 출고되지 않은 자재 LOT(omf-all-around#480) — 담지 않고 서버와 같은 문구로 말한다. */
    case 'not-issued':
      return { tone: 'error', text: t.scan.outcomes.notIssued };
    case 'ambiguous':
      return { tone: 'warning', text: t.scan.outcomes.ambiguous(outcome.count) };
    case 'not-found':
      /* 못 찾은 것만 코드를 담는다 — 오타 확인이 실제로 필요한 유일한 경우다. */
      return { tone: 'error', text: t.scan.outcomes.notFound(outcome.code) };
  }
};

/**
 * P-02-03 자재 투입 — **POP(현장 단말) 화면이라 관리웹 셸을 쓰지 않는다.**
 *
 * 유형: T-P-W 작업형의 투입 탭. 머리줄(현재 W/O와 공정), 본문 좌우 2단(왼쪽 투입 자재: 스캔 칸과
 *       자재 목록, 오른쪽 투입 수량: 고른 LOT의 편집 영역), 하단 동작 바(「남은 일」과 주 동작 하나).
 *       자재 목록은 수령한 LOT(계획 대비 수령)과 스캔해 담은 LOT을 한 줄씩 보인다(PI-04).
 * 이탈: T-P-W 왼쪽 세로 작업 탭을 두지 않는다(작업 탭은 POP 작업 화면 전체를 함께 바꾸는 셸 작업,
 *       PI-01). C-11 머리줄을 화면이 조립한다(공용 `patterns/pop-header`, 작업 시작과 같음).
 *       C-5 단계 표시를 두지 않는다(LOT마다 스캔, 수량, 기록을 반복한다, PI-03).
 *
 * 작업 순서: 자재 목록에서 받은 자재 확인 → LOT 라벨(필요하면 금형 코드) 스캔 → 담긴 LOT의 투입 수량과
 * [투입 등록](저장은 이것 하나) → 하단 바 [생산 작업으로].
 *
 * ⛔ **판정을 화면이 대신하지 않는다.** 오투입(BOM 정합), 자재 상태(Hold, 불량), 단말 게이팅은
 * 서버 몫이다. 화면은 읽은 것을 보이고 서버가 거절하면 그 말을 옮긴다.
 *
 * ⭐ **단말 게이팅은 미리 판정한다**(스펙 §5-1). 진입 시 `canInputMaterial`을 읽어 [투입 등록]과
 * 하단 바 [생산 작업으로]를 잠근다. 다만 그 잠금은 오조작을 줄이는 장치이지 집행이 아니다 — 집행은 서버의 403이고,
 * 오프라인 큐로 들어온 투입은 이 화면을 지나지 않는다.
 */
/**
 * 자동 투입을 하지 않고 직접 입력으로 돌리는 까닭(PI-28). `wipUnknown` 은 공정 반제품의 남은 수량을 받지
 * 못한 것이다(피처 016).
 */
type ManualReason = 'unknown' | 'none' | 'unit' | 'wipUnknown';

/** 직접 입력의 까닭 한 줄. */
const manualReasonText = (reason: ManualReason | null): string =>
  reason === null
    ? t.scanned.manualDefault
    : reason === 'wipUnknown'
      ? t.wip.unknown
      : t.scanned.manualReasons[reason];

/** 이 화면에서 큐에 담은 투입 한 건. `occurredAt`은 본문 그대로라 서버 응답, 거부와 맞출 수 있다. */
interface LocalRecord {
  lotId: number;
  qty: number;
  uomId: number;
  occurredAt: string;
}

export const MaterialInputScanScreen = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  /* 생산 작업의 [추가 투입]으로 왔는가 — 그때는 [작업 시작 취소]를 두지 않는다(omf-all-around#484). */
  const isExtraInput =
    (useLocation().state as { extraInput?: boolean } | null)?.extraInput === true;
  const workOrderId = readWorkOrderId(searchParams);
  /* 단말, 공정, 사번은 셸이 아는 것이라 주소가 아니라 컨텍스트로 온다(`patterns/pop-identity`). */
  const identity = usePopIdentity();
  const { terminalId, processes, equipment } = identity;
  const workerSession = useWorkerSession();
  /*
   * 귀속 사번. 셸이 내려 준 값이 먼저이고, 이 화면의 사번 입력 창으로 정한 값(`worker-session`)이
   * 그다음이다(작업 시작과 같은 자리를 읽고 쓴다).
   */
  const workerNo = identity.workerNo ?? workerSession?.worker.workerNo ?? null;
  /*
   * ⭐ **사번이 없으면 투입을 받지 않는다**(사용자 화면 확인 결정 2026-10-23, PI-17). 들어오자마자
   *    사번 입력 창을 열고, 잠긴 동안 스캔 칸이나 목록을 누르면 다시 연다(PG-27과 같은 판단). 확인되면
   *    같은 W/O에서 그대로 이어 간다. 작업 시작으로 돌려보내지 않는다.
   */
  /* 사번 확인은 작업 시작과 같은 판정이다. 확인되면 스캔 칸으로 포커스를 되돌린다. */
  const workerEntry = usePopWorkerEntry(workerNo, () => {
    setScanFocusRequest((prev) => prev + 1);
  });
  const isWorkerMissing = workerEntry.isMissing;
  const openWorkerDialog = workerEntry.open;

  const titleId = useId();
  const remainingId = useId();

  const receipt = useReceiptLines(workOrderId);
  /* 단말 판정과 같은 W/O 상세(같은 조회 키)에서 머리줄 W/O 번호, 공정, 긴급 여부를 읽는다. */
  const workOrder = usePopWorkOrder(workOrderId).data;
  const isEmergency = isEmergencyTypeCode(workOrder?.workOrderTypeCode ?? undefined);

  const [draft, setDraft] = useState<ScanDraft>(EMPTY_SCAN_DRAFT);
  const scan = useScanLookup();
  /* 표시용 이름 풀이. 어느 판정에도 쓰이지 않는다 — 읽을 수 있게 하는 데만 쓴다. */
  const statusLabels = useLotStatusLabels();
  const describeFourMType = useFourMChangeTypeLabels();
  /*
   * 단말 게이팅 — 스펙 §5-1. 화면의 잠금은 오조작을 줄이는 장치이지 집행이 아니다.
   * 단말에 공정이 여럿이어도 «이 W/O 의 공정»으로 판정한다(작업 시작과 같은 규칙).
   */
  const workOrderProcess = usePopWorkOrderProcess(workOrderId);
  const gate = usePopProcessGate({
    terminalId,
    processId: popGateProcessId(workOrderProcess.processId, processes),
    workOrder: workOrderProcess,
    flag: 'canInputMaterial',
  });
  /* 취소 창을 연 LOT. */
  const [cancelLotId, setCancelLotId] = useState<number | null>(null);
  /*
   * 이 화면에서 취소한 투입 번호 — 서버 목록은 취소분을 빼지만, 이 화면이 보내고 아직 다시 읽지 않은 기록(localRecords)은
   * 「서버에 없는 것」으로 보여 수량에 다시 더해진다. 그 기록을 세지 않게 한다.
   */
  const [cancelledIds, setCancelledIds] = useState<readonly number[]>([]);
  /*
   * 투입 스캔 칸의 모양(피처 018 FR-004 · FR-015 · K-2). `wipOnly` 는 「자재 투입 스캔」 끔 공정의 반제품 대조 대상 W/O —
   * 스캔 칸을 열고 앞 공정 반제품만 받는다. `off` 는 018 배포 전 W/O 라 지금처럼 통째 막는다.
   */
  const scanMode = inputScanModeOf(gate, workOrder);
  const isWipOnly = scanMode === 'wipOnly';
  /* 「반제품 목록에서 고르기」 창(피처 018 FR-009a). */
  const [isWipPickOpen, setWipPickOpen] = useState(false);
  /*
   * 열린 세션 — **투입을 매다는 값이지 여는 조건이 아니다**(스펙 §5-5). 계약이 nullable로
   * 두었으므로 없어도 투입은 선다. 화면에 세션 번호를 보이지 않는다(내부 번호, C-13).
   */
  const workSessionId = useOpenWorkSession(workOrderId);

  const [qtyDrafts, setQtyDrafts] = useState<QtyDrafts>(EMPTY_QTY_DRAFTS);
  /*
   * 오프라인 폴백(스펙 §5-7 · 공유계약 C-1). **담는 것이 곧 성공이다** — 통신을 기다리지
   * 않고, 미전송 건수를 머리줄이 낸다(C-1 #2·#4).
   */
  const outbox = useOutbox();
  /*
   * 이 화면에서 큐에 담은 투입 기록. 투입은 덧붙이기만 한다(B-3) — LOT 하나에 여러 건이 쌓일 수 있다.
   * 본문의 `occurredAt`으로 서버가 받아 준 건, 거부한 건과 맞춘다(outbox는 바꾸지 않는다).
   */
  const [localRecords, setLocalRecords] = useState<readonly LocalRecord[]>([]);
  /*
   * 기록 전인 LOT(PI-18, 사용자 확인 2026-10-23). 스캔하거나 다시 스캔하면 기록 전이고, [투입 등록]이나
   * [스캔 취소]로 풀린다. 기록된 LOT의 줄만 눌러 연 경우는 수량을 고쳐도 기록 전이 아니다.
   */
  const [armedLotIds, setArmedLotIds] = useState<readonly number[]>([]);
  const arm = (lotId: number): void => {
    setArmedLotIds((prev) => (prev.includes(lotId) ? prev : [...prev, lotId]));
  };
  const disarm = (lotId: number): void => {
    setArmedLotIds((prev) => prev.filter((one) => one !== lotId));
  };
  /*
   * 편집 영역에 연 LOT(현재 LOT, PG-25). 새로 담은 LOT이 바로 골라진다. 목록에서 다른 행을 누르면
   * 바뀐다.
   */
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  /* 기록한 뒤 스캔 칸으로 포커스를 되돌린다 — 다음 스캔이 칸으로 들어가야 한다. */
  const [scanFocusRequest, setScanFocusRequest] = useState(0);

  /*
   * 「미전송」 투입(사용자 결정 2026-10-26, PI-26). 스캔한 LOT의 잔량을 곧바로 투입으로 잡아
   * 단말 저장소에 두고, 다음 동작(다음 스캔, 다른 줄 선택, [생산 작업으로], 화면 떠남, [투입 등록])에서
   * 기존 기록 호출로 보낸다. 시간으로는 보내지 않는다. 언제 보내는지는 `send-timing` 한 곳이 정한다.
   */
  const [pendingInput, setPendingInput] = useState<PendingInput | null>(null);
  /* 목록 순서(줄 key)와 다시 정렬 요청(PI-32). */
  const [rowOrder, setRowOrder] = useState<readonly string[]>([]);
  const [resortTick, setResortTick] = useState(0);
  const autoLotId = pendingInput?.material.lotId ?? null;
  /* 자동으로 보내지 못하는 LOT의 까닭(잔량 모름, 0 이하, 단위 다름). 직접 입력으로 돌린다. */
  const [manualReasons, setManualReasons] = useState<Readonly<Record<number, ManualReason>>>({});
  /* [생산 작업으로]: 창의 투입을 큐에 넣은 뒤(다음 커밋) 옮긴다. */
  const [isLeavingToProduction, setLeavingToProduction] = useState(false);

  /* 알림을 기다리는 담은 결과(품목 이름이 풀리면 낸다). */
  const [toastOutcome, setToastOutcome] = useState<ScanOutcome | null>(null);

  /* 이 W/O에 이미 기록된 투입(PI-13). 화면을 다시 열어도 기록된 LOT이 「기록됨」으로 선다. */
  const recorded = useRecordedConsumptions(workOrderId);
  const queryClient = useQueryClient();

  /*
   * 스캔해 담은 LOT의 투입 수량 기본값 = 수령 − 이 W/O에 이미 기록된 양(사용자 화면 확인 결정
   * 2026-10-23, PI-05). 기록을 못 받았으면 수령 수량이다. 작업자가 바꿀 수 있다. 단위가 다르거나
   * 수령 줄이 없거나 남은 양이 없으면 비워 둔다. 표시와 기본값일 뿐 판정이 아니다.
   */
  const prefillQty = (lotId: number, left: number | null): void => {
    setQtyDrafts((prev) => writeQty(prev, lotId, left !== null && left > 0 ? qtyText(left) : ''));
  };

  /**
   * 스캔 한 번. 「반제품 목록에서 고르기」로 고른 줄도 그 LOT 번호로 여기를 지난다(`inputPath` = `LIST`, 피처 018 FR-009c)
   * — 상태 · 중복 · 남은 수량 처음 값 · 보내는 때가 라벨 스캔과 같다.
   */
  const handleScan = (code: string, inputPath?: InputPath): void => {
    /*
     * 다음 스캔은 앞 LOT의 미전송을 닫는다 — 앞 LOT을 먼저 보낸다. 넘치는 반제품 투입이라 못 보냈으면 이 스캔은 받지 않는다
     * — 받으면 새 미전송이 앞 건을 덮어 앞 건이 저장소에만 남았다가 확인 없이 처음 값으로 나갔다(PR #1857 리뷰).
     */
    if (!flushAuto()) return;
    /*
     * **후보 목록을 그 순간의 값으로 넘긴다.** 중복 판정이 조회 쪽에서 일어나는데, 훅이
     * 목록을 따로 들고 있으면 화면과 훅에 정본이 둘 생긴다.
     */
    scan.mutate(
      {
        draft,
        code,
        materialScanOff: isWipOnly,
        isIssuedLot,
        ...(inputPath === undefined ? {} : { inputPath }),
      },
      {
        onSuccess: (outcome) => {
          /* 다음 LOT을 스캔하면 목록을 다시 정렬한다(C-21, PI-32). 금형이나 못 찾은 코드는 아니다. */
          if (outcome.kind === 'material' || outcome.kind === 'duplicate') {
            setResortTick((prev) => prev + 1);
          }
          /* 담은 결과(담음 · 금형 지정)는 알림으로 낸다. 막힘 · 못 찾음은 칸 바로 아래 한 줄이 말한다. */
          if (outcome.kind === 'material' || outcome.kind === 'mold') setToastOutcome(outcome);
          /*
           * 함수형 갱신으로 담는다 — 연달아 읽힌 스캔 둘이 같은 `draft`를 각자 읽고 덮으면
           * **먼저 담긴 자재가 사라진다.** 현장에서는 이 연타가 기본 사용법이다.
           */
          setDraft((prev) => applyScan(prev, outcome));
          /* 새로 담은 LOT을 편집 영역에 연다(현재 LOT, PG-25). 이미 담긴 LOT을 다시 읽으면 그 LOT으로 옮긴다. */
          if (outcome.kind === 'material') {
            setSelectedLotId(outcome.material.lotId);
            /* 다 투입한 LOT이면 스캔 칸 아래 한 줄(「불출량을 모두 투입했습니다」 · [추가 투입])이 말한다. */
            live.current.beginInput(outcome.material);
          }
          /*
           * 이미 담긴 LOT을 다시 읽으면 그 LOT으로 옮긴다. 기록된 LOT이면 추가 투입이다(PI-18) — 남은
           * 수량을 다시 채우고 기록 전으로 둔다. 기록 전인 LOT이면 입력 중인 수량을 그대로 둔다.
           */
          if (outcome.kind === 'duplicate') {
            const scanned = draft.materials.find((material) => material.lotNo === outcome.lotNo);
            if (scanned !== undefined) {
              setSelectedLotId(scanned.lotId);
              /* 기록된 LOT을 다시 읽으면 추가 투입이다(PI-18). 그 상태는 스캔 칸 아래 한 줄이 말한다. */
              if (!live.current.armedLotIds.includes(scanned.lotId)) {
                live.current.beginInput(scanned);
              }
            }
          }
        },
      },
    );
  };

  /** 담은 LOT 줄을 목록에서 뺀다. */
  const dropMaterial = (lotId: number): void => {
    setDraft((prev) => ({
      ...prev,
      materials: prev.materials.filter((material) => material.lotId !== lotId),
    }));
    /* 뺀 줄의 수량도 함께 버린다 — 남겨 두면 같은 LOT을 다시 담을 때 되살아난다. */
    setQtyDrafts((prev) => dropQty(prev, lotId));
    disarm(lotId);
  };

  const removeMaterial = (lotId: number): void => {
    const removed = draft.materials.find((material) => material.lotId === lotId);
    if (removed !== undefined) {
      puToast(t.scanned.removed(itemNameOf(removed.lotId, removed.itemId)));
    }
    /*
     * 전송된 투입이 있는 LOT은 줄을 남기고 이번 스캔(추가 투입)만 거둔다 — 줄이 사라지면 보낸 투입이
     * 취소된 것처럼 보인다. 보낸 투입을 되돌리는 것은 [투입 취소]뿐이다(omf-all-around#479 실검증).
     */
    if (recordsOf(lotId).some((record) => record.state === 'sent')) {
      setQtyDrafts((prev) => dropQty(prev, lotId));
      disarm(lotId);
      return;
    }
    dropMaterial(lotId);
  };

  /* 단말과 사번과 W/O가 갖춰져 지금 기록할 수 있는가. 아니면 자동 투입을 하지 않는다. */
  const canRecordNow = gate.verdict === 'allowed' && workerNo !== null && workOrderId !== null;

  /*
   * 스캔한 LOT의 투입을 시작한다(PI-26, PI-28). 잔량을 알고 0보다 크고 단위가 같으며 단말이
   * 기록할 수 있으면 그 양으로 「미전송」 투입을 만든다. 잔량이 0 이하면 보이기만 한다
   * ([추가 투입]을 눌러야 입력이 열린다). 그 밖에는 직접 입력(칸과 [투입 등록])으로 돌리고
   * 까닭을 한 줄로 보인다. 돌려준 값은 까닭이다(`null`이면 자동 투입).
   */
  const beginInput = (material: ScannedMaterial): ManualReason | null => {
    const { lotId, uomId } = material;
    const line = receipt.lines.find((candidate) => candidate.lotId === lotId);
    const wip = material.wip ?? null;
    /*
     * 공정 반제품(피처 016)은 불출 줄 대신 서버의 남은 투입 가능 수량이 처음 값이다 — 남은 전량을 채운다(사용자
     * 결정 2026-11-25). 불출 줄이 없어도 자재와 같은 「미전송」 길로 간다(스캔·확정 조작 수 같음, SC-004).
     */
    const left = wip === null ? remainingQtyOf(lotId, uomId) : wipLeftOf(lotId, wip);
    const reason: ManualReason | null =
      wip !== null
        ? left === null
          ? 'wipUnknown'
          : left <= 0
            ? 'none'
            : null
        : line === undefined
          ? 'unknown'
          : line.uomId !== uomId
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

    /* 다 투입한 LOT은 정보만 보인다. 기록 전으로 두지 않아 다음 작업을 막지 않는다(PI-28 다시). */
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

  /**
   * 「미전송」 한 건을 보낸다(기존 기록 호출, outbox). 저장소에서 먼저 지워 두 번 보내지 않는다.
   * 수량이 쓸 수 없는 값이거나 지금 기록할 수 없으면 보내지 않고 그 LOT은 직접 입력(기록 전)으로 남는다.
   */
  /** 넘치는 반제품 투입이라 보내지 못했으면 `false` — 그 밖(보냄 · 기록할 수 없어 미전송으로 둠)은 `true`. */
  const sendPending = (item: PendingInput): boolean => {
    /* 지금 기록할 수 없으면(단말 판정) 「미전송」으로 둔다. 하단 바가 사유를 말한다. */
    if (gate.verdict !== 'allowed') return true;

    const lotId = item.material.lotId;
    const body = toPendingBody(item);
    /* 넘치는 반제품 투입은 「미전송」으로 남겨 수량을 고치게 한다. */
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

  /*
   * 「투입」 성공 알림은 서버가 받아 준 건에만 낸다(omf-all-around#376 10번 — 거부될 투입에 성공 알림과 오류가 함께 떴다).
   * 이 화면에서 큐에 담은 건(LOT)을 들고 있다가, 받아 준 기록이 오면 그 건의 알림을 낸다.
   * 끊긴 동안 담은 건은 연결돼 서버가 받아 줄 때 알린다 — 그 사이는 머리줄 미전송 건수가 말한다(C-1 #4).
   */
  const awaitingToast = useRef<{ lotId: number }[]>([]);
  const handledAccepted = useRef(0);
  useEffect(() => {
    /* 결과를 비웠으면(clearResults) 처음부터 센다. */
    if (outbox.accepted.length < handledAccepted.current) handledAccepted.current = 0;
    const fresh = outbox.accepted.slice(handledAccepted.current);
    handledAccepted.current = outbox.accepted.length;
    for (const recordedOne of fresh) {
      /* 같은 LOT 은 담은 차례대로 받는다(큐가 순서대로 보낸다) — LOT 으로 맞춘다. */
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

  /**
   * 반제품은 남은 투입 가능 수량을 넘겨 보내지 않는다 — 서버가 거부할 투입이다. 경고를 내고 수량 칸은 그대로 둔다.
   * 자재는 과투입을 기록으로 남기는 업무라 막지 않는다.
   */
  const blockOverWipLeft = (material: ScannedMaterial, inputQty: number): boolean => {
    const wip = material.wip ?? null;
    if (wip === null) return false;
    const left = wipLeftOf(material.lotId, wip);
    if (left === null || inputQty <= left) return false;
    puToast(t.scan.outcomes.overWipLeft(qtyWithUnit(String(left), material.uomId)), 'bad');
    return true;
  };

  /* 스캔 결과는 늦게 온다. 그때의 최신 값(불출량, 투입량, 기록 전 LOT)으로 판단한다. */
  const live = useRef({ beginInput, armedLotIds });
  live.current = { beginInput, armedLotIds };

  /**
   * 「미전송」을 지금 보낸다(다음 동작). 없으면 아무것도 하지 않는다. 고친 수량으로 보낸다.
   * 넘치는 반제품 투입이라 보내지 못했으면 `false` — 부른 쪽은 다음 동작(스캔 · 다른 줄 고르기)을 멈춘다.
   */
  const flushAuto = (): boolean => {
    if (pendingInput === null) return true;

    return sendPending({ ...pendingInput, qty: readQty(qtyDrafts, pendingInput.material.lotId) });
  };

  /** [취소]: 「미전송」을 보내지 않고 버린다(저장소에서 지움). 그 LOT의 스캔도 거둔다. */
  const undoAuto = (): void => {
    if (pendingInput === null) return;

    const { lotId, itemId } = pendingInput.material;
    removePendingInput(pendingInput.id);
    setPendingInput(null);
    removeMaterial(lotId);
    puToast(t.scan.outcomes.undone(itemNameOf(lotId, itemId)));
  };

  /** [추가 투입]: 다 투입한 LOT에 더 넣는다. 직접 입력(기록 전)으로 연다(PI-28 다시). */
  const startExtraInput = (lotId: number): void => {
    setQtyDrafts((prev) => writeQty(prev, lotId, ''));
    arm(lotId);
  };

  /* 스캔했지만 기록하지 않은 LOT 중 직접 입력 중인 것. 자동 투입 창의 LOT은 막지 않는다(곧 보낸다). */
  const isAutoSendable = autoLotId !== null && validateQty(readQty(qtyDrafts, autoLotId)) === null;
  const pendingMaterials = draft.materials.filter(
    (material) =>
      armedLotIds.includes(material.lotId) && !(material.lotId === autoLotId && isAutoSendable),
  );

  /* 수령한 LOT과 담은 LOT을 한 목록으로 맞춘다(표시만). */
  /* 수령·스캔 목록에 없는 투입된 LOT — 화면을 다시 열어도 투입된 자재가 다 보이게(#479 실검증). */
  const recordedLots = useRecordedLotLabels(
    [...recorded.byLot.keys()].filter(
      (lotId) =>
        !receipt.lines.some((line) => line.lotId === lotId) &&
        !draft.materials.some((material) => material.lotId === lotId),
    ),
  );
  /*
   * 품목과 단위 이름 풀이(스펙 §3). **화면에 선 번호만큼만** 조회한다 — 표의 줄과 담은 자재가
   * 그 모집단이다.
   */
  const labels = useReferenceLabels([
    ...receipt.lines.map((line) => line.itemId),
    ...draft.materials.map((material) => material.itemId),
    /* 다시 연 화면의 투입된 LOT 줄(#479). */
    ...recordedLots.map((lot) => lot.itemId),
  ]);
  const rows = toMaterialRows(receipt.lines, draft.materials, recordedLots);

  /*
   * 편집 영역에 연 줄. 고른 것이 목록에서 빠졌으면(빼기, 서버 거부) 기록하지 않은 첫 LOT을 연다.
   * 그것도 없으면 비운다.
   */
  const editingRow =
    rows.find((row) => row.lotId === selectedLotId) ??
    rows.find((row) => row.lotId === pendingMaterials[0]?.lotId) ??
    null;

  const changeQty = (lotId: number, value: string): void => {
    setQtyDrafts((prev) => writeQty(prev, lotId, value));
    /* 「미전송」의 수량을 고치면 저장소에도 남긴다(다시 불러와도 고친 양). */
    if (pendingInput !== null && pendingInput.material.lotId === lotId) {
      const next = { ...pendingInput, qty: value };
      savePendingInput(next);
      setPendingInput(next);
    }
  };

  /**
   * 자재 한 건을 기록한다 — **스캔 한 건이 곧 한 호출이다**(스펙 §5-8 · C-3).
   *
   * ⭐ **여기서 보내야 BOM 불일치가 스캔 자리에서 드러난다.** 담아 두었다가 확정에서
   * 한꺼번에 보내면 그 판정을 버튼을 누른 뒤에야 받고, 그때는 앞 자재가 이미 원장에 남아
   * 되돌릴 수 없다(B-3 · 정정 경로 부재 §8 미결 9).
   *
   * ⛔ **보내기 직전에 본문을 다시 만든다.** 버튼 잠금이 이미 막아 둔 길이지만, 그것이 뚫려도
   * 갖춰지지 않은 값이 원장에 실리지 않아야 한다.
   */
  const recordMaterial = (lotId: number): void => {
    if (workOrderId === null || workerNo === null) return;

    /*
     * ⭐ **게이트는 쓰기를 막아야 한다**(스펙 §5-1 · 조항 F-1). 원장에 남기는 것은 이 함수 하나다.
     */
    if (gate.verdict !== 'allowed') return;

    const material = draft.materials.find((candidate) => candidate.lotId === lotId);
    if (material === undefined) return;

    const body = toMaterialConsumption(workOrderId, material, qtyDrafts, new Date(), workSessionId);
    if (body === null) return;

    /*
     * 「미전송」인 LOT을 [투입 등록]으로 보내면 그 「미전송」은 여기서 끝난다. 저장소에 남기면 화면을 떠날
     * 때나 다시 열 때 같은 투입이 한 번 더 나간다.
     */
    if (blockOverWipLeft(material, body.inputQty)) return;

    if (pendingInput !== null && pendingInput.material.lotId === lotId) {
      removePendingInput(pendingInput.id);
      setPendingInput(null);
    }

    /*
     * ⭐ **큐에 담는 것이 곧 성공이다**(C-1 #2 「로컬 저장 후 즉시 성공 피드백 — 통신을
     * 기다리지 않는다」). 서버에 닿지 않은 사실은 **머리줄의 미전송 건수**가 말한다(C-1 #4).
     */
    outbox.enqueue(workerNo, body);
    awaitingToast.current.push({ lotId });
    setLocalRecords((prev) => [
      ...prev,
      { lotId, qty: body.inputQty, uomId: body.uomId, occurredAt: body.occurredAt },
    ]);
    /*
     * 기록하면 칸을 비운다. 같은 칸으로 [투입 등록]을 한 번 더 누르면 같은 양이 또 기록되기 때문이다.
     * 더 넣으려면 다시 스캔하거나 줄을 눌러 잔량을 다시 채운다(PI-18).
     */
    setQtyDrafts((prev) => dropQty(prev, lotId));
    disarm(lotId);
    /* 결과 한 줄(「투입」)은 서버가 받아 준 뒤에 낸다 — 아래 `awaitingToast`. 앞 스캔 결과는 지운다. */
    scan.reset();
    /* 기록하지 않은 다음 LOT을 연다. 없으면 그대로 둔다. */
    const next = pendingMaterials.find((candidate) => candidate.lotId !== lotId);
    if (next !== undefined) setSelectedLotId(next.lotId);
    setScanFocusRequest((prev) => prev + 1);
  };

  /* 서버가 받아 준 기록이 늘면 이 W/O의 투입 기록을 다시 읽는다(LOT별 「투입」 합). */
  useEffect(() => {
    if (workOrderId === null || outbox.accepted.length === 0) return;

    void queryClient.invalidateQueries({
      queryKey: materialInputScanKeys.consumptions(workOrderId),
    });
    void queryClient.invalidateQueries({
      queryKey: materialInputScanKeys.issuedLots(workOrderId),
    });
  }, [outbox.accepted.length, queryClient, workOrderId]);

  /*
   * ⭐ **서버가 거부한 건만 되돌린다**(C-2 — 전체 롤백 금지). 그 자재는 원장에 없으므로
   * 목록에서 내려야 §6의 「자재LOT 스캔부터 루프백」이 성립한다.
   */
  /* 이미 반영한 거부 수. 거부 목록은 쌓이므로 새로 온 거부만 반영한다(같은 LOT을 다시 담았으면 남긴다). */
  const handledRejections = useRef(0);
  useEffect(() => {
    /* 거부 목록을 비웠으면(clearResults) 처음부터 센다. */
    if (outbox.rejections.length < handledRejections.current) handledRejections.current = 0;
    const rejected = outbox.rejections
      .slice(handledRejections.current)
      .map((one) => one.entry.body.lotId);
    handledRejections.current = outbox.rejections.length;
    if (rejected.length === 0) return;

    setDraft((prev) => ({
      ...prev,
      materials: prev.materials.filter((material) => !rejected.includes(material.lotId)),
    }));
    setArmedLotIds((prev) => prev.filter((lotId) => !rejected.includes(lotId)));
  }, [outbox.rejections]);

  /**
   * 투입을 마친 다음 작업 — **같은 작업지시의 생산 작업**(P-02-04, C-9).
   *
   * ⛔ **작업지시를 주소로 싣는다.** 실적 화면은 그 값을 주소에서만 읽는다.
   */
  const goToProductionResult = (): void => {
    if (workOrderId === null) return;

    /* 넘치는 반제품 투입이 남아 있으면 옮기지 않는다 — 단추도 잠겨 있다(두 겹). */
    if (pendingInput !== null) {
      const qty = Number(readQty(qtyDrafts, pendingInput.material.lotId));
      if (blockOverWipLeft(pendingInput.material, qty)) return;
    }
    /* 창의 투입을 먼저 큐에 넣고, 그 갱신이 반영된 뒤에 옮긴다(PI-26). */
    flushAuto();
    setLeavingToProduction(true);
  };

  useEffect(() => {
    if (!isLeavingToProduction || workOrderId === null) return;

    void navigate(`/pop/production-result?workOrderId=${String(workOrderId)}`);
  }, [isLeavingToProduction, navigate, workOrderId]);

  /*
   * 화면을 떠날 때(머리줄 [화면 이동], [사용자 전환] 등) 「미전송」을 보낸다. 화면의 상태 갱신은 더는
   * 돌지 않으므로 저장소에서 꺼내 outbox의 저장된 큐로 옮긴다(PI-27). 다음에 이 화면이 뜰 때 보낸다.
   *
   * ⚠ 개발용 StrictMode는 마운트 직후 정리와 재마운트를 한 번 흉내 낸다. 그때 보내지 않게 정리를 한 틱
   *   미루고, 다시 마운트됐으면 아무것도 하지 않는다.
   */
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

  /*
   * 화면을 다시 열면(다시 불러옴, 단말 재시작) 남은 「미전송」을 정리한다(PI-31). 같은 W/O와 같은
   * 작업자의 마지막 한 건은 「미전송」으로 되살려 고치거나 되돌릴 수 있게 하고, 나머지는 기존 길로
   * 보내며 한 번 알린다.
   */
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

  /*
   * 담은 결과 알림. 품목 이름은 담은 뒤에 풀리므로(품목 조회) 이름이 풀리면 낸다 — 번호가 이름인 척 서지
   * 않게. 끝내 풀리지 않으면 잠시 뒤 아는 말(코드)로 낸다.
   */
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

  /*
   * 끊긴 것과 조회가 실패한 것은 **작업자가 할 일이 다르다**(G-3). 앞은 기다려야 풀리고 뒤는
   * 다시 읽으면 풀린다.
   */
  const outcomeView: ScanOutcomeView | null = scan.isError
    ? {
        tone: 'error',
        text: outbox.isOnline ? t.scan.outcomes.failed : t.scan.outcomes.offline,
      }
    : outcome === undefined
      ? null
      : describeOutcome(outcome, statusLabels.describe, itemOfLotNo);

  /* 잠금 사유와 「남은 일」은 한 판정(`block-reason`)에서 읽는다. */
  const blockReason = confirmBlockReason({
    gate,
    processFailureReason: workOrderProcess.failureReason,
    hasWorker: workerNo !== null,
    hasPending: pendingMaterials.length > 0,
  });
  /*
   * 「자재 투입 스캔」 끔 공정의 018 배포 전 W/O(피처 017 FR-028 · 018 K-2) — 스캔 칸 · 키패드 · [투입 등록]을 막고
   * [생산 작업으로]를 연다. 단말 막힘이 있으면 그것을 먼저 보인다(`inputScanModeOf` 가 단말이 열렸을 때만 끔으로 본다).
   */
  const scanOff = scanMode === 'off';
  /*
   * 이 W/O 로 출고됐지만 아직 투입 안 한 LOT(피처 020 FR-022) — 자재 투입 스캔 공정 · 단말이 열렸을 때만 읽는다. 끔 공정은
   * 반제품 대조 대상이어도 읽지 않는다(피처 018 FR-015). 투입 기록이 늘면 다시 읽는다(아래 무효화).
   */
  const issuedLots = useIssuedLots(
    workOrderId,
    gate.verdict === 'allowed' && scanMode === 'on' && workOrder?.materialInputManaged !== false,
  );
  /*
   * 스캔한 자재 LOT 이 이 작업지시로 출고됐는가(omf-all-around#480) — 아니면 담기 전에 막는다. 읽어 둔 목록에 없으면 한 번
   * 다시 읽는다(화면을 연 뒤 출고됐을 수 있다). 목록을 못 읽었거나 비었으면(추적 시스템 연동 작업지시 등) 모른다고
   * 보고 종전처럼 담는다 — 판정은 서버다.
   */
  const isIssuedLot = async (lotId: number): Promise<boolean | null> => {
    if (issuedLots.data?.some((row) => row.lotId === lotId) === true) return true;
    if (!issuedLots.isEnabled) return null;
    const fresh = await issuedLots.refetch();
    if (fresh.isError || fresh.data === undefined || fresh.data.length === 0) return null;

    return fresh.data.some((row) => row.lotId === lotId);
  };
  /*
   * LOT별 이 W/O에 기록된 투입량. 서버 기록 합에, 이 화면에서 큐에 담았지만 아직 그 합에 들지
   * 않은 건(미전송, 다시 읽기 전)을 더한다. 서버가 받아 준 건은 다시 읽은 합에 그 기록 번호가 들어
   * 있으면 빼고(두 번 세지 않는다), 거부된 건은 더하지 않는다. 표시와 기본값에만 쓴다.
   */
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

  /*
   * LOT별 이 W/O의 투입 기록 목록(편집 영역). 서버 기록, 이 화면이 보냈지만 아직 다시 읽지 않은 것,
   * 「미전송」 순이다. 취소(omf-mes-server#828)가 생기면 이 목록의 줄에 [취소]가 선다(PI-30).
   */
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

    /* 「미전송」은 늘 끝에, 나머지는 시각 순. */
    return list.sort((x, y) =>
      x.state !== y.state
        ? x.state === 'pending'
          ? 1
          : -1
        : Date.parse(x.occurredAt) - Date.parse(y.occurredAt),
    );
  };

  /*
   * 공정 반제품의 남은 수량(피처 016) = 조회한 그때 서버의 남은 투입 가능 수량 − 그 뒤 이 화면이 보낸 투입(거부된 것
   * 빼고). 같은 LOT 을 다시 스캔하면 조회하지 않고 담긴 값을 쓰므로(`duplicate`) 나눠 넣은 양을 여기서 뺀다.
   * 표시와 처음 값일 뿐 판정이 아니다 — 넘으면 서버가 409 로 거절한다.
   */
  function wipLeftOf(lotId: number, wip: WipLotInfo): number | null {
    if (wip.remainingQty === null) return null;
    /* 투입 본문의 `occurredAt` 은 초 단위라(`toOffsetDateTime`) 조회 시각도 초로 내려 견준다. */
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

  /* 잔량 = 수령 − 투입량. 수령 줄이 없거나 단위가 다르면 모른다(`null`). */
  function remainingQtyOf(lotId: number, uomId: number): number | null {
    const line = receipt.lines.find((candidate) => candidate.lotId === lotId);
    if (line === undefined || line.uomId !== uomId) return null;

    /* 기록마다 단위가 다르면 합을 낼 수 없다. 직접 입력으로 돌린다. */
    if (recorded.byLot.get(lotId)?.hasMixedUom === true) return null;

    const done = recordedQtyOf(lotId);
    if (done !== null && done.uomId !== uomId) return null;

    return line.receivedQty - (done?.qty ?? 0);
  }

  /*
   * 목록 순서(C-21, PI-32): 할 일이 남은 줄이 위, 끝난 줄이 아래. 투입 중 → 미투입과 진행 중 → 과투입 →
   * 투입 완료, 같은 묶음 안은 원래 순서. 다시 정렬은 화면을 열 때(받은 자재와 투입 기록을 다 받은 뒤)와
   * 스캔할 때만 한다. 방금 끝낸 줄은 그 자리에 둔다.
   */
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
  /*
   * 수령 일시로 [최신순 | 오래된순](사용자 지시 2026-11-19) — 처음은 최신순. 위 차례(할 일 먼저)는 그대로 두고 같은
   * 묶음 안에서만 줄 세운다. 받지 않고 스캔만 한 자재는 시각이 없어 묶음 맨 뒤다.
   */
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
  /*
   * 투입이 끝난 줄(#479) — 보낸 투입이 있고 스캔 · 등록 중이 아니다. 누를 수 없는 줄이다. 수령 줄이 없어 진행을 잴 수
   * 없는 줄(출고 · 다시 연 화면의 투입 LOT)은 이것으로 「투입 완료」를 센다.
   */
  const isDoneLot = (lotId: number): boolean =>
    !armedLotIds.includes(lotId) &&
    autoLotId !== lotId &&
    recordsOf(lotId).some((record) => record.state === 'sent');
  /* 목록 아래 한 줄: 투입 대기와 투입 완료(과투입 포함)의 건수. 지금 상태로 센다. */
  const doneCount = rows.filter(
    (row) => rankOf(row) >= 2 || (row.receipt === undefined && isDoneLot(row.lotId)),
  ).length;
  const todoCount = rows.length - doneCount;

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
    /* 편집 영역에 연 LOT이 기록 전이면 그것부터 말한다. */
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
  /* 끔 공정의 반제품 대조 대상 W/O 에서 아직 넣은 것이 없으면 「앞 공정 반제품을 투입하세요」(피처 018 · 시안 ①). */
  const remaining =
    scanOff && blockReason === undefined
      ? t.inputScanOff.title
      : isWipOnly && remainingRaw === t.remaining.scan
        ? t.remaining.wip
        : remainingRaw;
  /*
   * 기록한 LOT이 있고 기록하지 않은 LOT이 없어야 다음 작업으로 간다(C-4, 사유는 「남은 일」). 「자재 투입 스캔」을 끈
   * 공정은 자재 기록이 없으므로 기록 없이 간다(피처 017). 반제품 대조 대상 W/O 도 반제품을 아직 넣지 않았어도 연다 —
   * 막는 곳은 최종 마감이다(피처 018 이야기 2 · 시안 ①).
   */
  const isNextBlocked =
    workOrderId === null || blockReason !== undefined || (!hasRecorded && scanMode === 'on');

  const lastRejection = outbox.rejections.at(-1) ?? null;
  const rejection = lastRejection?.error ?? null;
  /* 거부 문구의 단위(반제품 남은 수량 초과가 「남은 수량(40 EA)」로 말한다) — 그 투입 본문의 단위다. */
  const rejectionUom =
    lastRejection === null ? '' : labels.describeUom(lastRejection.entry.body.uomId);

  /* 지금 넣는 LOT — 담기고 아직 기록하지 않은 것(투입 중)만 칸과 키패드, [투입 등록]이 켜진다(PI-29). */
  const editingMaterial = editingRow?.material;
  const isEditingPending =
    editingRow !== null && editingMaterial !== undefined && armedLotIds.includes(editingRow.lotId);
  const inputLot =
    isEditingPending && editingRow !== null
      ? { lotId: editingRow.lotId, lotNo: editingRow.lotNo }
      : null;
  const editingQty = editingRow === null ? '' : readQty(qtyDrafts, editingRow.lotId);
  const canRecord =
    gate.verdict === 'allowed' && workerNo !== null && workOrderId !== null && !scanOff;
  /* [투입 등록]이 이 화면의 유일한 저장이다(§5-8 건별 저장). 수량이 없거나 단말이 막혔으면 누르지 못한다. */
  const qtyWithUnit = (qty: string, uomId: number): string => {
    const unit = labels.describeUom(uomId);

    return unit === '' ? qty : `${qty} ${unit}`;
  };
  /*
   * 반제품은 남은 투입 가능 수량을 넘기면 서버가 거부한다 — 칸 아래에 알리고 [투입 등록] · [생산 작업으로]를 잠근다
   * (omf-all-around#376 실검증 — 경고만 뜨고 다음 화면으로 넘어갔다).
   */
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
  /* 단위는 늘 보인다: 고른 자재 → 작업지시 단위. */
  const qtyUom =
    editingUomId !== undefined
      ? labels.describeUom(editingUomId)
      : workOrder === undefined
        ? ''
        : labels.describeUom(workOrder.uomId);
  /* 소수 자릿수도 같은 단위를 따른다(omf-all-around#466). */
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
  /*
   * 행의 [투입 취소](omf-all-around#479) — 보낸 투입이 있고, 그 LOT을 스캔하고 등록 전이 아닐 때만.
   * 스캔 중에는 [스캔 취소]만, 보낸 뒤에만 [투입 취소]다(사용자 결정 2026-12-08). 따로 켜는 단말 설정은 없다.
   */
  const canCancelOf = (lotId: number): boolean =>
    gate.verdict === 'allowed' &&
    workerNo !== null &&
    !armedLotIds.includes(lotId) &&
    autoLotId !== lotId &&
    (recorded.byLot.get(lotId)?.items.length ?? 0) > 0;
  /* 취소할 투입 — 그 LOT의 가장 최근 것. 여러 건이면 누를 때마다 최근 것부터 하나씩 취소한다. */
  const cancelRecord =
    cancelLotId === null
      ? null
      : ([...(recorded.byLot.get(cancelLotId)?.items ?? [])].sort(
          (a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt),
        )[0] ?? null);
  /* 취소 창의 대상 — 창이 열린 동안 다른 줄을 골라도 연 LOT 그대로다. */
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

  /*
   * 막힌 까닭 중 화면 다른 곳에 보이지 않는 것(단말 권한 · 사번)은 스캔 칸 아래 주의 한 줄로 둔다 — 작업 줄에는
   * 안내 글을 두지 않는다(POP 통일 규칙 3). 그 밖의 「남은 일」은 주 동작의 설명(읽어 주기)으로만 남는다.
   */
  const isGateBlocked =
    gate.verdict === 'denied' || gate.verdict === 'unavailable' || gate.verdict === 'unidentified';
  const blockNote =
    blockReason !== undefined && (isGateBlocked || blockReason === t.confirm.reasons.workerMissing)
      ? blockReason
      : null;
  const isRemainingShown = blockNote !== null && blockNote === remaining;
  const loadError = receipt.isError ? toApiError(receipt.error) : null;
  /* 「미전송」인 공정 반제품에 채운 남은 전량(단위 포함). 반제품이 아니면 `null`. */
  const pendingWipFilled = ((): string | null => {
    const wip = pendingInput?.material.wip ?? null;
    if (pendingInput === null || wip === null) return null;
    const left = wipLeftOf(pendingInput.material.lotId, wip);

    return left === null ? null : qtyWithUnit(String(left), pendingInput.material.uomId);
  })();

  /*
   * 「반제품 목록에서 고르기」(피처 018 FR-009a) — 앞 공정이 있는 W/O(`wipSourceOperation`)에서만, 단말이 열렸고 반제품을
   * 받는 W/O(배포 전 끔 공정 아님)일 때. 오프라인이면 열지 않고 알린다(목록은 서버에서 읽는다).
   */
  const wipSource = workOrder?.wipSourceOperation ?? null;
  const canPickWip =
    workOrderId !== null && wipSource !== null && gate.verdict === 'allowed' && !scanOff;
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
    /* 셸이 없는 화면이라 표제가 본문의 이름이 된다. */
    <main className="pop-shell pop-ui mi-root" aria-labelledby={titleId}>
      {/*
       * 머리줄은 미전송 칩을 맨 위 줄로 보내는 일만 한다 — 본문에 줄을 세우지 않는다(시안). 화면 이름은
       * 읽는 이름으로만 남는다. 연결과 미전송 건수는 「즉시 성공 표시」의 전제다(공유계약 C-1 #4).
       */}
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
              /* 다시 시도가 뜻이 있는 갈래는 하나뿐이다 — 권한 조회가 실패했을 때(G-3). */
              gate.verdict === 'unavailable' ? (
                <PuButton onClick={gate.retry}>{t.confirm.retry}</PuButton>
              ) : undefined
            }
          >
            {/* 시작한 직후 잘못 시작했으면 여기서 되돌린다(omf-all-around#484). 조건·거절은 단추가 스스로 본다. */}
            {workOrderId !== null && !isExtraInput && (
              <CancelStartButton
                workOrderId={workOrderId}
                workOrderNo={workOrder?.workOrderNo ?? `#${String(workOrderId)}`}
                onCancelled={() => {
                  void navigate('/pop/work-start');
                }}
              />
            )}
            <PuButton
              disabled={!canSubmit}
              aria-describedby={canSubmit ? undefined : remainingId}
              onClick={() => {
                if (inputLot !== null) recordMaterial(inputLot.lotId);
              }}
            >
              {t.scanned.keypadSubmit}
            </PuButton>
            {/* 기록한 LOT이 있고 기록하지 않은 LOT이 없어야 다음 작업으로 간다(C-4). */}
            <PuButton
              variant="primary"
              disabled={isNextBlocked || pendingOver !== undefined}
              aria-describedby={remainingId}
              onClick={goToProductionResult}
            >
              {t.confirm.goToProductionResult}
            </PuButton>
          </PuActionBar>
        }
      >
        {/* 본문 맨 위 작업지시 띠. 금형은 W/O 맥락이라 여기 선다 — 지정했거나 W/O가 금형을 계획했을 때만(C-21). */}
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
                : workOrder?.plannedMoldId != null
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
          {/* 왼쪽: 스캔 칸과 자재 목록(제목 없음 — 위 작업지시 띠가 무엇의 목록인지 말한다). */}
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
              /* 끔 공정의 반제품 대조 대상 W/O 는 반제품만 받는다 — 칸 이름도 그것만 말한다(018 실제 앱 확인 P20). */
              {...(isWipOnly ? { label: t.scan.wipLabel } : {})}
              headAction={
                canPickWip ? (
                  <PuButton size="sm" icon="list" onClick={openWipPick}>
                    {t.wipPick.open}
                  </PuButton>
                ) : undefined
              }
            >
              {scanOff && (
                <PuNote id={blockReason === undefined ? remainingId : undefined}>
                  <b>{t.inputScanOff.title}</b> <span>{t.inputScanOff.body}</span>
                </PuNote>
              )}
              {/* 반제품 대조 대상 W/O 의 끔 공정 — 스캔 칸은 열고 앞 공정 반제품만 받는다(피처 018 FR-004 · 시안 ①). */}
              {isWipOnly && (
                <PuNote tone="warn">
                  <b>{t.inputScanOff.wipOnlyTitle}</b> <span>{t.inputScanOff.wipOnlyBody}</span>
                </PuNote>
              )}
              {/* 「밀리는 중」과 「멈춤」은 다르다 — 건수만으로는 그 차이가 보이지 않는다. */}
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
              {/* 조회 실패를 빈 상태로 보이지 않는다(C-7). 권한 없음이면 [다시 시도]를 두지 않는다. */}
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
              {/*
               * 서버가 거부한 건은 그 한 건에만 미친다 — 목록에서 빠지므로 그 자재를 다시 스캔해 기록한다(§6).
               */}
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
              {/* 금형 적정 타수를 넘어도 막지 않는다(미결 #6 — 경고만). */}
              {draft.mold !== null && isShotCountExceeded(draft.mold) && (
                <PuNote tone="warn">
                  {t.scanned.shotCountExceeded(draft.mold.moldName || draft.mold.moldCode)}
                </PuNote>
              )}
              {/*
               * 고른 LOT의 상태 한 줄(시안): 「미전송」(수량 · [취소]) · 직접 입력(까닭 · [스캔 취소]) ·
               * 다 투입함([추가 투입]). 보낸 투입은 고치지 않는다(서버 취소 미구현, omf-mes-server#828).
               */}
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
                    /*
                     * 공정 반제품 — 「남은 전량을 채웠습니다 …」 안내 문장은 뺀다(사용자 지시 2026-12-02). 넣을 품목 · 수량과
                     * [취소]만 둔다 — [취소]가 없으면 잘못 고른 반제품이 [생산 작업으로]에서 그대로 보내진다.
                     */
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
                  {/* 제목 · 설명 두 줄(시안 2026-12-08). */}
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
              describeUom={labels.describeUom}
              pendingLotIds={armedLotIds}
              recordedQtyOf={recordedQtyOf}
              wipLeftOf={wipLeftOf}
              selectedLotId={editingRow?.lotId ?? null}
              selectedRecords={editingRow === null ? [] : recordsOf(editingRow.lotId)}
              revealKey={resortTick}
              /*
               * 끔 공정의 반제품 대조 대상 W/O 는 수령 자재가 스캔 대상이 아니다 — 「투입할 자재 n건」이 그 자재를 세므로 요약을
               * 두지 않는다(018 실제 앱 확인 P20). 목록 줄의 진행 칩이 반제품마다 말한다.
               */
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
                /* 다음 동작을 하면 스캔 결과 한 줄을 지운다(C-21). */
                scan.reset();
                /* 사번이 없으면 고르지 않고 사번 입력 창을 연다(PI-17). */
                if (isWorkerMissing) {
                  openWorkerDialog();

                  return;
                }
                /* 다른 줄을 고르면 미전송을 닫는다 — 창의 투입을 먼저 보낸다(PI-26). */
                if (lotId !== autoLotId && !flushAuto()) return;
                setSelectedLotId(lotId);
                /*
                 * 줄만 누르면 보이기만 한다. 더 넣으려면 LOT 라벨을 다시 스캔한다(PI-29, 입력은 스캔에서만
                 * 시작한다). 줄을 눌러도 다음 스캔은 스캔 칸으로 들어가야 한다(PG-21).
                 */
                setScanFocusRequest((prev) => prev + 1);
              }}
            />
            {workOrderId !== null && scanMode === 'on' && gate.verdict === 'allowed' && (
              <IssuedLotsBlock
                rows={issuedLots.data}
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

      {/* 주 동작의 설명(읽어 주기용) — 작업 줄에는 안내 글을 두지 않는다(POP 통일 규칙 3). */}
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
              /* 그 LOT에 남은 전송 투입이 없으면 줄을 뺀다 — LOT은 「아직 투입 안 한 LOT」에 다시 나온다(#479 실검증). */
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
      {isWipPickOpen && workOrderId !== null && wipSource !== null && (
        <WipPickDialog
          workOrderId={workOrderId}
          itemLabel={workOrder?.itemCode ?? ''}
          operationLabel={wipSourceLabel(wipSource)}
          onClose={() => {
            setWipPickOpen(false);
          }}
          onPick={(candidate) => {
            setWipPickOpen(false);
            /* 고른 줄은 라벨을 읽은 것과 같은 길로 담는다 — 기록 길만 「목록」(FR-009c). */
            handleScan(candidate.lotNo, 'LIST');
          }}
        />
      )}
    </main>
  );
};
