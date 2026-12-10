import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { createIdempotencyKey, joinSummary, type OutboxDraft } from '../../patterns/outbox';
import { packagesToBase, type EntryUnit, type PackageUnit } from '../../patterns/package-qty';

export type PickingOrder = components['schemas']['PickingOrder'];
export type PickingLine = components['schemas']['PickingLine'];
export type PickingLinePick = components['schemas']['PickingLinePick'];
export type GoodsIssueCreate = components['schemas']['GoodsIssueCreate'];
export type MaterialIssueRequest = components['schemas']['MaterialIssueRequest'];
export type GoodsIssueLineUpsert = components['schemas']['GoodsIssueLineUpsert'];

/**
 * 출고 원천 문서의 유형.
 *
 * 이 화면의 출고는 피킹 지시에서 나온다. 계약이 값을 리소스 이름으로 정해 두어 고객이 늘리는
 * 값이 아니다 - 공통코드로 받지 않는다.
 */
export const SOURCE_DOCUMENT_TYPE = 'PICKING_ORDER';

/** 출고 유형 값 목록을 받는 그룹. */
export const ISSUE_TYPE = 'ISSUE_TYPE';

/** 피킹 지시 유형 값 목록을 받는 그룹. 계약은 코드만 내리고 표시명은 여기서 온다. */
export const PICKING_TYPE = 'PICKING_TYPE';

/**
 * 이 화면이 내는 출고의 유형.
 *
 * 생산에 넣을 자재를 내보내는 자리다. 매번 고르게 하면 손이 한 번 더 들고 엉뚱한 유형이
 * 섞인다. 고객이 이 값을 지웠으면 고를 수 있게 열어 둔다 - 목록은 서버가 갖는다.
 */
export const PRODUCTION_ISSUE_TYPE = 'PRODUCTION';

export const defaultIssueTypeOf = (codes: { code: string }[]): string | null =>
  codes.some((each) => each.code === PRODUCTION_ISSUE_TYPE) ? PRODUCTION_ISSUE_TYPE : null;

/**
 * 아직 출고할 수 있는 지시의 상태. 값 목록이 확정돼 있고 시스템이 소유한다.
 *
 * 전기완료는 재고가 이미 나간 것이고 취소 요청과 취소 완료는 나갈 것이 아니다. 셋 다 여기
 * 담지 않는다.
 */
export const OPEN_ORDER_STATUS = 'REGISTERED';

/**
 * 이 지시로 아직 출고할 수 있는가.
 *
 * 라인의 집은 양은 출고 뒤에도 그대로 내려와, 전기된 지시를 다시 열면 화면이 같은 수량을 한
 * 번 더 실을 수 있다 - 즉시 전기라 되돌릴 수 없다. 단말이 기억하는 것으로는 재시작을 넘지
 * 못해 전표 상태로 가른다.
 */
export const isOpenOrder = (order: PickingOrder): boolean => order.statusCode === OPEN_ORDER_STATUS;

/**
 * 큐에 담긴 피킹 한 건. 경로와 본문에서 뽑아 낸다. `pickedQty` 는 그 라인의 **누적** 집은 양이다 — 서버 `:pick` 이 값을
 * 대체하므로(G2 H3 · Q23) 본문에 누적을 싣는다.
 */
export interface QueuedPick {
  pickingLineId: number;
  pickedQty: number;
}

const PICK_PATH = /\/logistics\/picking-orders\/(\d+)\/lines\/(\d+):pick$/;

const ISSUE_PATH = '/logistics/goods-issues';

/** 큐에 담긴 한 건. 경로와 본문만 본다 - 큐는 화면을 가리지 않고 한 줄로 쌓인다. */
export interface QueuedEntry {
  path: string;
  body: unknown;
}

const isPickOf = (entry: QueuedEntry, pickingOrderId: number): boolean =>
  Number(PICK_PATH.exec(entry.path)?.[1] ?? Number.NaN) === pickingOrderId;

