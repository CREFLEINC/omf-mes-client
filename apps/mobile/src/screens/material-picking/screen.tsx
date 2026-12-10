import { AlertBanner, IconButton, Select } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useAdvanceTo } from '../../patterns/advance-to';
import { Button } from '../../patterns/button';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useBackStep } from '../../patterns/back-step';
import { LOT_HOLD_REASON, displayNameOf, useCodeValues } from '../../patterns/code-values';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { useLocation } from '../../patterns/locations';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import {
  BASE_UNIT,
  checkEntry,
  enteredText,
  formatPackQty,
  packageUnitOf,
  qtyText,
  wholePackagesOf,
  type EntryUnit,
  type PackageQtyCheck,
} from '../../patterns/package-qty';
import { useOutbox } from '../../patterns/outbox';
import { referenceLabel } from '../../patterns/reference';
import { rowNumberStyle } from '../../patterns/row-number';
import { ScanZone } from '../../patterns/scan-zone';
import { toApiError } from '../../patterns/request';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import {
  appendIssued,
  issuedQtyByLine,
  readIssued,
  type IssuedRecord,
  goodsIssueNoOf,
  splitLinesOf,
} from './issued-record';
import { useWarehouseFacts } from '../putaway/queries';
import { useLinePackages } from './line-packages';
import { PickingOrderList } from './order-list';
import {
  ISSUE_TYPE,
  PICKING_TYPE,
  canConfirmIssue,
  canPick,
  defaultIssueTypeOf,
  isOpenOrder,
  isOutOfSequence,
  isOfOrder,
  hasIssuedAllPicked,
  pickQtyText,
  issuedLinesOf,
  issuableQtyOf,
  isScannedLotOf,
  lineProblemOf,
  pickedQtyOf,
  qtyProblemOf,
  queuedIssueCountOf,
  queuedPicksOf,
  queuedQtyOf,
  packageNotesOf,
  remainingQtyOf,
  unpickedLineCount,
  toIssueDraft,
  toPickDraft,
  type GoodsIssueLineUpsert,
  type PickingLine,
} from './picking';
import {
  MATERIAL_ISSUE_REQUEST,
  pickingKeys,
  usePickingOrders,
  useIssueRequest,
  usePickingOrder,
  useLotStock,
} from './queries';
import './screen.css';

const t = messages.materialPicking;
/* 필수 표시는 화면마다 짓지 않는다. 같은 뜻이 여러 모양으로 갈린다. */
const required = messages.common.required;

type Outcome = 'queued' | 'sent' | 'rejected';

/**
 * 한 지시의 피킹과 출고를 한 묶음에 둔다.
 *
 * 출고 본문은 이 지시에 담긴 피킹 전부의 수량을 합쳐 싣는다. 그중 하나라도 서버가 거부하면
 * 출고가 싣고 있는 수량이 틀린 것이 되므로, 그 출고는 나가면 안 된다. 묶음이 그것을 건다.
 *
 * 이름을 화면 상태로 지으면 지시를 다시 열거나 화면이 다시 서는 순간 갈린다 - 앞서 담긴
 * 피킹과 뒤에 담긴 출고가 다른 묶음이 되어, 피킹이 거부돼도 출고가 그 수량을 싣고 그대로
 * 나간다. 즉시 전기라 되돌릴 수 없다. 그래서 지시 번호에서 짓는다.
 *
 * 같은 묶음의 다른 라인 피킹까지 함께 되돌아가는 것은 이 선택의 대가다. 아직 출고를 담지
 * 않았어도 그렇다 - 묶음은 소속만 말하고 앞을 따르는지는 가리지 않는다. 그 라인의 물건은
 * 이미 집혔지만 되돌아온 건에 남으므로 기록이 사라지지는 않는다.
 */
const batchIdOf = (pickingOrderId: number): string => `picking-order-${String(pickingOrderId)}`;

/**
 * 이 화면에서 패키징으로 기록한 피킹(005 US6). 출고 확정 결과가 줄마다 「3봉지 + 50 EA」처럼
 * 넣은 대로 되보이는 데 쓴다 — 서버는 기본 단위만 알아 그 표기를 다시 만들 길이 없다.
 */
interface SessionPick {
  entered: string[];
  /** 마지막 피킹 뒤 남은 재고 표기. 재고를 몰랐으면 null. */
  left: string | null;
  /** 패키징으로 넣은 것이 있었는가. 없으면 결과를 지금처럼 둔다(패키징 없는 LOT 은 그대로). */
  byPackage: boolean;
}

const PACKAGE_UNIT: EntryUnit = 'package';

/** 출고 수량 칸 — 피킹 기록 단추가 막힌 사유(칸의 오류 글 `…-error`)를 잇는다. */
const QTY_FIELD_ID = 'picking-qty';

