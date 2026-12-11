import type { ApiClient, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { runRequest } from '../../patterns/request';
import {
  parseCountedQty,
  parseVarianceReason,
  type LineDraftEntry,
  type LineDrafts,
  type QtyParse,
  type ReasonParse,
} from '../stocktaking/line-draft';
import {
  LOCATION_LINE_PAGE_SIZE,
  toBusinessDate,
  toOccurredAt,
} from '../stocktaking/line-replace-request';
import { toCountLineView, type CountLineView } from '../stocktaking/types';
import { isReasonRequired, isVarianceStale } from '../stocktaking/variance-rule';

/**
 * 현황 관리 안의 재고실사(omf-all-around#393) — 실사 줄을 읽고, 입력을 겹치고, 위치 단위로 보낼 본문을 만든다.
 *
 * 화면 부품 없이 값만 다룬다. 재고실사 탭(`screens/stocktaking`)의 입력 검사 · 본문 조립 규칙을 그대로 쓰되,
 * 두 가지가 다르다(명세 2장).
 *
 * - **위치의 줄을 전부 보내지 않아도 된다.** LOT마다 넣고 위치 단위로 저장한다 — 손대지 않은 미실사 줄은 보내지
 *   않아 미실사로 남고, 이미 센 줄은 저장된 값 그대로 다시 보낸다(서버는 보내지 않은 줄을 미실사로 되돌린다).
 * - **입력칸은 저장된 값을 보인다.** 고치지 않은 줄은 서버 값이 곧 화면 값이다.
 */

const t = messages.stocktaking;

type Client = ApiClient['client'];
type InventoryCountLineReplace = components['schemas']['InventoryCountLineReplace'];
type InventoryCountLineUpsert = components['schemas']['InventoryCountLineUpsert'];

/** 서버가 판정한 잠김 까닭(계약 `InventoryCountLine.adjustmentLockCode`) — 결재 중 · 승인됨(반영 전). */
export type AdjustmentLockCode = NonNullable<
  components['schemas']['InventoryCountLine']['adjustmentLockCode']
>;

/** 실사 줄 + 저장된 실사 시각. 다시 보낼 때 손대지 않은 줄의 시각을 바꾸지 않으려고 함께 든다. */
export interface CountLine extends CountLineView {
  countedAt: string | null;
  /**
   * 결재 중 · 승인된(반영 전) 조정이 잡아 다시 셀 수 없는 줄의 까닭(omf-all-around#451). 서버가 저장을 거절하는 판정과 같은
   * 값이라 화면은 결재 상세를 따로 읽지 않는다. `null` 이면 다시 셀 수 있다.
   */
  adjustmentLockCode: AdjustmentLockCode | null;
}

/**
 * 실사 줄을 무엇으로 좁혀 읽는가 — 위치 하나 · 품목 하나(서버 조건 그대로). `wholeCount` 는 실사 전체 줄(실사 입력 ·
 * omf-all-around#405)이며 서버에는 조건 없이 묻는다.
 */
export type CountLineFilter = { locationId: number } | { itemId: number } | { wholeCount: true };

/** 한 조건의 실사 줄 전부. `isComplete`가 거짓이면 쪽을 끝까지 읽지 못했다(저장을 막는다). */
export interface CountLineSet {
  items: CountLine[];
  total: number;
  isComplete: boolean;
}

/**
 * 실사 줄을 읽는 쪽 수의 상한(200줄 × 100쪽 = 2만 줄) — 서버 총계가 어긋나도 끝없이 부르지 않게 한다(성능 점검 상-1).
 * 넘으면 `isComplete` 가 거짓이라 저장이 막힌다.
 */
export const COUNT_LINE_MAX_PAGES = 100;

/**
 * 조건에 걸린 실사 줄을 **쪽 끝까지** 읽는다. 서버는 한 쪽에 200줄까지 준다(명세 2장 확인함).
 * 한 쪽이라도 비어 오면 거기서 멈추고 `isComplete`로 알린다 — 무한히 돌지 않는다.
 */
export const fetchAllCountLines = async (
  client: Client,
  inventoryCountId: number,
  filter: CountLineFilter,
): Promise<CountLineSet> => {
  const items: CountLine[] = [];
  let total = 0;
  let page = 1;

  for (;;) {
    const data = await runRequest(() =>
      client.GET('/inventory/counts/{inventoryCountId}/lines', {
        params: {
          path: { inventoryCountId },
          query: { ...('wholeCount' in filter ? {} : filter), page, size: LOCATION_LINE_PAGE_SIZE },
        },
      }),
    );

    total = data.page.total;
    items.push(
      ...data.items.map((line) => ({
        ...toCountLineView(line),
        countedAt: line.counted ? line.countedAt : null,
        adjustmentLockCode: line.adjustmentLockCode ?? null,
      })),
    );

    if (items.length >= total || data.items.length === 0 || page >= COUNT_LINE_MAX_PAGES) break;

    page += 1;
  }

  return { items, total, isComplete: items.length >= total };
};

/** 입력칸에 보일 실물 수량 — 고친 값, 없으면 저장된 값. 미실사면 빈칸. */
export const qtyTextOf = (drafts: LineDrafts, line: CountLine): string =>
  drafts[line.inventoryCountLineId]?.countedQty ?? (line.counted ? String(line.countedQty) : '');

/**
 * 한 줄의 입력을 바꾼다. 그 줄을 처음 고칠 때는 **저장된 수량 · 사유를 먼저 채운다** — 비워 두면 사유만 골라도 저장된
 * 실물 수량이 칸에서 사라지고(빈 초안 값이 저장된 값을 가린다), 그대로 저장하면 그 줄이 미실사로 돌아간다(사용자 보고 · omf-all-around#405).
 */
export const patchLineDraft = (
  drafts: LineDrafts,
  line: CountLine,
  patch: { countedQty?: string; varianceReason?: string },
): LineDrafts => {
  const id = line.inventoryCountLineId;
  const base = drafts[id] ?? {
    countedQty: line.counted ? String(line.countedQty) : '',
    varianceReason: line.varianceReasonCode ?? '',
  };

  return { ...drafts, [id]: { ...base, ...patch } };
};

/** 선택칸에 보일 차이 사유 — 고친 값, 없으면 저장된 값. */
export const reasonCodeOf = (drafts: LineDrafts, line: CountLine): string =>
  drafts[line.inventoryCountLineId]?.varianceReason ?? line.varianceReasonCode ?? '';

/**
 * 이 줄을 **이 화면에서 고쳤고 아직 저장하지 않았는가.** 저장된 값과 같으면 고치지 않은 것으로 본다 —
 * 같은 값을 다시 친 것까지 「입력 중」으로 세면 저장할 것이 없는데 버리기 확인이 뜬다.
 */
export const isLineEdited = (drafts: LineDrafts, line: CountLine): boolean => {
  const entry = drafts[line.inventoryCountLineId];

  if (entry === undefined) return false;

  const qty = parseCountedQty(entry.countedQty);
  const sameQty = line.counted
    ? qty.kind === 'qty' && qty.value === line.countedQty
    : qty.kind === 'empty';
  const sameReason = entry.varianceReason.trim() === (line.varianceReasonCode ?? '');

  return !(sameQty && sameReason);
};

/**
 * 저장할 줄인가 — 값이 달라진 줄(`isLineEdited`)에 더해, 사용자가 칸에 수량을 직접 넣은 줄은 저장된 값과 같아도 저장한다
 * (같은 수량을 다시 세어 확인한 것 · 사용자 보고 omf-all-around#405). 버리기 확인(`hasEditedLine`)은 값이 달라진 줄만 본다.
 */
export const isLineToSave = (drafts: LineDrafts, line: CountLine): boolean => {
  if (isLineEdited(drafts, line)) return true;

  const entry = drafts[line.inventoryCountLineId];

  return entry !== undefined && parseCountedQty(entry.countedQty).kind === 'qty';
};

/** 고친 줄이 하나라도 있는가 — 다른 줄 · 실사 · 창고 · 탭 · 보기로 옮길 때 버리기 확인을 띄운다. */
export const hasEditedLine = (drafts: LineDrafts, lines: readonly CountLine[]): boolean =>
  lines.some((line) => isLineEdited(drafts, line));

/**
 * 장부와 실물이 같은가(블라인드 아님 · 장부를 알 때만). 그러면 차이 사유가 필요 없고 보내서도 안 된다 — 서버가
 * 「차이가 없으면 차이 사유를 보내지 않습니다」로 거절한다(omf-all-around#405). 블라인드는 장부를 몰라 가를 수 없다.
 */
export const isZeroVariance = ({
  isBlind,
  systemQty,
  qty,
}: {
  isBlind: boolean;
  systemQty: number | null;
  qty: QtyParse;
}): boolean => !isBlind && systemQty !== null && qty.kind === 'qty' && qty.value === systemQty;

/**
 * 입력한 실물 수량 − 장부 수량(사용자 지시 · omf-all-around#405) — 저장 전에도 바로 보인다. 장부를 모르거나(블라인드)
 * 수량이 비었거나 잘못이면 `null`. 소수 빼기의 끝자리 찌꺼기(0.3 − 0.1)는 서버 자릿수(소수 6자리)로 반올림한다.
 * 사유 필요 여부(`isReasonRequired`) · 「수량 차이가 없습니다」(`isZeroVariance`)와 같은 두 값으로 계산한다.
 */
export const liveVarianceOf = ({
  isBlind,
  systemQty,
  qty,
}: {
  isBlind: boolean;
  systemQty: number | null;
  qty: QtyParse;
}): number | null => {
  if (isBlind || systemQty === null || qty.kind !== 'qty') return null;

  return Math.round((qty.value - systemQty) * 1e6) / 1e6;
};

/** ③ 실사 입력 표의 한 줄 — 표가 그리는 값과 보낼 값이 같은 재료에서 나온다. */
export interface CountInputRow {
  line: CountLine;
  qtyText: string;
  qty: QtyParse;
  reasonCode: string;
  reason: ReasonParse;
  isReasonRequired: boolean;
  /** 차이가 없어 사유를 받지 않는다 — 사유 칸을 잠그고 「수량 차이가 없습니다」로 보인다. */
  isReasonNotNeeded: boolean;
  isVarianceStale: boolean;
  /** 입력한 수량으로 계산한 차이 — 표의 「차이」 칸이 이것을 보인다(`liveVarianceOf`). */
  liveVariance: number | null;
  /**
   * 차이 · 사유를 가른 장부 — 고친 줄은 서버가 다시 읽을 지금 재고(`judgedBookOf` · 모르면 `null`), 아니면 저장된 장부.
   */
  book: number | null;
  isEdited: boolean;
  /**
   * 미실사 줄에 장부 수량을 처음 값으로 채워 둔 줄(블라인드 아님 · 사용자가 아직 손대지 않음 · omf-all-around#405).
   * 저장하면 보낸다(장부대로 센 것으로 남는다) — 버리기 확인은 띄우지 않는다(초안이 없다).
   */
  isPrefilled: boolean;
  /** 결재 중 · 승인된(반영 전) 차이 조정이 걸려 있어 고칠 수 없다(명세 10-2 · omf-all-around#451). */
  isLocked: boolean;
  /** 줄 단위 코드(장부 · 차이 · 실물 수량 옆에 붙인다 · omf-all-around#405). 아직 모르면 `null`. */
  uomCode: string | null;
}

/**
 * 실사 줄의 지금 재고(실사 줄 번호 → 수량). 서버는 고쳐 보낸 줄(잠긴 줄 제외)의 장부를 지금 재고로 다시 읽고 그 장부로
 * 차이 · 사유를 가른다(#411 · `keepsBook`) — 화면도 같은 장부로 가른다(omf-all-around#451). 없는 줄은 아직 모른다
 * (읽는 중 · 상한에 걸림). 넘기지 않으면 저장된 장부로 가른다(블라인드 · 시험).
 */
export type CurrentBooks = ReadonlyMap<number, number>;

/** 지금 재고를 셀 잔액 행 — 재고 목록 행(`BalanceView`)의 그 칸들. */
export interface BookBalances {
  items: readonly {
    locationId: number | null;
    itemId: number;
    lotId: number | null;
    uomId: number;
    onHandQty: number;
  }[];
  /** 상한에 걸려 다 받지 못했다 — 없는 자리를 0 으로 읽지 않는다. */
  truncated: boolean;
}

/**
 * 줄마다 지금 재고 — 잔액을 (위치 · 품목 · LOT · 단위)로 더한다(서버 `snapshotOf` 와 같은 축). 다 받았는데 없으면 0 이다(서버도
 * 없으면 0 으로 읽는다). 상한에 걸려 다 받지 못했으면 없는 자리를 0 으로 보이지 않고 그 줄을 넣지 않는다(저장된 장부로 가른다).
 */
export const toCurrentBooks = (
  lines: readonly Pick<
    CountLine,
    'inventoryCountLineId' | 'locationId' | 'itemId' | 'lotId' | 'uomId'
  >[],
  balances: BookBalances,
): Map<number, number> => {
  const keyOf = (
    locationId: number | null,
    itemId: number,
    lotId: number | null,
    uomId: number,
  ): string => `${String(locationId)}:${String(itemId)}:${String(lotId)}:${String(uomId)}`;
  const onHand = new Map<string, number>();

  for (const row of balances.items) {
    const key = keyOf(row.locationId, row.itemId, row.lotId, row.uomId);

    onHand.set(key, (onHand.get(key) ?? 0) + row.onHandQty);
  }

  const books = new Map<number, number>();

  for (const line of lines) {
    const qty = onHand.get(keyOf(line.locationId, line.itemId, line.lotId, line.uomId));

    if (qty === undefined && balances.truncated) continue;
    books.set(line.inventoryCountLineId, Math.round((qty ?? 0) * 1e6) / 1e6);
  }

  return books;
};

/**
 * 고쳐 보내는 줄을 서버가 견줄 장부. 지금 재고를 모르면 `null` — 사유를 필수로도 「차이 없음」으로도 세우지 않고 서버
 * 판정에 맡긴다(사유 칸은 열어 둔다). 어느 쪽으로 짐작해도 서버와 어긋나면 저장이 막힌 채 풀 수 없게 된다.
 */
export const judgedBookOf = (
  line: CountLine,
  currentBooks: CurrentBooks | undefined,
): number | null =>
  currentBooks === undefined
    ? line.systemQty
    : (currentBooks.get(line.inventoryCountLineId) ?? null);

export interface InputRowsInput {
  lines: readonly CountLine[];
  drafts: LineDrafts;
  isBlind: boolean;
  lockedLineIds: ReadonlySet<number>;
  /** 지금 재고 — 고친 줄의 차이 · 사유를 서버와 같은 장부로 가른다(`judgedBookOf`). */
  currentBooks?: CurrentBooks;
  /** 미실사 줄을 장부 수량으로 채워 보인다(블라인드는 장부를 몰라 채우지 않는다). */
  prefillBook?: boolean;
  /** 줄 단위의 코드 · 소수 자릿수 — 넘친 수량을 서버에 보내기 전에 칸 오류로 막는다(QA C4). */
  uomOf?: UomScaleOf;
}

/** 단위 하나의 코드 · 소수 자릿수(`decimalScale`). 아직 모르면 `undefined` — 서버 상한으로 본다. */
export type UomScaleOf = (uomId: number) => { code: string; scale: number } | undefined;

/** 서버가 받는 실물 수량의 상한(`numeric(20,6)` · 재고실사 저장 검사) — 소수 6자리, 정수 14자리. */
const QTY_MAX_SCALE = 6;
const QTY_INT_LIMIT = 1e14;

/**
 * 숫자로 읽힌 실물 수량이 단위 · 서버 자릿수 안인가(QA C4 · A2). 넘치면 칸 오류로 바꿔 저장을 막는다 —
 * 보내면 서버가 400 으로 거절할 뿐이라, 칸 옆에서 바로 알린다. 끝의 0은 자릿수로 세지 않는다(`1.50` 은 소수 1자리).
 */
export const limitCountedQty = (
  qty: QtyParse,
  text: string,
  uom: { code: string; scale: number } | undefined,
): QtyParse => {
  if (qty.kind !== 'qty') return qty;
  if (qty.value >= QTY_INT_LIMIT) return { kind: 'invalid', message: t.errors.qtyTooLarge };

  const decimals = (text.trim().split('.')[1] ?? '').replace(/0+$/, '').length;
  const scale = Math.min(uom?.scale ?? QTY_MAX_SCALE, QTY_MAX_SCALE);

  return decimals > scale
    ? { kind: 'invalid', message: t.errors.qtyTooManyDecimals(uom?.code ?? null, scale) }
    : qty;
};

const isPrefillLine = ({
  line,
  drafts,
  isBlind,
  lockedLineIds,
  prefillBook,
}: {
  line: CountLine;
  drafts: LineDrafts;
  isBlind: boolean;
  lockedLineIds: ReadonlySet<number>;
  prefillBook: boolean;
}): boolean =>
  prefillBook &&
  !isBlind &&
  !line.counted &&
  line.systemQty !== null &&
  drafts[line.inventoryCountLineId] === undefined &&
  !lockedLineIds.has(line.inventoryCountLineId);

/**
 * 저장할 때 장부로 채워 둔 줄을 초안 · 시작 값으로 올린다 — 사용자가 친 줄과 같은 길(`planLocationSave` · 남의 변경 확인)로
 * 보내지게(omf-all-around#405). 화면의 입력 상태(버리기 확인)에는 넣지 않는다.
 */
export const withPrefillDrafts = (
  rows: readonly CountInputRow[],
  drafts: LineDrafts,
  starts: LineStarts,
): { drafts: LineDrafts; starts: LineStarts } => {
  const prefilled = rows.filter((row) => row.isPrefilled);

  if (prefilled.length === 0) return { drafts, starts };

  const nextDrafts: Record<number, LineDraftEntry> = { ...drafts };
  const nextStarts: Record<number, LineStart> = { ...starts };

  for (const { line, qtyText } of prefilled) {
    nextDrafts[line.inventoryCountLineId] = { countedQty: qtyText, varianceReason: '' };
    nextStarts[line.inventoryCountLineId] ??= lineStartOf(line);
  }

  return { drafts: nextDrafts, starts: nextStarts };
};

export const toInputRows = ({
  lines,
  drafts,
  isBlind,
  lockedLineIds,
  uomOf,
  prefillBook = false,
  currentBooks,
}: InputRowsInput): CountInputRow[] =>
  lines.map((line) => {
    const isPrefilled = isPrefillLine({ line, drafts, isBlind, lockedLineIds, prefillBook });
    /* 장부로 채울 때도 서버가 견줄 지금 재고로 채운다 — 모르면 저장된 장부. */
    const qtyText = isPrefilled
      ? String(currentBooks?.get(line.inventoryCountLineId) ?? line.systemQty)
      : qtyTextOf(drafts, line);
    const reasonCode = reasonCodeOf(drafts, line);
    const uom = uomOf?.(line.uomId);
    const qty = limitCountedQty(parseCountedQty(qtyText), qtyText, uom);
    const isEdited = isPrefilled || isLineToSave(drafts, line);
    const book = isEdited ? judgedBookOf(line, currentBooks) : line.systemQty;

    const isReasonNotNeeded = isZeroVariance({ isBlind, systemQty: book, qty });

    return {
      line,
      qtyText,
      qty,
      reasonCode: isReasonNotNeeded ? '' : reasonCode,
      reason: parseVarianceReason(isReasonNotNeeded ? '' : reasonCode),
      isReasonNotNeeded,
      isReasonRequired: isReasonRequired({ isBlind, systemQty: book, qty }),
      isVarianceStale: isVarianceStale({ savedQty: line.countedQty, counted: line.counted, qty }),
      liveVariance: liveVarianceOf({ isBlind, systemQty: book, qty }),
      book,
      isEdited,
      isPrefilled,
      isLocked: lockedLineIds.has(line.inventoryCountLineId),
      uomCode: uom?.code ?? null,
    };
  });

/**
 * 보이는 입력 줄을 저장할 수 없는 이유. 저장할 수 있으면 `null`.
 * **고친 줄만 본다** — 손대지 않은 미실사 줄은 미실사로 남는 것이 정상이다(명세 1-3).
 */
export const inputBlockReason = (
  rows: readonly CountInputRow[],
  isReasonListPending: boolean,
): string | null => {
  const edited = rows.filter((row) => row.isEdited);

  if (edited.length === 0) return t.actionReasons.saveNothingEdited;

  const invalidQty = edited.filter((row) => row.qty.kind === 'invalid').length;

  if (invalidQty > 0) return t.actionReasons.saveInvalidQty(invalidQty);

  const needsReason = edited.filter(
    (row) => row.isReasonRequired && row.reason.kind !== 'code',
  ).length;

  if (needsReason > 0) {
    return isReasonListPending
      ? t.actionReasons.saveReasonListPending
      : t.actionReasons.saveNeedsReason(needsReason);
  }

  if (edited.some((row) => row.reason.kind === 'invalid')) return t.actionReasons.saveInvalidReason;

  return null;
};

/** 고친 줄이 있는 위치들 — 품목별 · LOT별은 여러 위치에 걸칠 수 있다(위치마다 차례로 저장한다). */
export const editedLocationIds = (rows: readonly CountInputRow[]): number[] => [
  ...new Set(rows.filter((row) => row.isEdited).map((row) => row.line.locationId)),
];

export type LocationSavePlan =
  | { kind: 'ready'; body: InventoryCountLineReplace; savedLineIds: number[] }
  | { kind: 'blocked'; reason: string };

export interface LocationSaveInput {
  locationId: number;
  /** 그 위치의 실사 줄 **전부**(저장 직전에 다시 읽은 것). */
  set: CountLineSet;
  drafts: LineDrafts;
  isBlind: boolean;
  now: Date;
  /** 지금 재고 — 고친 줄의 사유를 서버와 같은 장부로 가른다(`judgedBookOf`). */
  currentBooks?: CurrentBooks;
}

/**
 * 위치 하나의 저장 본문. 서버는 위치 하나의 줄 전체를 바꾸고 보내지 않은 줄을 미실사로 되돌린다(명세 2장) —
 * 그래서 그 위치의 줄을 **전부 다시 읽은 위에** 화면에서 고친 줄만 덮는다.
 *
 * - 고친 줄: 실물 수량이 비면 보내지 않는다(미실사로 돌아간다). 숫자가 아니거나 사유가 빠지면 막는다.
 * - 고치지 않은 센 줄: 저장된 수량 · 사유 · 시각 그대로 다시 보낸다.
 * - 고치지 않은 미실사 줄: 보내지 않는다.
 * - 쪽을 끝까지 못 읽었으면 막는다 — 못 읽은 줄이 미실사로 되돌아간다.
 */
export const planLocationSave = ({
  locationId,
  set,
  drafts,
  isBlind,
  now,
  currentBooks,
}: LocationSaveInput): LocationSavePlan => {
  if (!set.isComplete) return { kind: 'blocked', reason: t.actionReasons.saveTruncated };

  const countedAt = toOccurredAt(now);
  const lines: InventoryCountLineUpsert[] = [];
  const savedLineIds: number[] = [];

  for (const line of set.items) {
    if (!isLineToSave(drafts, line)) {
      if (line.counted) {
        lines.push({
          inventoryCountLineId: line.inventoryCountLineId,
          locationId: line.locationId,
          itemId: line.itemId,
          lotId: line.lotId,
          countedQty: line.countedQty,
          uomId: line.uomId,
          countedAt: line.countedAt ?? countedAt,
          /*
           * 차이가 없는 줄에 사유가 남아 있으면(예전 저장분) 싣지 않는다 — 실으면 「차이가 없으면 차이 사유를 보내지 않습니다」로
           * 위치 전체가 막힌다(omf-all-around#405).
           */
          ...(line.varianceReasonCode === null ||
          isZeroVariance({
            isBlind,
            systemQty: line.systemQty,
            qty: { kind: 'qty', value: line.countedQty },
          })
            ? {}
            : { varianceReasonCode: line.varianceReasonCode }),
        });
      }

      continue;
    }

    savedLineIds.push(line.inventoryCountLineId);

    const qty = parseCountedQty(qtyTextOf(drafts, line));

    if (qty.kind === 'empty') continue;
    if (qty.kind === 'invalid') {
      return { kind: 'blocked', reason: t.actionReasons.saveInvalidQty(1) };
    }

    /*
     * 차이가 없으면 사유를 보내지 않는다 — 서버가 거절한다(「차이가 없으면 차이 사유를 보내지 않습니다」 · omf-all-around#405).
     * 고쳐 보내는 줄은 서버가 장부를 지금 재고로 다시 읽으므로 그 장부로 가른다(omf-all-around#451).
     */
    const book = judgedBookOf(line, currentBooks);
    const reason = isZeroVariance({ isBlind, systemQty: book, qty })
      ? parseVarianceReason('')
      : parseVarianceReason(reasonCodeOf(drafts, line));

    if (reason.kind === 'invalid')
      return { kind: 'blocked', reason: t.actionReasons.saveInvalidReason };
    if (isReasonRequired({ isBlind, systemQty: book, qty }) && reason.kind !== 'code') {
      return { kind: 'blocked', reason: t.actionReasons.saveNeedsReason(1) };
    }

    lines.push({
      inventoryCountLineId: line.inventoryCountLineId,
      locationId: line.locationId,
      itemId: line.itemId,
      lotId: line.lotId,
      countedQty: qty.value,
      uomId: line.uomId,
      countedAt,
      ...(reason.kind === 'code' ? { varianceReasonCode: reason.value } : {}),
    });
  }

  return {
    kind: 'ready',
    body: {
      locationId,
      businessDate: toBusinessDate(now),
      occurredAt: toOccurredAt(now),
      lines,
    },
    savedLineIds,
  };
};

/** 사용자가 그 줄을 처음 고칠 때 서버 값(셌는가 · 수량 · 사유) — 저장 직전에 남의 변경을 가르는 기준이다(PR #1881 리뷰). */
export interface LineStart {
  counted: boolean;
  countedQty: number;
  varianceReasonCode: string | null;
}

/** 실사 줄 번호마다의 시작 값. 초안과 같이 들고, 저장 · 버리기에 함께 거둔다. */
export type LineStarts = Readonly<Record<number, LineStart>>;

export const lineStartOf = (line: CountLine): LineStart => ({
  counted: line.counted,
  countedQty: line.countedQty,
  varianceReasonCode: line.varianceReasonCode,
});

/**
 * 고친 줄이 그 사이 다른 사람 손을 탔는가(QA B3 · PR #1881 리뷰). 저장 직전에 그 위치 줄을 다시 읽어, 내가 고친 줄의 서버 값
 * (셌는가 · 수량 · 사유)을 **내가 고치기 시작할 때의 값**과 견준다. 같으면 남의 저장은 다른 줄이었다 — 보내도 된다.
 * 하나라도 다르거나 줄이 사라졌거나 시작 값을 모르면 남의 변경이다 — 덮어쓰지 않는다.
 */
export const hasForeignChange = (
  starts: LineStarts,
  fresh: readonly CountLine[],
  editedLineIds: readonly number[],
): boolean =>
  editedLineIds.some((id) => {
    const before = starts[id];
    const after = fresh.find((line) => line.inventoryCountLineId === id);

    return (
      before === undefined ||
      after === undefined ||
      before.counted !== after.counted ||
      before.countedQty !== after.countedQty ||
      before.varianceReasonCode !== after.varianceReasonCode
    );
  });

/** 왼쪽 목록 「실사」 칸의 값(명세 1-1). */
export type CountCellStatus =
  | { kind: 'none' }
  | { kind: 'editing' }
  | { kind: 'done' }
  | { kind: 'uncounted' }
  | { kind: 'partial'; counted: number; total: number };

/**
 * 행에 걸린 실사 줄로 「실사」 칸을 정한다. 줄이 없으면 개시 뒤 들어온 재고다(부록 B — 「—」).
 * 고친 줄이 있으면 「입력 중」, 줄이 여럿이면 저장된 줄 수(「3/22」), 아니면 미실사 · 완료.
 */
export const countCellStatus = (
  lines: readonly CountLine[],
  drafts: LineDrafts,
): CountCellStatus => {
  if (lines.length === 0) return { kind: 'none' };
  if (hasEditedLine(drafts, lines)) return { kind: 'editing' };

  const counted = lines.filter((line) => line.counted).length;

  if (counted === lines.length) return { kind: 'done' };
  if (counted === 0) return { kind: 'uncounted' };

  return { kind: 'partial', counted, total: lines.length };
};

/** 실사 입력 표에서 한 번에 더 그리는 「이 실사의 다른 줄」 수(성능 점검 상-1). */
export const OTHER_LINES_PAGE = 100;

/**
 * 「이 실사의 다른 줄」 가운데 지금 그릴 줄(성능 점검 상-1). 창고 실사는 수천 줄이라 모두 그리면 글자 하나 칠 때마다 표 전체를
 * 다시 그리고, 품목 이름 · LOT 번호를 줄마다 부른다. 묶음(품목 또는 위치)이 잘려 합계가 어긋나지 않게 묶음째 넣는다 — 고른 줄과
 * 같은 묶음은 늘 넣고, 나머지는 앞에서부터 `budget` 줄이 찰 때까지 묶음을 더한다. 저장할 줄은 이와 상관없이 실사 전체다.
 */
export const visibleOtherLines = (
  targetLines: readonly CountLine[],
  otherLines: readonly CountLine[],
  groupKeyOf: (line: CountLine) => string,
  budget: number,
): CountLine[] => {
  const keys = new Set(targetLines.map(groupKeyOf));
  const sizes = new Map<string, number>();

  for (const line of otherLines) {
    const key = groupKeyOf(line);
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }

  let used = 0;

  for (const line of otherLines) {
    const key = groupKeyOf(line);

    if (keys.has(key)) continue;
    if (used >= budget) break;
    keys.add(key);
    used += sizes.get(key) ?? 0;
  }

  return otherLines.filter((line) => keys.has(groupKeyOf(line)));
};