const isIssueOf = (entry: QueuedEntry, pickingOrderId: number): boolean => {
  if (entry.path !== ISSUE_PATH) {
    return false;
  }

  const body = entry.body as {
    sourceDocumentTypeCode?: unknown;
    sourceDocumentId?: unknown;
  } | null;

  return (
    body?.sourceDocumentTypeCode === SOURCE_DOCUMENT_TYPE &&
    body.sourceDocumentId === pickingOrderId
  );
};

/** 이 지시에서 나온 건인가. 되돌아온 건 중 이 화면 몫을 고를 때 쓴다. */
export const isOfOrder = (entry: QueuedEntry, pickingOrderId: number): boolean =>
  isPickOf(entry, pickingOrderId) || isIssueOf(entry, pickingOrderId);

/**
 * 큐에 담긴 이 지시의 출고 건수.
 *
 * 담긴 출고는 서버에 없어 다음 조회에도 나타나지 않는다. 그것을 세지 않으면 같은 지시를 다시
 * 열어 한 번 더 확정할 수 있고, 두 건이 각자 멱등키를 들고 나가 재고가 두 번 깎인다.
 */
export const queuedIssueCountOf = (entries: QueuedEntry[], pickingOrderId: number): number =>
  entries.filter((entry) => isIssueOf(entry, pickingOrderId)).length;

/**
 * 큐에 담긴 것 중 이 지시의 피킹만 골라 낸다.
 *
 * 큐는 화면을 가리지 않고 한 줄로 쌓이므로 다른 지시의 건이 섞여 있다. 경로에서 지시와 라인을
 * 읽어 이 화면 몫만 센다.
 */
export const queuedPicksOf = (entries: QueuedEntry[], pickingOrderId: number): QueuedPick[] =>
  entries.flatMap((entry) => {
    const matched = PICK_PATH.exec(entry.path);

    if (matched === null || Number(matched[1]) !== pickingOrderId) {
      return [];
    }

    const body = entry.body as { pickedQty?: unknown } | null;
    const qty = typeof body?.pickedQty === 'number' ? body.pickedQty : 0;

    return [{ pickingLineId: Number(matched[2]), pickedQty: qty }];
  });

export type LineProblem = 'held' | 'done';

/**
 * 집은 양 — 그 라인의 마지막으로 담은 피킹(누적)이 있으면 그것, 없으면 서버가 아는 양. 화면이 보이는 수는 이것이다.
 *
 * 큐에 담긴 건은 서버 응답에 없다. 셈에 넣지 않으면 화면이 안 집은 것으로 보여 같은 라인을 다시 집는다.
 * ⚠ 서버 `:pick` 은 집은 양을 **대체**한다(G2 H3 · Q23) — 담긴 것을 더하지 않고 마지막 누적을 쓴다. 더하면 「봉지 3 → EA 50」에서
 * 화면은 350 인데 서버는 50 이 된다.
 */
export const pickedQtyOf = (line: PickingLine, queued: QueuedPick[]): number =>
  queued.filter((each) => each.pickingLineId === line.pickingLineId).at(-1)?.pickedQty ??
  line.pickedQty;

/** 아직 서버에 닿지 않은 피킹의 몫(누적 − 서버가 아는 양). */
export const queuedQtyOf = (line: PickingLine, queued: QueuedPick[]): number =>
  pickedQtyOf(line, queued) - line.pickedQty;

export const remainingQtyOf = (line: PickingLine, queued: QueuedPick[] = []): number =>
  line.plannedQty - pickedQtyOf(line, queued);

/**
 * 이 라인을 지금 집을 수 있는가.
 *
 * 보류는 서버가 표시해 내려준다 - 화면이 따로 판정하지 않는다. 판정 정본이 하나여야 오프라인
 * 에서 화면이 다르게 판단하는 일이 없다.
 */
export const lineProblemOf = (line: PickingLine, queued: QueuedPick[] = []): LineProblem | null => {
  if (line.held === true) {
    return 'held';
  }

  return pickedQtyOf(line, queued) >= line.plannedQty ? 'done' : null;
};

export type QtyProblem = 'notNumber' | 'notPositive' | 'overPlanned';

