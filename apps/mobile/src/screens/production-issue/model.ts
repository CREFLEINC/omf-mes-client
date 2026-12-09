import type { ApiError, components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { ApiRequestError } from '../../patterns/request';

/**
 * M-01-16 생산창고 출고의 값 — 서버 응답을 화면이 그릴 모양으로 읽는다(피처 021 · contracts/whole-lot-api.md).
 *
 * 판정(집을 양 · 다 집음 · 출고 예정 · 초과)은 서버가 내린다. 화면은 다시 계산하지 않고 고르고 묶기만 한다.
 */
export type PickingOrder = components['schemas']['PickingOrder'];
export type PickingLine = components['schemas']['PickingLine'];
export type OrderDetail = components['schemas']['PickingOrderDetailResponse'];
export type PickLotResponse = components['schemas']['PickingLotPickResponse'];
export type WholeLotItem = components['schemas']['PickingItem'];
export type Completion = components['schemas']['PickingCompletionRecord'];
export type Preview = components['schemas']['PickingCompletionPreview'];
export type PreviewLot = components['schemas']['PickingCompletionLot'];
export type Blocker = components['schemas']['PickingCompletionBlocker'];
export type CompletionResult = components['schemas']['PickingCompletionResult'];

const t = messages.productionIssue;

/** 상태 — 아직 출고할 수 있는 지시서만 목록에 세운다(M-01-08 과 같다). */
export const OPEN_ORDER_STATUS = 'REGISTERED';
/** 자재 출고 요청에서 나온 지시만 — 출하 피킹은 같은 표를 쓴다(M-01-08 과 같다). */
export const MATERIAL_ISSUE_REQUEST = 'MATERIAL_ISSUE_REQUEST';
/** 창고 유형 — 생산 창고(`WAREHOUSE_TYPE`). */
export const PRODUCTION_WAREHOUSE = 'PRODUCTION';

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

/** 「1,000 EA」 — 단위가 없으면 수만. */
export const qtyText = (qty: number, uomCode?: string): string =>
  uomCode === undefined || uomCode === ''
    ? numberFormat.format(qty)
    : `${numberFormat.format(qty)} ${uomCode}`;

/* ── 자재 요약 ─────────────────────────────────────────────── */

export interface ItemRow {
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  requested: number;
  picked: number;
  /** 집을 양 — 0 아래는 0 으로 보인다(초과는 따로 보인다). */
  remaining: number;
  planned: number;
  excess: number;
  fullyPicked: boolean;
  /** 집을 LOT 없음 — 덜 집었는데 더 집을 LOT 이 없다(서버 판정 · omf-all-around#469). 「다 집음」 대신 보인다. */
  noLotLeft: boolean;
}

export const itemRowsOf = (items: readonly WholeLotItem[]): ItemRow[] =>
  items.map((each) => ({
    itemId: each.itemId,
    itemCode: each.itemCode,
    itemName: each.itemName,
    uomCode: each.uomCode,
    requested: each.requestedQty,
    picked: each.pickedQty,
    remaining: Math.max(0, each.remainingQty),
    planned: each.plannedIssueQty,
    excess: each.excessQty,
    fullyPicked: each.fullyPicked,
    noLotLeft: each.noLotLeft,
  }));

/* ── 집은 LOT · 추천 LOT ───────────────────────────────────── */

export interface LotRow {
  lotId: number;
  lotNo: string;
  itemId: number;
  /** 같은 LOT 이 여러 위치에 있으면 위치마다 줄이 있다 — 한 덩이로 보이고 위치를 잇는다. */
  locations: string;
  qty: number;
  /** 추천 LOT 이 아닌데 집은 것(「추천 LOT 외」). */
  outside: boolean;
  /** 추천 순위(추천 LOT 만). */
  rank: number | null;
}

const joinByLot = (
  lines: readonly PickingLine[],
  qtyOf: (line: PickingLine) => number,
): LotRow[] => {
  const rows = new Map<number, LotRow>();

  for (const each of lines) {
    const found = rows.get(each.lotId);
    const location = each.locationCode ?? String(each.locationId);

    if (found === undefined) {
      rows.set(each.lotId, {
        lotId: each.lotId,
        lotNo: each.lotNo ?? String(each.lotId),
        itemId: each.itemId,
        locations: location,
        qty: qtyOf(each),
        outside: each.recommended === false,
        rank: each.recommended === false ? null : (each.pickSequenceRank ?? null),
      });
      continue;
    }

    found.qty += qtyOf(each);
    if (!found.locations.split(' · ').includes(location)) {
      found.locations = `${found.locations} · ${location}`;
    }
  }

  return [...rows.values()];
};

/** 이 지시서가 집은 LOT(추천 외 포함) — 집은 순서(줄 번호)대로. */
export const pickedLotsOf = (lines: readonly PickingLine[]): LotRow[] =>
  joinByLot(
    [...lines].filter((each) => each.pickedQty > 0).sort((a, b) => a.lineNo - b.lineNo),
    (each) => each.pickedQty,
  );

/**
 * 아직 집지 않은 추천 LOT — 품목 순(요약 표 순서), 그 안에서 추천 순위 순. 다 집은 자재의 추천 LOT 은 숨긴다(나가지
 * 않는다 · 화면 설계 M-01-16 표시 항목). 지금 집을 수 없는 LOT(`pickable` 거짓 — 다른 W/O 로 나감 등)도 숨긴다(#469).
 */
export const recommendedLotsOf = (
  lines: readonly PickingLine[],
  items: readonly WholeLotItem[],
): LotRow[] => {
  const order = new Map(items.map((each, index) => [each.itemId, index]));
  const done = new Set(items.filter((each) => each.fullyPicked).map((each) => each.itemId));
  const pickedLots = new Set(lines.filter((each) => each.pickedQty > 0).map((each) => each.lotId));
  const rankOf = (each: PickingLine) => each.pickSequenceRank ?? Number.MAX_SAFE_INTEGER;

  return joinByLot(
    lines
      .filter(
        (each) =>
          each.recommended !== false &&
          each.pickable !== false &&
          each.pickedQty === 0 &&
          !pickedLots.has(each.lotId) &&
          !done.has(each.itemId),
      )
      .sort(
        (a, b) =>
          (order.get(a.itemId) ?? Number.MAX_SAFE_INTEGER) -
            (order.get(b.itemId) ?? Number.MAX_SAFE_INTEGER) ||
          rankOf(a) - rankOf(b) ||
          a.lineNo - b.lineNo,
      ),
    (each) => each.plannedQty,
  );
};

/**
 * 작업 카드 「n/N 완료」의 n — 다 피킹한 자재 수. 집을 LOT 이 없는 자재(`noLotLeft`)는 서버가 `fullyPicked` 도 참으로 주지만
 * 피킹한 것이 아니라 막힌 것이라 세지 않는다(계약: 참이면 화면은 「다 집음」 대신 「집을 LOT 없음」).
 */
export const pickedItemCountOf = (items: readonly WholeLotItem[]): number =>
  items.filter((each) => each.fullyPicked && !each.noLotLeft).length;

/* ── 출고 완료 단추 ────────────────────────────────────────── */

/**
 * 단추는 늘 누를 수 있다(시안 확정 2026-12-01) — 상태는 누른 뒤 무엇이 뜰지(알림 · 일반 확인 · 막힘)를 미리 말할 뿐이다.
 * 판정은 미리보기를 받아 서버가 한다.
 */
export type CompleteState = 'unpicked' | 'allPicked' | 'partial';

export const completeStateOf = (
  lines: readonly PickingLine[],
  items: readonly WholeLotItem[],
): CompleteState => {
  if (!lines.some((each) => each.pickedQty > 0)) return 'unpicked';
  return items.every((each) => each.fullyPicked) ? 'allPicked' : 'partial';
};

/* ── 선출 순서 경고(FR-010) ─────────────────────────────────── */

/**
 * 방금 집은 LOT 이 추천 LOT 이고, 같은 자재에 순위가 앞선 집지 않은 추천 LOT 이 남아 있으면 그 LOT 번호. 막지 않는다.
 * 추천 외 LOT 은 「추천 LOT 외」 칩으로 알린다 — 순서 경고는 추천 LOT 사이에서만 낸다.
 */
export const fifoWarningOf = (lines: readonly PickingLine[], lotNo: string): string | null => {
  const picked = lines.filter((each) => each.lotNo === lotNo && each.pickedQty > 0);
  const mine = picked.find(
    (each) => each.recommended !== false && typeof each.pickSequenceRank === 'number',
  );

  if (mine === undefined || typeof mine.pickSequenceRank !== 'number') return null;
  const rank = mine.pickSequenceRank;
  const pickedLots = new Set(lines.filter((each) => each.pickedQty > 0).map((each) => each.lotId));
  const ahead = lines
    .filter(
      (each) =>
        each.itemId === mine.itemId &&
        each.recommended !== false &&
        each.pickedQty === 0 &&
        !pickedLots.has(each.lotId) &&
        typeof each.pickSequenceRank === 'number' &&
        each.pickSequenceRank < rank,
    )
    .sort((a, b) => (a.pickSequenceRank ?? 0) - (b.pickSequenceRank ?? 0));

  return ahead[0]?.lotNo ?? null;
};

/* ── 거절 본문 읽기 ───────────────────────────────────────── */

/**
 * 통째 지시서 쓰기의 거절은 코드 · 막힘 · 새 미리보기를 본문에 싣는다. 공용 정규화(`normalizeApiError`)는 그 칸을
 * 버리므로 본문을 함께 든 오류로 던진다(queries.ts). 화면은 이 오류만 읽는다.
 */
export class WholeLotRequestError extends ApiRequestError {
  readonly status: number;
  readonly body: unknown;

  constructor(apiError: ApiError, status: number, body: unknown) {
    super(apiError);
    this.name = 'WholeLotRequestError';
    this.status = status;
    this.body = body;
  }
}

export interface WholeLotMeta {
  pickingOrderNo?: string;
  reasonCode?: string;
  completedAt?: string;
  completedByName?: string;
}

export type WholeLotFailure =
  | { kind: 'network' }
  | {
      kind: 'rejected';
      status: number;
      code?: string;
      message?: string;
      blockers: Blocker[];
      preview?: Preview;
      meta: WholeLotMeta;
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const stringOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

const isPreview = (value: unknown): value is Preview =>
  isRecord(value) &&
  (value.mode === 'UNPICKED' || value.mode === 'PICKED') &&
  Array.isArray(value.lots) &&
  Array.isArray(value.items) &&
  typeof value.token === 'string';

const isBlocker = (value: unknown): value is Blocker =>
  isRecord(value) && (value.code === 'PICKING_INCOMPLETE' || value.code === 'LOT_HELD');

const metaOf = (value: unknown): WholeLotMeta => {
  if (!isRecord(value)) return {};
  const meta: WholeLotMeta = {};
  const orderNo = stringOf(value.pickingOrderNo);
  const reasonCode = stringOf(value.reasonCode);
  const completedAt = stringOf(value.completedAt);
  const completedByName = stringOf(value.completedByName);
  if (orderNo !== undefined) meta.pickingOrderNo = orderNo;
  if (reasonCode !== undefined) meta.reasonCode = reasonCode;
  if (completedAt !== undefined) meta.completedAt = completedAt;
  if (completedByName !== undefined) meta.completedByName = completedByName;
  return meta;
};

export const wholeLotFailureOf = (error: unknown): WholeLotFailure => {
  if (error instanceof ApiRequestError && error.apiError.kind === 'network')
    return { kind: 'network' };
  if (!(error instanceof WholeLotRequestError)) {
    const status =
      error instanceof ApiRequestError && error.apiError.kind !== 'network'
        ? (error.apiError.status ?? 0)
        : 0;
    return { kind: 'rejected', status, blockers: [], meta: {} };
  }

  const body = isRecord(error.body) ? error.body : {};
  const first = Array.isArray(body.errors) && isRecord(body.errors[0]) ? body.errors[0] : {};
  const code = stringOf(body.code) ?? stringOf(first.code);
  const message = stringOf(body.message) ?? stringOf(first.message);
  const blockers = Array.isArray(body.blockers) ? body.blockers.filter(isBlocker) : [];

  return {
    kind: 'rejected',
    status: error.status,
    ...(code === undefined ? {} : { code }),
    ...(message === undefined ? {} : { message }),
    blockers,
    ...(isPreview(body.preview) ? { preview: body.preview } : {}),
    meta: { ...metaOf(first.meta), ...metaOf(body.meta) },
  };
};

/** 피킹할 수 없는 사유 이름 — 모르는 코드는 코드 그대로. */
export const notPickableReasonOf = (code: string): string =>
  (t.notPickableReasons as Record<string, string>)[code] ?? code;

/** 스캔 거절 문구(계약 §1). 코드를 모르면 보낸 문구, 그것도 없으면 공통 문구. */
export const pickRejectionText = (failure: WholeLotFailure): string => {
  if (failure.kind === 'network') return t.order.offlineTitle;

  switch (failure.code) {
    case 'ITEM_NOT_REQUIRED':
      return t.reject.itemNotRequired;
    case 'NO_REMAINING_NEED':
      return t.reject.noRemainingNeed;
    case 'NOT_IN_WAREHOUSE':
      return t.reject.notInWarehouse;
    case 'LOT_NOT_PICKABLE':
      return failure.meta.reasonCode === undefined
        ? t.reject.lotNotPickable
        : t.reject.lotNotPickableWhy(notPickableReasonOf(failure.meta.reasonCode));
    case 'LOT_PICKED_ELSEWHERE':
      return failure.meta.pickingOrderNo === undefined
        ? t.reject.lotPickedElsewhere
        : t.reject.lotPickedElsewhereAt(failure.meta.pickingOrderNo);
    case 'STATE_LOCKED':
      return t.reject.stateLocked;
    default:
      if (failure.status === 400 || failure.status === 404) {
        return failure.message ?? t.reject.lotNotFound;
      }
      return failure.message ?? t.reject.failed;
  }
};

/* ── 출고 완료 실패 ───────────────────────────────────────── */

export type CompletionFailure =
  | { kind: 'offline' }
  | { kind: 'changed'; preview: Preview }
  | { kind: 'incomplete'; blockers: Blocker[] }
  | { kind: 'held'; blockers: Blocker[] }
  | { kind: 'already'; completedByName?: string; completedAt?: string }
  | { kind: 'confirmRequired' }
  | { kind: 'locked'; message?: string }
  | { kind: 'other'; message?: string };

export const completionFailureOf = (failure: WholeLotFailure): CompletionFailure => {
  if (failure.kind === 'network') return { kind: 'offline' };

  switch (failure.code) {
    case 'COMPLETION_CHANGED':
      return failure.preview === undefined
        ? { kind: 'other' }
        : { kind: 'changed', preview: failure.preview };
    case 'PICKING_INCOMPLETE':
      return { kind: 'incomplete', blockers: failure.blockers };
    case 'LOT_HELD':
      return { kind: 'held', blockers: failure.blockers };
    case 'ALREADY_COMPLETED':
      return {
        kind: 'already',
        ...(failure.meta.completedByName === undefined
          ? {}
          : { completedByName: failure.meta.completedByName }),
        ...(failure.meta.completedAt === undefined
          ? {}
          : { completedAt: failure.meta.completedAt }),
      };
    case 'UNPICKED_CONFIRM_REQUIRED':
      return { kind: 'confirmRequired' };
    /* 닫힌 지시서, 또는 피킹 0건인데 나갈 LOT 이 없음(「출고할 LOT 이 없습니다」) — 보낸 문구를 그대로 보인다. */
    case 'STATE_LOCKED':
      return failure.message === undefined
        ? { kind: 'locked' }
        : { kind: 'locked', message: failure.message };
    default:
      return failure.message === undefined
        ? { kind: 'other' }
        : { kind: 'other', message: failure.message };
  }
};

/* ── 미리보기 ─────────────────────────────────────────────── */

export interface PreviewGroup {
  itemId: number;
  itemCode: string;
  itemName: string;
  uomCode: string;
  lots: PreviewLot[];
  requested: number;
  issued: number;
  excess: number;
  shortage: number;
}

/**
 * 나갈 LOT 을 자재마다 묶는다(처음 나온 순서) — 피킹 0건 알림의 펼침 목록. 나갈 LOT 이 없는 자재(집을 LOT 없음 · #469)는
 * 미리보기에 이름이 없어 지시서 자재 요약(`items`)에서 코드 · 이름 · 단위를 잇는다.
 */
export const previewGroupsOf = (
  preview: Preview,
  items: readonly WholeLotItem[] = [],
): PreviewGroup[] => {
  const groups = new Map<number, PreviewGroup>();
  const totals = new Map(preview.items.map((each) => [each.itemId, each]));
  const summaryOf = new Map(items.map((each) => [each.itemId, each]));
  const groupOf = (itemId: number, seed?: PreviewLot): PreviewGroup => {
    const found = groups.get(itemId);
    if (found !== undefined) return found;
    const total = totals.get(itemId);
    const summary = summaryOf.get(itemId);
    const made: PreviewGroup = {
      itemId,
      itemCode: seed?.itemCode ?? summary?.itemCode ?? String(itemId),
      itemName: seed?.itemName ?? summary?.itemName ?? '',
      uomCode: seed?.uomCode ?? summary?.uomCode ?? '',
      lots: [],
      requested: total?.requestedQty ?? 0,
      issued: total?.issueQty ?? 0,
      excess: total?.excessQty ?? 0,
      shortage: total?.shortageQty ?? 0,
    };
    groups.set(itemId, made);
    return made;
  };

  for (const lot of preview.lots) groupOf(lot.itemId, lot).lots.push(lot);
  /* 채울 LOT 이 하나도 없는 자재도 부족으로 보인다. */
  for (const each of preview.items) groupOf(each.itemId);

  return [...groups.values()];
};

/** 다시 받은 목록에서 빠진 LOT — 「목록 바뀜」 시트의 한 줄. */
export const droppedLotsOf = (before: Preview, after: Preview): string[] => {
  const now = new Set(after.lots.map((each) => each.lotNo));
  return [...new Set(before.lots.map((each) => each.lotNo))].filter((lotNo) => !now.has(lotNo));
};

/* ── 목록 범위(FR-020a) ───────────────────────────────────── */

export interface DeviceWarehouse {
  warehouseId: number;
  warehouseName: string;
}

export interface WarehouseFacts {
  name: string;
  typeCode: string;
}

export type ListScope =
  | { kind: 'loading' }
  | { kind: 'all' }
  | { kind: 'device'; warehouseId: number; warehouseName: string }
  | { kind: 'notProduction'; warehouseName: string };

/**
 * 기기 창고 연결을 따른다 — 생산 창고면 그 창고만, 연결이 없으면 공장 전체(창고별 묶음), 생산 창고가 아니면(자재 ·
 * 완제품 · 일반 창고) 안내만. 안내는 어느 창고가 지정되어 있는지 말한다 — 전에는 모두 「자재창고에 연결」이라고 했다.
 * 창고 유형을 못 읽으면 기기 창고로 좁혀 보인다(막지 않는다 — 판정은 서버 목록이다).
 */
export const listScopeOf = (
  device: DeviceWarehouse | null | undefined,
  factsOf: (warehouseId: number) => WarehouseFacts | undefined,
): ListScope => {
  if (device === undefined) return { kind: 'loading' };
  if (device === null) return { kind: 'all' };
  const facts = factsOf(device.warehouseId);
  if (facts !== undefined && facts.typeCode !== PRODUCTION_WAREHOUSE)
    return { kind: 'notProduction', warehouseName: device.warehouseName };
  return { kind: 'device', warehouseId: device.warehouseId, warehouseName: device.warehouseName };
};

export interface WarehouseGroup {
  warehouseId: number;
  warehouseName: string;
  orders: PickingOrder[];
}

export const groupOrdersByWarehouse = (
  orders: readonly PickingOrder[],
  nameOf: (warehouseId: number) => string | undefined,
): WarehouseGroup[] => {
  const groups = new Map<number, WarehouseGroup>();
  for (const each of orders) {
    const found = groups.get(each.warehouseId);
    if (found === undefined) {
      groups.set(each.warehouseId, {
        warehouseId: each.warehouseId,
        warehouseName: nameOf(each.warehouseId) ?? String(each.warehouseId),
        orders: [each],
      });
    } else {
      found.orders.push(each);
    }
  }
  return [...groups.values()];
};

/* ── 오프라인(FR-018) ─────────────────────────────────────── */

/** 연결이 없거나 방금 보낸 것이 닿지 않았으면 스캔 · 완료를 막는다 — 대기열에 넣지 않는다. */
export const isBlockedOffline = (online: boolean, lastSendLost: boolean): boolean =>
  !online || lastSendLost;