export const MaterialPickingScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf, rejected } = useOutbox();
  const { worker } = useWorkerSession();
  const queryClient = useQueryClient();

  const [orderId, setOrderId] = useState<number | null>(null);
  const [lineId, setLineId] = useState<number | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [qty, setQty] = useState('');
  /* 화면은 늘 기본 단위로 열린다. 피킹을 기록하면 다시 기본 단위로 돌아간다(US6-4). */
  const [entryUnit, setEntryUnit] = useState<EntryUnit>(BASE_UNIT);
  const [sessionPicks, setSessionPicks] = useState<ReadonlyMap<number, SessionPick>>(new Map());
  /* 방금 기록한 피킹 한 건 — 「피킹 3봉지 → 남은 재고 700 EA (7봉지)」. */
  const [pickLog, setPickLog] = useState<string | null>(null);
  /* 출고 확정 결과의 줄 — 패키징으로 넣은 피킹이 있을 때만 선다. */
  const [issuedSummary, setIssuedSummary] = useState<
    { pickingLineId: number; label: string; qty: string; left: string | null }[]
  >([]);
  /* 숫자판은 칸을 눌렀을 때만 선다. 늘 띄우면 라인 목록과 기록 단추를 덮는다. */
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /**
   * 서버가 매긴 출고번호.
   *
   * ⭐ 확정 문구가 「출고를 확정했습니다」뿐이면 **방금 만든 전표를 가리킬 방법이 없어** 작업자가
   *    관리자 웹을 뒤지거나 사람을 불러야 한다. 008 부터 출고 QR 은 발행하지 않는다(아래 `splitLines`).
   *
   * ⚠ 큐에 담긴 건은 서버가 아직 번호를 매기지 않았다 — 그때는 없는 것이 맞다(지어내지 않는다).
   */
  const [issueNo, setIssueNo] = useState<string | null>(null);
  /**
   * 부분 출고로 서버가 만든 분할 LOT(008 · omf-all-around#289) — 떼어 낸 봉지에 붙일 라벨은 POP(P-01-02)에서 찍는다.
   * 응답 라인의 `splitFromLotNo` 가 있는 줄만이다. 큐에 담긴 건은 번호가 아직 없다.
   */
  const [splitLines, setSplitLines] = useState<
    { lotNo: string; splitFromLotNo: string; itemCode: string; qty: string }[]
  >([]);
  /* 피킹 한 건의 결과. 거부를 조용히 넘기면 왜 안 집혔는지 알 수 없다. */
  const [pickOutcome, setPickOutcome] = useState<Outcome | null>(null);
  /** 결과 알림의 대상 — 「RM1001-00012 8 BAG (200 KG) 피킹했습니다」(사용자 결정 2026-12-02 시안 B). */
  const [pickedLabel, setPickedLabel] = useState<{ item: string; qty: string } | null>(null);
  const [issueTypeCode, setIssueTypeCode] = useState<string | null>(null);
  /*
   * 보내는 동안 단추를 잠근다. 장갑 낀 손이 한 번 더 누르면 멱등키가 다른 두 건이 담기고,
   * 서버가 흡수할 수 없어 재고가 두 번 움직인다.
   */
  const [busy, setBusy] = useState(false);
  /* 담기가 실패하면 적은 것이 어디에도 없다. 조용히 넘기지 않는다. */
  const [saveFailed, setSaveFailed] = useState(false);
  const [pickSaveFailed, setPickSaveFailed] = useState(false);
  /*
   * 보내는 중인가. 상태로 두면 같은 틱에 두 번 누른 것을 막지 못한다 - 다시 그리기 전에
   * 두 번째가 들어와 멱등키가 다른 두 건이 담기고, 서버가 흡수하지 못해 재고가 두 번 움직인다.
   * 아래 busy 는 단추를 잠가 보이기 위한 것이고, 실제로 막는 것은 이 자리다.
   */
  const inFlight = useRef(false);
  /*
   * 이 단말이 담은 출고. 담는 순간 적고, 되돌아온 것만 빼고 센다.
   *
   * 보냈는지로 가르면 셸이 배경으로 보낸 것을 아무도 세지 않아, 큐가 비는 순간 담긴 출고를
   * 세는 방어와 함께 꺼진다 - 같은 수량이 한 번 더 나간다. 담긴 것도 나갈 것이므로 함께 세고,
   * 되돌아온 것만 되돌린다.
   *
   * 단말 보관소에 남긴다. 서버는 출고 뒤에도 집은 양을 그대로 내리고 출고를 원천으로 거를
   * 축도 없어, 이미 내보냈는지를 물을 길이 없다 - 단말이 기억하는 수밖에 없다.
   */
  const [issuedRecords, setIssuedRecords] = useState<IssuedRecord[]>([]);

  /*
   * 화면이 다시 서도 남아야 한다. 마운트와 함께 사라지면 지시를 다시 열었을 때 방어가 꺼져,
   * 물건을 다시 집어 들고 나간 뒤에야 서버가 되돌린다 - 실기 실측 2026-09-15.
   */
  useEffect(() => {
    let dropped = false;

    void readIssued().then((records) => {
      if (!dropped) {
        setIssuedRecords(records);
      }
    });

    return () => {
      dropped = true;
    };
  }, []);

  const qtySection = useRef<HTMLElement | null>(null);

  const orders = usePickingOrders();
  const detail = usePickingOrder(orderId);
  const issueTypes = useCodeValues(ISSUE_TYPE);
  const pickingTypes = useCodeValues(PICKING_TYPE);
  const holdReasons = useCodeValues(LOT_HOLD_REASON);

  /*
   * 계약은 보류 사유를 코드로만 내린다. 코드를 그대로 보이면 무엇이 걸렸는지도, 무엇을 하면
   * 풀리는지도 알 수 없다. 형제 화면(M-04-02)과 같은 그룹에서 표시명을 받는다.
   */
  const heldReasonTextOf = (code: string): string => {
    /* 아직 안 온 것을 없는 것으로 말하지 않는다. 셋을 뭉치면 도는 동안 없다고 해 둔다. */
    if (holdReasons.isPending) {
      return t.lines.heldReasonLoading;
    }

    if (holdReasons.isError) {
      return t.lines.heldReasonFailed;
    }

    /* 되돌아온 이름이 코드와 같은지로 가르지 않는다. 표시명이 코드와 같은 값도 있다. */
    const found = (holdReasons.data ?? []).find((each) => each.code === code);

    return found === undefined ? t.lines.heldReasonUnknown(code) : t.lines.heldReason(found.name);
  };

  const order = detail.data?.order ?? null;
  const lines = detail.data?.lines ?? [];
  /*
   * 집은 것을 어디로 가져가는지는 원천 요청에만 있다. 출하 요청에서 나온 지시는 이 화면 몫이
   * 아니라 묻지 않는다.
   */
  const request = useIssueRequest(
    order !== null && order.sourceDocumentTypeCode === MATERIAL_ISSUE_REQUEST
      ? order.sourceDocumentId
      : null,
  );
  const destination = useLocation(request.data?.destinationLocationId ?? null);
  /* 도착은 창고 코드로 보인다(사용자 지시 2026-12-11) — 위치는 받는 쪽이 적치한다. 창고 목록을 못 받으면 위치 코드로 대신한다. */
  const warehouseFacts = useWarehouseFacts();
  const line = lines.find((each) => each.pickingLineId === lineId) ?? null;
  /*
   * 스캔한 LOT 을 읽는다 — 패키징(봉지 등)과 생애(대기 · 폐기)가 여기에만 있다(005 US6 · US1-6).
   * 못 읽어도 피킹은 막지 않는다. 그때는 지금처럼 기본 단위로만 받는다.
   */
  const scannedLot = useScannedLot(line === null ? null : scanned);
  const foundLot = scannedLot.data ?? null;
  const lifecycleNotice = lifecycleNoticeOf(foundLot);
  /*
   * 담긴 피킹을 셈에 넣는다. 서버가 아는 것만 세면 오프라인에서 집은 흔적이 화면에 남지 않아
   * 같은 라인을 다시 집게 되고, 출고 확정도 영영 열리지 않는다.
   */
  const queued = queuedPicksOf(pendingOf(t.record.picked), orderId ?? -1);
  const queuedIssues = queuedIssueCountOf(pendingOf(t.record.issued), orderId ?? -1);
  const done = lines.filter((each) => lineProblemOf(each, queued) === 'done').length;
  /* 잠긴 라인 수. 셈의 분모에는 들어가지만 분자가 될 수 없어 따로 말해 준다. */
  const held = lines.filter((each) => lineProblemOf(each, queued) === 'held').length;
  /* 배경 보내기가 거부당하면 큐에서 빠진다. 화면이 읽지 않으면 사유가 어디에도 보이지 않는다. */
  const returned = rejected.filter((record) => isOfOrder(record.entry, orderId ?? -1));

  const alreadyIssued = issuedQtyByLine(issuedRecords, orderId ?? -1, (key) =>
    rejected.some((each) => each.entry.idempotencyKey === key),
  );
  /* 계획 대비 아직 덜 집은 라인 수 — 안내가 「끝났다」로 읽히지 않게 이 값으로 가른다. */
  const unpickedLines = unpickedLineCount(lines, queued);

  /*
   * 패키징 입력(005 US6). 라인의 LOT 과 같고 대기 · 폐기가 아닌 LOT 에 패키징이 있을 때만 단위를
   * 고른다(US6-3). 보내는 값은 늘 기본 단위다(SC-007).
   */
  const lotMatched =
    line !== null && scanned !== null && isScannedLotOf(line, scanned) && lifecycleNotice === null;
  const packageUnit = lotMatched ? packageUnitOf(foundLot?.package) : null;
  const byPackage = packageUnit !== null && entryUnit === PACKAGE_UNIT;
  const uoms = useUomCodes(foundLot !== null || lines.length > 0);
  /* 라인 표의 소포장 칸 — 라인마다 LOT 의 패키징(시안 B). */
  const linePackages = useLinePackages(lines);
  const baseUom = uomLabelOf(uoms.data, line?.uomId);
  /* 피킹 위치(라인의 출발 창고 · 위치) 재고만 센다(G2 M-a). */
  const lotStock = useLotStock(
    lotMatched ? line.lotId : null,
    lotMatched && order !== null
      ? { warehouseId: order.warehouseId, locationId: line.locationId }
      : null,
  );
  /* 피킹만으로는 현재고가 줄지 않는다. 집어 두고 아직 내보내지 않은 양을 빼서 보인다. */
  const stockNow =
    line === null || lotStock.data === null || lotStock.data === undefined
      ? null
      : lotStock.data - issuableQtyOf(line, queued, alreadyIssued);
  const entry: PackageQtyCheck | null =
    line === null
      ? null
      : checkEntry({
          text: qty,
          entryUnit: byPackage ? PACKAGE_UNIT : BASE_UNIT,
          unit: packageUnit,
          remaining: remainingQtyOf(line, queued),
          stock: stockNow,
        });
  const sendQty = pickQtyText(qty, byPackage ? PACKAGE_UNIT : BASE_UNIT, packageUnit);

  /*
   * 셸이 스스로 큐를 비운다. 그때 다시 조회하지 않으면 담긴 것이 셈에서 빠진 자리에 서버가
   * 아직 모르는 값이 남아, 화면이 안 집은 것으로 되돌아간다 - 작업자는 같은 라인을 다시 집는다.
   */
  const queuedCount = queued.length + queuedIssues;
  const lastQueued = useRef({ orderId, count: queuedCount });

  /*
   * 생산에 넣을 자재를 내보내는 자리다. 매번 고르게 하면 손이 한 번 더 들고 엉뚱한 유형이
   * 섞인다. 고객이 그 값을 지웠으면 사람이 고른다.
   */
  const defaultIssueType = defaultIssueTypeOf(issueTypes.data ?? []);

  useEffect(() => {
    if (issueTypeCode === null && defaultIssueType !== null) {
      setIssueTypeCode(defaultIssueType);
    }
  }, [defaultIssueType, issueTypeCode]);

  useEffect(() => {
    const previous = lastQueued.current;

    lastQueued.current = { orderId, count: queuedCount };

    /* 지시를 갈아타며 줄어든 것은 이 지시가 보낸 것이 아니다. 같은 지시일 때만 본다. */
    if (previous.orderId === orderId && queuedCount < previous.count && orderId !== null) {
      void queryClient.invalidateQueries({ queryKey: pickingKeys.order(orderId) });
    }
  }, [orderId, queryClient, queuedCount]);

  const [scanSeq, setScanSeq] = useState(0);

  const scanField = useScanField({
    onScan: (value) => {
      const code = value.trim();
      /*
       * 스캔한 LOT 이 든 줄을 지금 줄로 연다(사용자 결정 2026-12-02 시안 B) — 줄을 먼저 고르지 않아도 된다. 이미 고른 줄의
       * LOT 이면 그대로 둔다. 어느 줄에도 없으면 고른 줄을 그대로 두고 맞지 않다고 알린다.
       */
      const current = lines.find((each) => each.pickingLineId === lineId);
      const target =
        current !== undefined && isScannedLotOf(current, code)
          ? current
          : lines.find(
              (each) => isScannedLotOf(each, code) && lineProblemOf(each, queued) === null,
            );
      if (target !== undefined && target.pickingLineId !== lineId) {
        setLineId(target.pickingLineId);
        setQty('');
        setEntryUnit(BASE_UNIT);
      }
      setPickOutcome(null);
      setPickedLabel(null);
      setPickLog(null);
      setScanned(code);
      /* 같은 라벨을 다시 스캔한 것도 한 회차다. 값만 보면 두 번째 스캔이 조용히 지나간다. */
      setScanSeq((seq) => seq + 1);
    },
  });

  /*
   * 스캔한 것이 이 라인의 LOT 이 아니라는 것을 소리로도 알린다(공유계약 D-2). 단말을 허리에
   * 매단 채 읽으므로 화면에만 적으면 사람은 통과한 줄 알고 다음 동작으로 넘어간다.
   */
  const scanMissed =
    scanned !== null &&
    (line === null
      ? orderId !== null && lines.length > 0
      : !isScannedLotOf(line, scanned) || lifecycleNotice !== null);

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  /*
   * 맞는 LOT 을 스캔했다는 것도 알린다 — 틀릴 때만 소리가 나면 조용한 것이 통과인지 알 수 없다. LOT 조회가 끝난
   * 뒤에 낸다(대기 · 폐기 LOT 은 조회가 와야 걸러진다). 스캔마다 한 번만 낸다.
   */
  const lotAccepted = lotMatched && !scannedLot.isFetching;
  const signaledSeq = useRef(0);

  useEffect(() => {
    if (lotAccepted && signaledSeq.current !== scanSeq) {
      signaledSeq.current = scanSeq;
      signal('confirm');
    }
  }, [lotAccepted, scanSeq]);

  /*
   * 소포장이 있는 LOT 은 소포장 단위로 연다(사용자 결정 2026-12-02 시안 B 「− 4 BAG +」) — 기본 단위는 단위 단추로 바꾼다.
   * 넣던 값이 있으면 건드리지 않는다.
   */
  useEffect(() => {
    if (lotMatched && packageUnit !== null && qty === '') {
      setEntryUnit(PACKAGE_UNIT);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- LOT 이 맞았을 때만 돈다
  }, [lotMatched, packageUnit?.qtyPerPackage, scanSeq]);
  /*
   * 수량 구획은 꼬리를 맞춘다. 이 구획의 끝에 이 라인 피킹 단추가 있고, 화면 바닥에는
   * 출고 확정 바가 붙어 있다 — 머리를 맞추면 숫자판 높이만큼 밀려 단추가 그 바 아래로
   * 들어가고, 단추 한가운데를 눌러도 바가 받는다(PICK-ISSUE-01 D3). 비워 둘 높이는
   * `.pick-card` 의 `scroll-margin-block-end` 가 정한다.
   */
  useAdvanceTo(scanned !== null, qtySection, 'end');

  /*
   * 뒤로가기는 화면 안 단계를 먼저 되돌린다. 라우터 이력에는 이 화면 하나뿐이라, 두지 않으면
   * 지시와 라인을 고르고 집던 사람이 한 번에 작업 목록까지 나간다.
   */
  useBackStep(orderId !== null && lineId !== null, () => {
    setLineId(null);
    setScanned(null);
    setQty('');
    setEntryUnit(BASE_UNIT);
  });
  useBackStep(orderId !== null && lineId === null, () => {
    setOrderId(null);
  });

  /*
   * 품목 이름은 지시 응답이 실어 온다 - 되짚어 묻지 않는다. 그래서 여기서 갈리는 것은 받는
   * 중인가가 아니라 서버가 그 칸을 줬는가다. 둘 다 안 주면 줄 제목이 공백 한 칸이 되어 어느
   * 줄을 고르는지 알 수 없다.
   */
  const lineItemLabel = (line: PickingLine): string => {
    const label = `${line.itemCode ?? ''} ${line.itemName ?? ''}`.trim();

    return referenceLabel(label === '' ? { kind: 'unknown' } : { kind: 'named', label });
  };

  const chooseLine = (next: PickingLine) => {
    setPickOutcome(null);
    setPickedLabel(null);
    setPickLog(null);
    setLineId(next.pickingLineId);
    setScanned(null);
    setQty('');
    setEntryUnit(BASE_UNIT);
    /* 줄을 골랐으면 다음은 그 줄의 LOT 스캔이다. 누른 줄 단추에 포커스를 두지 않는다. */
    scanField.focus({ preventScroll: true });
  };

  const restart = () => {
    setOrderId(null);
    setLineId(null);
    setScanned(null);
    setQty('');
    setOutcome(null);
    setIssueNo(null);
    setSplitLines([]);
    setPickOutcome(null);
    setPickedLabel(null);
    setIssueTypeCode(null);
    setEntryUnit(BASE_UNIT);
    setSessionPicks(new Map());
    setPickLog(null);
    setIssuedSummary([]);
    scanField.focus();
  };

  const pick = async () => {
    const order = detail.data?.order;

    if (order === undefined || line === null || worker === null || busy || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setPickSaveFailed(false);

    try {
      /* 이 지시의 피킹과 출고를 한 묶음으로 둔다. 앞이 거부되면 뒤가 함께 되돌아간다. */
      const draft = toPickDraft(
        order,
        line,
        sendQty,
        batchIdOf(order.pickingOrderId),
        new Date(),
        worker.workerNo,
        /* 서버가 대체하므로 누적을 보낸다(G2 H3). */
        pickedQtyOf(line, queued),
      );

      /* 담기지 못하면 집은 것이 어디에도 없다. 말하지 않으면 사람은 집힌 줄 안다. */
      try {
        await enqueue(draft);
      } catch {
        setPickSaveFailed(true);
        playErrorTone();
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      /* 서버가 집은 양을 더해 내려준다. 화면이 그 셈을 따로 하지 않는다. */
      await queryClient.invalidateQueries({ queryKey: pickingKeys.order(orderId) });

      /* 결과 알림의 대상 — 소포장으로 넣었으면 「8 BAG (200 KG)」, 아니면 「200 KG」. */
      const baseText = t.pack.qty(formatPackQty(Number(sendQty)), baseUom);
      setPickedLabel({
        item: line.itemCode ?? '',
        qty:
          byPackage && packageUnit !== null
            ? t.pickDone.withBase(
                `${formatPackQty(Number(qty.trim()))} ${packageUnit.unitName}`,
                baseText,
              )
            : baseText,
      });

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        setPickOutcome('rejected');
        playErrorTone();
        return;
      }

      const queuedPick = result === null || result.remaining.some(mine);

      setPickOutcome(queuedPick ? 'queued' : 'sent');
      /* 피킹이 기록됐는지 전송 대기에 들어갔는지 소리로도 가른다. */
      signal(queuedPick ? 'warn' : 'confirm');

      /* 넣은 대로 적어 둔다 — 「피킹 3봉지 → 남은 재고 700 EA (7봉지)」(005 US6). */
      const entered = enteredText(
        Number(qty.trim()),
        byPackage ? PACKAGE_UNIT : BASE_UNIT,
        baseUom,
        packageUnit,
      );
      const left =
        stockNow === null || entry === null
          ? null
          : qtyText(stockNow - entry.baseQty, baseUom, packageUnit);
      const pickedLineId = line.pickingLineId;

      setSessionPicks((prev) => {
        const next = new Map(prev);
        const was = next.get(pickedLineId);

        next.set(pickedLineId, {
          entered: [...(was?.entered ?? []), entered],
          left,
          byPackage: (was?.byPackage ?? false) || byPackage,
        });

        return next;
      });
      setPickLog(left === null ? null : t.pack.log(entered, left));
      setLineId(null);
      setScanned(null);
      setQty('');
      setEntryUnit(BASE_UNIT);
      /*
       * 다음 LOT 을 스캔할 차례다. 누른 단추는 카드와 함께 사라지니 스캔 칸으로 포커스를 돌려,
       * 스캔 구역이 받을 준비가 된 것으로 보이게 한다(현장 요청 2026-12-10). 화면은 움직이지 않는다.
       */
      scanField.focus({ preventScroll: true });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const confirm = async () => {
    const order = detail.data?.order;

    if (
      order === undefined ||
      worker === null ||
      issueTypeCode === null ||
      busy ||
      inFlight.current
    ) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setSaveFailed(false);

    try {
      const draft = toIssueDraft(
        order,
        lines,
        queued,
        issueTypeCode,
        batchIdOf(order.pickingOrderId),
        new Date(),
        worker.workerNo,
        alreadyIssued,
      );

      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        return;
      }

      /*
       * 담긴 뒤에 적는다. 담기지 못한 것을 적으면 나가지도 않은 양이 셈에 들어가 확정이
       * 잠긴다. 담긴 것도 서버로 향하므로 보냈는지로는 가르지 않는다.
       *
       * 적지 못해도 넘어간다. 출고는 이미 큐에 들어갔고, 여기서 멈추면 결과를 말하지 못해
       * 사람은 아무 일도 안 일어난 줄 안다. 기록이 없으면 다시 열었을 때 막지 못할 뿐이고,
       * 그때는 서버가 되돌린다.
       */
      await appendIssued({
        idempotencyKey: draft.idempotencyKey,
        pickingOrderId: order.pickingOrderId,
        lines: issuedLinesOf(draft),
      })
        .then(setIssuedRecords)
        .catch(() => undefined);

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        setOutcome('rejected');
        return;
      }

      const settled = result === null || result.remaining.some(mine) ? 'queued' : 'sent';

      /* 패키징으로 넣은 라인은 넣은 대로 되보인다 — 「3봉지 + 50 EA」 · 「350 EA」(005 US6). */
      setIssuedSummary(
        issuedLinesOf(draft).flatMap((each) => {
          const picked =
            each.pickingLineId === null || each.pickingLineId === undefined
              ? undefined
              : sessionPicks.get(each.pickingLineId);

          return picked === undefined || !picked.byPackage
            ? []
            : [
                {
                  pickingLineId: each.pickingLineId ?? 0,
                  label: picked.entered.join(' + '),
                  qty: t.pack.qty(formatPackQty(each.issueQty), uomLabelOf(uoms.data, each.uomId)),
                  left: picked.left,
                },
              ];
        }),
      );

      /*
       * 큐를 타는 쓰기는 응답이 여기서 끊기면 그 값을 다시 얻을 길이 없어, outbox 가 회차의
       * 응답을 멱등키로 들고 있다(`patterns/outbox/send.ts` 의 `responses`).
       */
      const response = result?.responses.get(draft.idempotencyKey);

      setIssueNo(goodsIssueNoOf(response));
      setSplitLines(
        splitLinesOf(response).map((each) => ({
          lotNo: each.lotNo,
          splitFromLotNo: each.splitFromLotNo,
          itemCode: lines.find((one) => one.pickingLineId === each.pickingLineId)?.itemCode ?? '',
          qty: t.pack.qty(formatPackQty(each.issueQty), uomLabelOf(uoms.data, each.uomId)),
        })),
      );

      /*
       * 나간 뒤에는 목록과 상세를 다시 받는다. 서버가 전기된 지시를 아직 출고할 수 있는 것
       * 에서 빼는데, 다시 묻지 않으면 다음 지시로 돌아온 목록에 그 지시가 그대로 남는다 —
       * 작업자가 그것을 다시 열고 같은 수량이 한 번 더 나갈 수 있다(PICK-ISSUE-01 D1).
       *
       * 대기(queued)에서는 부르지 않는다. 아직 서버가 보지 못한 출고라 목록이 달라질 이유가
       * 없고, 끊긴 자리에서 부르면 실패만 쌓인다.
       */
      if (settled === 'sent') {
        await queryClient.invalidateQueries({ queryKey: pickingKeys.orders() });
        await queryClient.invalidateQueries({
          queryKey: pickingKeys.order(order.pickingOrderId),
        });
        /* 출고로 위치 재고가 줄었다 — 다시 스캔했을 때 옛 재고가 잠깐 보이지 않게 지운다(G2 5차). */
        await queryClient.resetQueries({ queryKey: pickingKeys.stocks() });
      }

      setOutcome(settled);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  if (outcome !== null) {
    return (
      <div className="picking-out">
        {outcome === 'sent' ? (
          <AlertBanner variant="success" title={t.sent.title}>
            {issueNo === null ? null : t.sent.issueNo(issueNo)}
            {splitLines.length === 0 ? null : (
              <div className="picking-out__split" role="group" aria-label={t.sent.splitLegend}>
                <strong>{t.sent.splitHead(splitLines.length)}</strong>
                <span className="picking-out__line-note">{t.sent.splitLegend}</span>
                {splitLines.map((each) => (
                  <div key={each.lotNo} className="picking-out__split-line">
                    <p className="picking-out__issued-row">
                      <strong>{each.itemCode}</strong>
                      <strong>{each.qty}</strong>
                    </p>
                    <span className="picking-out__split-from">{each.splitFromLotNo}</span>
                    <span className="picking-out__split-to">{each.lotNo}</span>
                  </div>
                ))}
              </div>
            )}
          </AlertBanner>
        ) : null}
        {outcome === 'queued' ? (
          <AlertBanner variant="warning" title={t.queued.title}>
            {t.queued.description}
            <span className="picking-out__split-queued">{t.queued.split}</span>
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' || issuedSummary.length === 0 ? null : (
          /* 카드 안 카드를 걷고 한 구획으로(사용자 결정 2026-12-02 시안 B). */
          <section className="picking-out__issued" aria-label={t.pack.issuedLabel}>
            <span className="picking-out__line-note">{t.pack.issuedLabel}</span>
            {issuedSummary.map((each) => (
              <div key={each.pickingLineId} className="picking-out__issued-line">
                <p className="picking-out__issued-row">
                  <span>{each.label}</span>
                  <strong>{each.qty}</strong>
                </p>
                {each.left === null ? null : (
                  <p className="picking-out__issued-row">
                    <span>{t.pack.lotLeft}</span>
                    <strong>{each.left}</strong>
                  </p>
                )}
              </div>
            ))}
          </section>
        )}
        <Button variant="filled" size="2xl" className="picking-out__wide" onClick={restart}>
          {t.another}
        </Button>
      </div>
    );
  }

  if (orderId === null) {
    return (
      <div className="picking-out">
        <PickingOrderList
          orders={orders}
          pickingTypes={pickingTypes.data ?? []}
          onChoose={setOrderId}
        />
      </div>
    );
  }

  const problem = line === null ? null : lineProblemOf(line, queued);
  /* 대기 · 폐기 LOT 은 라인의 LOT 과 번호가 같아도 집을 수 없다(US1-6). */
  const matched = lotMatched;

  /*
   * 여백 표시와 판이 같은 조건을 쓴다. 갈라 적으면 판만 지고 여백이 남아 화면 아래가 빈 채로
   * 굳는다 - 바깥을 눌러 닫는 처리도 판과 함께 사라져 되돌릴 길이 없다.
   */
  const padOpen = keypadOpen && line !== null && matched;

  const qtyMessage = (): string | undefined => {
    if (line === null || qty.trim() === '') {
      return undefined;
    }

    /* 패키징으로 넣을 때는 정수 · 남은 봉지 · 환산한 남은 요청을 본다(005 US6). */
    if (byPackage && packageUnit !== null && entry !== null) {
      switch (entry.problem) {
        case null:
          return undefined;
        case 'notNumber':
        case 'notPositive':
          return t.qty.problem[entry.problem];
        case 'notInteger':
          return t.pack.problem.notInteger(packageUnit.unitName);
        case 'overPackages':
          return t.pack.problem.overPackages(
            packageUnit.unitName,
            formatPackQty(stockNow === null ? 0 : wholePackagesOf(stockNow, packageUnit)),
          );
        case 'overPlanned':
          return t.pack.problem.overPlanned(
            qtyText(remainingQtyOf(line, queued), baseUom, packageUnit),
          );
      }
    }

    const trouble = qtyProblemOf(qty, line, queued);

    if (trouble === null) {
      return undefined;
    }

    return trouble === 'overPlanned'
      ? t.qty.problem.overPlanned(formatPackQty(remainingQtyOf(line, queued)))
      : t.qty.problem[trouble];
  };

  /* 지금 줄을 집을 차례인가 — 그때는 바닥 단추가 [피킹 기록], 아니면 [출고 확정]이다(시안 B). */
  const picking = line !== null && problem === null && matched;
  const unitText = byPackage && packageUnit !== null ? packageUnit.unitName : baseUom;
  const stepLimit =
    line === null
      ? 0
      : byPackage && packageUnit !== null
        ? wholePackagesOf(remainingQtyOf(line, queued), packageUnit)
        : remainingQtyOf(line, queued);
  const stepQty = (delta: number) => {
    const now = Number(qty.trim());
    const next = Math.min(stepLimit, Math.max(0, (Number.isFinite(now) ? now : 0) + delta));
    setQty(next === 0 ? '' : formatPackQty(next));
  };
  const cardFacts =
    line === null
      ? []
      : [
          line.expiryDate !== null && line.expiryDate !== undefined
            ? t.lines.expiry(line.expiryDate)
            : line.manufacturedAt === null || line.manufacturedAt === undefined
              ? ''
              : t.lines.manufactured(line.manufacturedAt.slice(0, 10)),
          line.pickSequenceRank === null || line.pickSequenceRank === undefined
            ? ''
            : t.lines.rank(line.pickSequenceRank),
        ].filter((fact) => fact !== '');
  const heldLines = lines.filter((each) => lineProblemOf(each, queued) === 'held');
  const queuedLines = lines.filter((each) => queuedQtyOf(each, queued) > 0);
  const noOf = (each: PickingLine): number =>
    lines.findIndex((one) => one.pickingLineId === each.pickingLineId) + 1;

  /*
   * 맨 위 결과 · 알림 자리 — 늘 하나다(사용자 지시 2026-12-02). 스캔이 맞지 않으면 그 사실, 피킹 결과는 문장 한 줄과 ✕.
   */
  const scanNotice =
    scanned === null
      ? null
      : line === null
        ? lines.length > 0
          ? t.scan.notInOrder
          : null
        : lifecycleNotice !== null
          ? lifecycleNotice
          : !isScannedLotOf(line, scanned)
            ? t.scan.mismatch(line.lotNo ?? '')
            : null;

  return (
    <div
      className={
        padOpen
          ? 'picking-out with-bottom-action-bar docked-pad-open'
          : 'picking-out with-bottom-action-bar'
      }
    >
      {/*
       * 스캔 칸은 맨 위에 고정한다(사용자 결정 2026-12-02 시안 B). LOT 라벨을 스캔하면 그 LOT 의 줄이 지금 줄이 된다.
       * 스캐너가 못 읽는 라벨은 칸 아래 아이콘으로 손 입력을 연다(공유계약 D-3).
       */}
      <ScanZone
        field={scanField}
        label={required(t.scan.label)}
        prompt={t.scan.placeholder}
        tools={
          <IconButton
            icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
            size="lg"
            aria-label={scanField.manual ? t.scan.manualSubmit : t.scan.manualLabel}
            onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
          />
        }
        standby
      />

      {scanNotice !== null ? (
        <AlertBanner
          variant="error"
          title={scanNotice}
          onDismiss={() => {
            setScanned(null);
          }}
          dismissLabel={t.pickDone.close}
        />
      ) : pickOutcome === null || pickedLabel === null ? null : (
        <AlertBanner
          variant={
            pickOutcome === 'sent' ? 'success' : pickOutcome === 'queued' ? 'warning' : 'error'
          }
          title={
            pickOutcome === 'sent'
              ? t.pickDone.sent(pickedLabel.item, pickedLabel.qty)
              : pickOutcome === 'queued'
                ? t.pickDone.queued(pickedLabel.item, pickedLabel.qty)
                : t.pickDone.rejected(pickedLabel.item)
          }
          onDismiss={() => {
            setPickOutcome(null);
            setPickedLabel(null);
            setPickLog(null);
          }}
          dismissLabel={t.pickDone.close}
        >
          {/* 거부된 피킹은 아래 「전송 실패한 건」 알림이 기록으로 가는 길을 낸다 — 같은 길을 두 번 두지 않는다. */}
          {pickOutcome === 'rejected' ? t.pickOutcome.rejected.description : pickLog}
        </AlertBanner>
      )}
      {line !== null && matched && isOutOfSequence(line, lines, queued) ? (
        <AlertBanner variant="warning" title={t.outOfSequence} />
      ) : null}

      {/* 지시 한 줄 — 번호 · 유형 · 도착. 오른쪽 목록 아이콘이 다른 지시로 간다. 카드 안 카드는 걷었다. */}
      <section className="pick-order" aria-label={t.orders.legend}>
        <div className="pick-order__main">
          <strong className="pick-order__no">{detail.data?.order.pickingOrderNo ?? ''}</strong>
          <span className="pick-order__fact">
            {t.orders.type(
              displayNameOf(pickingTypes.data ?? [], detail.data?.order.pickingTypeCode ?? ''),
            )}
          </span>
          {/* 집은 것을 어디로 가져가는가. 말하지 않으면 그 자리가 사람의 기억에만 남는다. */}
          {destination.isPending && request.data?.destinationLocationId != null ? (
            <span className="pick-order__fact" role="status">
              {t.orders.destinationLoading}
            </span>
          ) : null}
          {request.data?.destinationLocationId === null ? (
            <span className="pick-order__fact">{t.orders.directIssue}</span>
          ) : null}
          {destination.data === undefined ? null : (
            <span className="pick-order__fact">
              {t.orders.destination(
                warehouseFacts(destination.data.warehouseId)?.code ??
                  destination.data.locationCode,
              )}
            </span>
          )}
        </div>
        <IconButton
          icon="list"
          size="lg"
          aria-label={t.orders.change}
          onClick={() => {
            setOrderId(null);
            setLineId(null);
          }}
        />
      </section>
      {request.isError || destination.isError ? (
        <p className="picking-out__note">
          {failureText(
            /* 둘 중 하나라도 닿지 못했으면 연결 문제로 말한다 - 그쪽이 사람이 풀 수 있다. */
            [request.error, destination.error].find(
              (error) => error !== null && toApiError(error).kind === 'network',
            ) ??
              request.error ??
              destination.error,
            t.orders.destinationOffline,
            { other: t.orders.destinationUnknown },
          )}
        </p>
      ) : null}
      {/* 진입 자리에서 말한다. 아래에서만 말하면 다 집어 놓고 마지막에 막힌 것을 안다. */}
      {order !== null && !isOpenOrder(order) ? (
        <AlertBanner variant="error" title={t.orders.closed} />
      ) : null}

      {returned.length === 0 ? null : (
        <AlertBanner variant="error" title={t.returned.title(String(returned.length))}>
          {t.returned.description}
          <Link to="/rejections">{t.rejected.action}</Link>
        </AlertBanner>
      )}

      <section className="picking-out__section" aria-label={t.lines.legend}>
        {/*
         * 보류 라인은 집을 수 없어 셈의 분자가 될 수 없다. 분모에만 넣어 두면 남은 수가 영영
         * 줄지 않아, 다 집고도 아직 할 일이 남은 것처럼 읽힌다. 몇이 잠겨 있는지 함께 적는다.
         */}
        <h2 className="picking-out__title">
          {t.lines.legend}
          <span className="picking-out__count">{t.lines.progress(done, lines.length)}</span>
          {held === 0 ? null : (
            <span className="picking-out__count">{t.lines.heldCount(String(held))}</span>
          )}
        </h2>
        {detail.isPending ? <p role="status">{t.lines.loading}</p> : null}
        {detail.isError ? (
          <FailureBanner variant="error" title={failureText(detail.error, t.lines.loadFailed)} />
        ) : null}
        {detail.data !== undefined && lines.length === 0 ? (
          <AlertBanner variant="warning" title={t.lines.none} />
        ) : null}

        {/*
         * 라인 표(사용자 결정 2026-12-02 시안 B) — No · 품목(코드 굵게 위 · 이름 아래, 사용자 지시 2026-12-11) · 소포장(한 것/해야 할 것) · 수량, 한 줄.
         * 끝난 줄은 초록, 지금 줄은 파란 왼쪽 띠. 줄의 품목 칸을 누르면 그 줄이 지금 줄이 된다 — 보류 · 끝난 줄은 누르지 못한다.
         */}
        {lines.length === 0 ? null : (
          <div className="pick-table__box">
            <table className="pick-table" style={rowNumberStyle(lines.length)}>
              <colgroup>
                <col className="pick-table__col-no" />
                <col />
                <col className="pick-table__col-pack" />
                <col className="pick-table__col-qty" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="pick-table__no">
                    {t.lines.columns.no}
                  </th>
                  <th scope="col">{t.lines.columns.item}</th>
                  <th scope="col" className="pick-table__num">
                    {t.lines.columns.pack}
                  </th>
                  <th scope="col" className="pick-table__num">
                    {t.lines.columns.qty}
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((each, index) => {
                  const trouble = lineProblemOf(each, queued);
                  const unit = linePackages.get(each.pickingLineId) ?? null;
                  const uom = uomLabelOf(uoms.data, each.uomId);
                  const picked = pickedQtyOf(each, queued);

                  return (
                    <tr
                      key={each.pickingLineId}
                      data-done={trouble === 'done'}
                      data-held={trouble === 'held'}
                      data-current={each.pickingLineId === lineId}
                    >
                      <td className="pick-table__no">{index + 1}</td>
                      <td className="pick-table__item">
                        <button
                          type="button"
                          className="pick-table__open"
                          aria-label={t.lines.open(lineItemLabel(each))}
                          aria-pressed={each.pickingLineId === lineId}
                          disabled={trouble !== null}
                          onClick={() => {
                            chooseLine(each);
                          }}
                        >
                          <span className="pick-table__code">{each.itemCode ?? ''}</span>
                          <span className="pick-table__name">{each.itemName ?? ''}</span>
                        </button>
                      </td>
                      <td className="pick-table__num">
                        <span>
                          {unit === null
                            ? t.lines.progressOf(
                                formatPackQty(picked),
                                formatPackQty(each.plannedQty),
                              )
                            : t.lines.progressOf(
                                formatPackQty(wholePackagesOf(picked, unit)),
                                formatPackQty(Math.ceil(each.plannedQty / unit.qtyPerPackage)),
                              )}
                        </span>
                        <small>{unit === null ? uom : unit.unitName}</small>
                      </td>
                      <td className="pick-table__num">
                        <span>{formatPackQty(each.plannedQty)}</span>
                        <small>{uom}</small>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* 한 줄 표에 담지 못한 사실 — 보류 사유와 전송 대기 중인 양. 행 번호로 줄을 가리킨다. */}
        {heldLines.length === 0 && queuedLines.length === 0 ? null : (
          <ul className="pick-notes">
            {heldLines.map((each) => (
              <li key={`held-${String(each.pickingLineId)}`}>
                <span className="pick-notes__no">{noOf(each)}</span>
                <span className="pick-notes__state">{t.lines.held}</span>
                {each.holdReasonCode === null || each.holdReasonCode === undefined ? null : (
                  <span>{heldReasonTextOf(each.holdReasonCode)}</span>
                )}
              </li>
            ))}
            {queuedLines.map((each) => (
              <li key={`queued-${String(each.pickingLineId)}`}>
                <span className="pick-notes__no">{noOf(each)}</span>
                <span>{t.lines.queued(formatPackQty(queuedQtyOf(each, queued)))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/*
       * 지금 줄 카드(시안 B) — 품목코드 · 위치, LOT 이 맞으면 − 수량 + 와 환산 「= 100 KG (25 KG × 4)」. 수량 칸을 누르면
       * 숫자판이 선다(누른 칸에만). LOT 이 맞기 전에는 스캔할 LOT 번호만 보인다.
       */}
      {line === null || problem !== null ? null : (
        <section className="pick-card" aria-label={t.card.label} ref={qtySection}>
          <p className="pick-card__head">
            <strong>{line.itemCode ?? lineItemLabel(line)}</strong>
            {line.locationCode === undefined ? null : <span>{line.locationCode}</span>}
          </p>
          {/*
           * 이 줄을 먼저 집는 까닭 — 유효기한(없으면 제조일)과 선출 순위. 한 줄 표에는 자리가 없어 지금 줄 카드에만 둔다.
           */}
          {cardFacts.length === 0 ? null : (
            <p className="pick-card__facts">
              {cardFacts.map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
            </p>
          )}
          {packageNotesOf(line, packageUnit?.qtyPerPackage ?? null, baseUom, formatPackQty).map(
            (note) => (
              <p key={note} className="pick-card__note">
                {note}
              </p>
            ),
          )}
          {!matched ? (
            <p className="pick-card__lot">{line.lotNo ?? ''}</p>
          ) : (
            <>
              {/*
               * 소포장이 있는 LOT 만 단위를 고른다(US6-3). 소포장 단위로 열린다(시안 B). 단위를 바꾸면 넣던 값을 비운다 —
               * 3 EA 가 3봉지로 읽히면 100 배가 나간다.
               */}
              {packageUnit === null ? null : (
                <div className="pick-card__unit" role="group" aria-label={t.pack.unitLegend}>
                  {(
                    [
                      [BASE_UNIT, baseUom],
                      [
                        PACKAGE_UNIT,
                        t.pack.unitPackage(
                          packageUnit.unitName,
                          formatPackQty(packageUnit.qtyPerPackage),
                          baseUom,
                        ),
                      ],
                    ] as const
                  ).map(([unit, label]) => (
                    <Button
                      key={unit}
                      variant={entryUnit === unit ? 'filled' : 'outlined'}
                      size="lg"
                      aria-pressed={entryUnit === unit}
                      onClick={() => {
                        if (entryUnit !== unit) {
                          setEntryUnit(unit);
                          setQty('');
                        }
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              )}
              <div className="pick-card__stepper">
                <IconButton
                  icon="remove"
                  size="xl"
                  aria-label={t.card.minus}
                  disabled={busy || Number(qty.trim() || '0') <= 0}
                  onClick={() => {
                    stepQty(-1);
                  }}
                />
                <label className="pick-card__value">
                  {/*
                   * 장갑을 끼고 한 손으로 조작한다. 운영체제 키보드는 작은 키가 촘촘하고, 올라오면
                   * 라인 표와 확정 단추를 덮는다(설계 §7-1 · 공유계약 G-6).
                   */}
                  <input
                    id={QTY_FIELD_ID}
                    className="pick-card__input"
                    aria-label={required(t.qty.label)}
                    aria-invalid={qtyMessage() === undefined ? undefined : true}
                    aria-describedby={
                      qtyMessage() === undefined ? undefined : `${QTY_FIELD_ID}-error`
                    }
                    inputMode="none"
                    autoComplete="off"
                    placeholder="0"
                    value={qty}
                    onChange={(event) => {
                      setQty(event.target.value);
                    }}
                    onFocus={() => {
                      setKeypadOpen(true);
                    }}
                  />
                  <span className="pick-card__unit-name">{unitText}</span>
                </label>
                <IconButton
                  icon="add"
                  size="xl"
                  aria-label={t.card.plus}
                  disabled={busy || Number(qty.trim() || '0') >= stepLimit}
                  onClick={() => {
                    stepQty(1);
                  }}
                />
              </div>
              {qtyMessage() === undefined ? null : (
                <p id={`${QTY_FIELD_ID}-error`} className="pick-card__error" role="alert">
                  {qtyMessage()}
                </p>
              )}
              {/* 확정 전에 환산을 보인다 — 「= 100 KG (25 KG × 4)」(US6-1). */}
              {byPackage && packageUnit !== null && entry !== null && entry.problem === null ? (
                <p className="pick-card__conversion">
                  {t.card.conversion(
                    t.pack.qty(formatPackQty(entry.baseQty), baseUom),
                    t.pack.qty(formatPackQty(packageUnit.qtyPerPackage), baseUom),
                    formatPackQty(Number(qty.trim())),
                  )}
                </p>
              ) : null}
              {stockNow === null ? null : (
                <p className="picking-out__stock">
                  <span>{t.pack.stockLabel}</span>
                  <strong>{qtyText(stockNow, baseUom, packageUnit)}</strong>
                </p>
              )}
              {stockNow !== null && entry !== null && entry.problem === null ? (
                <p className="picking-out__note">
                  {t.pack.after(qtyText(stockNow - entry.baseQty, baseUom, packageUnit))}
                </p>
              ) : null}
            </>
          )}
          {pickSaveFailed ? <AlertBanner variant="error" title={t.saveFailed} /> : null}
        </section>
      )}

      <section className="picking-out__section">
        {issueTypes.isError ? <AlertBanner variant="error" title={t.issueTypeLoadFailed} /> : null}
        {issueTypes.isSuccess && issueTypes.data.length === 0 ? (
          <AlertBanner variant="warning" title={t.noIssueType} />
        ) : null}
        {/* 기본값이 잡히면 고를 일이 없다. 고객이 그 값을 지웠을 때만 고르게 연다. */}
        {issueTypes.data === undefined ||
        issueTypes.data.length === 0 ||
        defaultIssueType !== null ? null : (
          <div className="picking-out__field">
            <label htmlFor="picking-issue-type">{t.issueTypeLabel}</label>
            <Select
              id="picking-issue-type"
              placeholder={t.issueTypePlaceholder}
              size="xl"
              value={issueTypeCode}
              onChange={(value) => {
                setIssueTypeCode(String(value));
              }}
              options={issueTypes.data.map((each) => ({ value: each.code, label: each.name }))}
            />
          </div>
        )}
        {saveFailed ? <AlertBanner variant="error" title={t.saveFailed} /> : null}
        {/*
         * 이 화면이 지금 보내는 중이면 큐에 잠깐 실린 그 출고다 — 「이미 전송 대기 중」이라 하지 않는다(G2 5차 · 요청은 한 번).
         */}
        {queuedIssues === 0 || busy ? null : (
          <AlertBanner variant="warning" title={t.issueQueued} />
        )}
        {/*
          ⛔ **「집어 둔 것을 다 내보냈다」와 「지시가 끝났다」를 가른다.** 부분 출고 직후에는
          앞의 것이 참인데 계획에는 아직 남은 수량이 있다 — 한 문구로 합치면 작업자가 끝난
          줄 알고 나가고 잔량이 그대로 남는다(omf-all-around#49 · 실기 재현).
        */}
        {hasIssuedAllPicked(lines, alreadyIssued, queued) ? (
          unpickedLines > 0 ? (
            <AlertBanner variant="warning" title={t.allPickedIssued(unpickedLines)} />
          ) : (
            <AlertBanner variant="info" title={t.allIssued} />
          )
        ) : null}
      </section>

      {/*
       * 바닥 단추는 하나다(시안 B) — 지금 줄의 LOT 이 맞으면 [피킹 기록], 아니면 [출고 확정]. 둘을 함께 세우면 어느 것이
       * 지금 할 일인지 갈리지 않는다.
       */}
      {picking ? (
        <BottomActionBar
          primary={{
            label: t.pick,
            busy,
            disabled:
              busy ||
              !loaded ||
              (byPackage && entry?.problem !== null) ||
              !canPick(line, scanned, sendQty, worker !== null, queued),
            onClick: () => void pick(),
          }}
        />
      ) : (
        <BottomActionBar
          primary={{
            label: t.submit,
            busy,
            disabled:
              busy ||
              !loaded ||
              !canConfirmIssue(
                order,
                lines,
                worker !== null,
                queued,
                queuedIssues,
                alreadyIssued,
              ) ||
              issueTypeCode === null,
            onClick: () => void confirm(),
          }}
        />
      )}

      {!padOpen ? null : (
        <DockedNumberPad
          head={t.qty.label}
          fieldId={QTY_FIELD_ID}
          value={qty}
          onChange={setQty}
          onClose={() => {
            setKeypadOpen(false);
            /*
             * 수량을 다 넣었다. 포커스가 수량 칸에 남으면 스캔 구역이 멈춘 채로 보여 스캔이 안
             * 되는 줄 안다(현장 요청 2026-12-10). 바로 아래 [피킹 기록]을 눌러야 하니 화면은
             * 움직이지 않는다.
             */
            scanField.focus({ preventScroll: true });
          }}
          max={stepLimit}
          allowDecimal={!byPackage}
        />
      )}
    </div>
  );
};