export const qtyProblemOf = (
  text: string,
  line: PickingLine,
  queued: QueuedPick[] = [],
): QtyProblem | null => {
  const trimmed = text.trim();
  const value = Number(trimmed);

  if (trimmed === '' || !Number.isFinite(value)) {
    return 'notNumber';
  }

  if (value <= 0) {
    return 'notPositive';
  }

  return value > remainingQtyOf(line, queued) ? 'overPlanned' : null;
};

/**
 * 스캔한 LOT 이 이 라인의 것인가.
 *
 * 라인이 가리키는 LOT 번호를 응답이 함께 내려준다 - 번호를 되짚어 부르지 않는다. 다른 LOT 을
 * 집으면 계획과 어긋난 채로 출고가 나가고, 서버도 그것을 400 으로 막는다.
 */
export const isScannedLotOf = (line: PickingLine, scanned: string): boolean =>
  line.lotNo !== undefined && line.lotNo === scanned;

/** 선출 순서를 지켰는가. 서버가 매긴 순위를 화면이 다시 계산하지 않는다. */
export const isOutOfSequence = (
  line: PickingLine,
  lines: PickingLine[],
  queued: QueuedPick[] = [],
): boolean => {
  const rank = line.pickSequenceRank;

  if (rank === null || rank === undefined) {
    return false;
  }

  return lines.some(
    (each) =>
      each.itemId === line.itemId &&
      lineProblemOf(each, queued) === null &&
      each.pickSequenceRank !== null &&
      each.pickSequenceRank !== undefined &&
      each.pickSequenceRank < rank,
  );
};

export const canPick = (
  line: PickingLine | null,
  scanned: string | null,
  qty: string,
  hasWorker: boolean,
  queued: QueuedPick[] = [],
): boolean => {
  if (!hasWorker || line === null || scanned === null) {
    return false;
  }

  if (lineProblemOf(line, queued) !== null || !isScannedLotOf(line, scanned)) {
    return false;
  }

  return qtyProblemOf(qty, line, queued) === null;
};

/**
 * 아직 내보내지 않은 양. 이것이 0 이면 실을 것이 없다.
 *
 * 서버가 출고 뒤에도 집은 양을 그대로 내려주고 라인에 이미 내보낸 양을 담은 자리가 없어,
 * 이 단말이 내보낸 것을 화면이 기억해 빼지 않으면 같은 수량이 한 번 더 나간다.
 */
export const issuableQtyOf = (
  line: PickingLine,
  queued: QueuedPick[] = [],
  alreadyIssued: ReadonlyMap<number, number> = new Map(),
): number => pickedQtyOf(line, queued) - (alreadyIssued.get(line.pickingLineId) ?? 0);

/**
 * 계획 대비 아직 집지 않은 라인이 몇 건인가.
 *
 * ⭐ **건수로 센다 — 수량을 더하지 않는다.** 라인마다 단위가 다를 수 있어(개·kg·m) 합계는
 * 뜻이 서지 않는다.
 */
export const unpickedLineCount = (lines: PickingLine[], queued: QueuedPick[] = []): number =>
  lines.filter((line) => remainingQtyOf(line, queued) > 0).length;

/**
 * 집어 둔 것을 **모두 내보낸** 상태인가.
 *
 * ⛔ **이것은 「지시가 끝났다」가 아니다.** 부분 출고 직후에는 「집은 양 = 출고한 양」이라 이
 * 값이 참이 되는데, 계획에는 아직 남은 수량이 있다. 둘을 한 문구로 합치면 작업자가 지시가
 * 끝난 줄 알고 나간다(omf-all-around#49 — 실기 재현).
 */
export const hasIssuedAllPicked = (
  lines: PickingLine[],
  alreadyIssued: ReadonlyMap<number, number>,
  queued: QueuedPick[] = [],
): boolean =>
  alreadyIssued.size > 0 && !lines.some((line) => issuableQtyOf(line, queued, alreadyIssued) > 0);

/**
 * 한 건이라도 집었으면 출고를 확정할 수 있다. 모자란 만큼은 부분 출고로 남는다.
 *
 * 담아 둔 것도 집은 것으로 센다. 서버가 아는 것만 세면 오프라인에서 확정이 영영 열리지
 * 않는데, 이 화면은 오프라인 출고를 전제한다.
 *
 * 이미 담긴 출고가 있으면 막는다. 확정은 되돌릴 수 없는 재고 차감이고, 담긴 것은 서버가 아직
 * 몰라 조회로는 드러나지 않는다.
 */
export const canConfirmIssue = (
  order: PickingOrder | null,
  lines: PickingLine[],
  hasWorker: boolean,
  queued: QueuedPick[] = [],
  queuedIssues = 0,
  alreadyIssued: ReadonlyMap<number, number> = new Map(),
): boolean =>
  order !== null &&
  isOpenOrder(order) &&
  hasWorker &&
  queuedIssues === 0 &&
  lines.some((line) => issuableQtyOf(line, queued, alreadyIssued) > 0);

const pad = (value: number): string => String(value).padStart(2, '0');

export const businessDateOf = (now: Date): string =>
  `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

/**
 * 피킹 본문에 싣는 수량(기본 단위 글자) — 패키징으로 넣었으면 「패키징 수 × 패키징당 수량」(SC-007).
 *
 * ⛔ 서버 본문은 바뀌지 않는다 — 패키징 수를 그대로 실으면 3봉지가 3 EA 로 나간다.
 * 패키징이 없는 LOT 은 입력 단위가 무엇이든 넣은 값 그대로다(US6-3).
 */
export const pickQtyText = (
  text: string,
  entryUnit: EntryUnit,
  unit: PackageUnit | null,
): string => {
  if (entryUnit !== 'package' || unit === null) {
    return text;
  }

  const count = Number(text.trim());

  return text.trim() === '' || !Number.isFinite(count) ? text : String(packagesToBase(count, unit));
};

/**
 * 피킹 한 번. `qty` 는 이번에 넣은 양(기본 단위)이고, 본문에는 **이미 집은 양 + 이번** 누적을 싣는다 — 서버 `:pick` 이 대체하기
 * 때문이다(G2 H3 · Q23). `alreadyPickedQty` 는 `pickedQtyOf(line, queued)`(담긴 것 포함).
 */
export const toPickDraft = (
  order: PickingOrder,
  line: PickingLine,
  qty: string,
  batchId: string,
  now: Date,
  workerNo: string,
  alreadyPickedQty = 0,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: PickingLinePick = {
    pickedQty: alreadyPickedQty + Number(qty.trim()),
    lotId: line.lotId,
    businessDate: businessDateOf(now),
    occurredAt,
  };

  return {
    label: messages.materialPicking.record.picked,
    /* 전송 대기 · 전송 실패 목록에서 어느 LOT 을 얼마나 피킹한 기록인지 알린다. */
    summary: joinSummary(line.lotNo ?? line.itemCode, qty),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: `/logistics/picking-orders/${String(order.pickingOrderId)}/lines/${String(line.pickingLineId)}:pick`,
    body,
    batchId,
    occurredAt,
    confirmation: 'pending',
  };
};

/**
 * 출고 확정.
 *
 * 등록과 전기를 한 요청으로 보낸다 - 둘로 나누면 오프라인 큐에 중간 상태가 남는다.
 *
 * 도착지를 비운다. 계약이 선택으로 두었고, 이 화면에는 그 위치를 받을 경로가 없다 - 지어낸
 * 값을 실으면 엉뚱한 자리로 나간 것으로 기록된다.
 */
/** 이 초안이 실제로 싣는 줄. 무엇이 나갔는지 화면이 세려면 본문을 되짚지 않고 이것을 쓴다. */
export const issuedLinesOf = (draft: OutboxDraft): GoodsIssueLineUpsert[] =>
  (draft.body as GoodsIssueCreate).lines;

export const toIssueDraft = (
  order: PickingOrder,
  lines: PickingLine[],
  queued: QueuedPick[],
  issueTypeCode: string,
  batchId: string,
  now: Date,
  workerNo: string,
  alreadyIssued: ReadonlyMap<number, number> = new Map(),
): OutboxDraft => {
  const occurredAt = now.toISOString();
  /*
   * 집은 만큼만 나간다. 안 집은 라인은 부족분으로 남는다.
   *
   * 이미 내보낸 만큼은 뺀다. 서버가 출고 뒤에도 집은 양을 그대로 내려주어, 빼지 않으면 같은
   * 지시를 다시 열었을 때 같은 수량이 한 번 더 나간다 - 즉시 전기라 되돌릴 수 없다.
   */
  const issued: GoodsIssueLineUpsert[] = lines
    .map((line) => ({ line, qty: issuableQtyOf(line, queued, alreadyIssued) }))
    .filter((each) => each.qty > 0)
    .map(({ line, qty }) => ({
      pickingLineId: line.pickingLineId,
      itemId: line.itemId,
      lotId: line.lotId,
      issueQty: qty,
      uomId: line.uomId,
      sourceLocationId: line.locationId,
    }));

  const body: GoodsIssueCreate = {
    issueTypeCode,
    sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE,
    sourceDocumentId: order.pickingOrderId,
    sourceWarehouseId: order.warehouseId,
    issuedAt: occurredAt,
    sendToErp: true,
    /* 나누면 큐에 중간 상태가 남는다. */
    postImmediately: true,
    businessDate: businessDateOf(now),
    occurredAt,
    lines: issued,
  };

  return {
    label: messages.materialPicking.record.issued,
    /* 전송 대기 · 전송 실패 목록에서 어느 피킹 지시의 출고인지 알린다. */
    summary: joinSummary(order.pickingOrderNo, messages.taskFlow.record.count(issued.length)),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: '/logistics/goods-issues',
    body,
    batchId,
    occurredAt,
    confirmation: 'pending',
  };
};

/** 소수 여섯 자리까지 — 봉지 곱에서 생기는 부동소수 찌꺼기를 걷는다. */
const PIECE_PRECISION = 1e6;

/** 출고 때 나뉠 모양 — 소포장 크기 조각 수와 소포장보다 작은 나머지(없으면 null). 서버 분할과 같은 규칙이다. */
export const bagSplitOf = (
  qty: number,
  bag: number,
): { count: number; rest: number | null } | null => {
  if (!(bag > 0) || !(qty > 0)) return null;
  const count = Math.floor(Math.round((qty / bag) * PIECE_PRECISION) / PIECE_PRECISION);
  const rest = Math.round((qty - count * bag) * PIECE_PRECISION) / PIECE_PRECISION;
  return { count, rest: rest > 0 ? rest : null };
};

/**
 * 지금 줄 카드의 소포장 안내. 요청 때 소포장 단위로 맞춘 줄이면 요청의 필요 수량을 알리고, 스캔한 LOT 의 봉지가 요청 때 쓴
 * 크기와 다르면 출고 때 어떻게 나뉘는지 알린다 — 출고는 LOT 봉지를 따라 나뉜다.
 */
export const packageNotesOf = (
  line: Pick<PickingLine, 'plannedQty' | 'requiredQty' | 'packageQty'>,
  lotBag: number | null,
  uom: string,
  format: (qty: number) => string,
): string[] => {
  const notes: string[] = [];
  if (line.requiredQty != null && line.packageQty != null) {
    notes.push(messages.packageFit.picking(format(line.packageQty), format(line.requiredQty), uom));
  }
  const split = lotBag === null ? null : bagSplitOf(line.plannedQty, lotBag);
  // 봉지 하나에 못 미치면 나뉘지 않는다 — 「× 0」 을 보이지 않는다.
  if (
    lotBag !== null &&
    split !== null &&
    split.count > 0 &&
    line.packageQty != null &&
    lotBag !== line.packageQty
  ) {
    notes.push(
      messages.packageFit.lotBagDiffers(
        format(lotBag),
        split.count,
        split.rest === null ? null : format(split.rest),
        uom,
      ),
    );
  }
  return notes;
};
