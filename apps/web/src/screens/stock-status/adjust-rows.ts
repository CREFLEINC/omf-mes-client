import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

const t = messages.stockStatus.adjust;

type InventoryBalance = components['schemas']['InventoryBalance'];
type InventoryAdjustmentCreate = components['schemas']['InventoryAdjustmentCreate'];

/**
 * 재고조정 창의 한 줄 — **위치 · 품목 · LOT 하나**(omf-all-around#394 · 명세 3장).
 *
 * 서버가 조정 줄을 (위치 · 품목 · LOT)으로 잔액에 잇는다. 같은 자리에 잔액이 둘 이상이면(품질 상태 ·
 * 소유가 갈림) 서버가 「재고 차원이 둘 이상」으로 거절하므로, 그 줄은 입력을 잠근다(`isAmbiguous`).
 */
export interface AdjustRow {
  key: string;
  warehouseId: number | null;
  warehouseName: string | null;
  locationId: number;
  locationLabel: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  lotId: number | null;
  lotNo: string | null;
  uomId: number;
  /** 잔액을 모를 때(실사 줄인데 잔액 응답에 없음) `null` — 그때는 화면이 미리 검사하지 않는다. */
  onHand: number | null;
  reserved: number;
  picked: number;
  blocked: number;
  isAmbiguous: boolean;
  /** 실사 차이 줄이면 그 실사 라인 — 수량이 실사 차이로 정해져 고칠 수 없다. */
  countLineId: number | null;
}

export const adjustRowKey = (locationId: number, itemId: number, lotId: number | null): string =>
  `${String(locationId)}:${String(itemId)}:${lotId === null ? '-' : String(lotId)}`;

/**
 * 위치별(`groupBy=LOCATION`) 잔액 줄을 조정 줄로 접는다.
 *
 * 위치별 묶음의 키는 (품목 · 소유 · LOT · 창고 · 위치)라 소유가 다르면 같은 자리가 두 줄로 온다.
 * 한 줄 안에 상태가 여럿이면 잔액 번호가 비어 온다(`count(*) = 1` 일 때만 싣는다). 둘 다 서버가
 * 거절하는 자리라 잠근다.
 */
export const toAdjustRows = (balances: readonly InventoryBalance[]): AdjustRow[] => {
  const rows = new Map<string, AdjustRow>();

  for (const balance of balances) {
    if (balance.locationId === null || balance.locationId === undefined) continue;

    const lotId = balance.lotId ?? null;
    const key = adjustRowKey(balance.locationId, balance.itemId, lotId);
    const seen = rows.get(key);

    if (seen !== undefined) {
      rows.set(key, {
        ...seen,
        onHand: (seen.onHand ?? 0) + balance.onHandQty,
        reserved: seen.reserved + balance.reservedQty,
        picked: seen.picked + balance.pickedQty,
        blocked: seen.blocked + balance.blockedQty,
        isAmbiguous: true,
      });
      continue;
    }

    rows.set(key, {
      key,
      warehouseId: balance.warehouseId ?? null,
      warehouseName: balance.warehouseName ?? null,
      locationId: balance.locationId,
      locationLabel: balance.locationCode ?? balance.locationName ?? String(balance.locationId),
      itemId: balance.itemId,
      itemCode: balance.itemCode ?? '',
      itemName: balance.itemName ?? '',
      lotId,
      lotNo: balance.lotNo ?? null,
      uomId: balance.uomId,
      onHand: balance.onHandQty,
      reserved: balance.reservedQty,
      picked: balance.pickedQty,
      blocked: balance.blockedQty,
      isAmbiguous: balance.inventoryBalanceId === null || balance.inventoryBalanceId === undefined,
      countLineId: null,
    });
  }

  return [...rows.values()];
};

/** 누른 줄을 맨 위로 — 나머지 차례는 그대로 둔다(명세 3-1 「누른 줄이 맨 위에 강조」). */
export const pinFirst = (rows: readonly AdjustRow[], isPinned: (row: AdjustRow) => boolean) => [
  ...rows.filter(isPinned),
  ...rows.filter((row) => !isPinned(row)),
];

export type QtyInput = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'qty'; value: number };

export const readAdjustQty = (raw: string): QtyInput => {
  const text = raw.trim();

  if (text === '') return { kind: 'empty' };

  const value = Number(text);

  return Number.isFinite(value) ? { kind: 'qty', value } : { kind: 'invalid' };
};

/**
 * [−] · [+] 단추 — 지금 값에서 1 을 빼거나 더한다(사용자 지시 2026-12-03). 빈칸 · 못 읽은 값은 0 에서 시작한다.
 * 늘어나는 값은 `+` 를 붙여 보이고, 0 이 되면 빈칸으로 돌린다(0 은 조정하지 않는 줄).
 */
export const stepAdjustQty = (raw: string, delta: 1 | -1): string => {
  const input = readAdjustQty(raw);
  const base = input.kind === 'qty' ? input.value : 0;
  const next = Math.round((base + delta) * 1e6) / 1e6;

  if (next === 0) return '';

  return next > 0 ? `+${String(next)}` : String(next);
};

/**
 * 예약 + 피킹 + 보류 — 다른 일에 잡혀 있어 조정으로 없앨 수 없는 수량(명세 3-3).
 *
 * 실사 차이 줄은 보류를 빼고 예약 + 피킹만 본다(사용자 결정 · omf-all-around#451) — 센 수량이 사실이라 보류(IQC 대기 등)된
 * LOT 도 줄인다. 화면의 「보류」는 LOT 보류 · 불량 상태에서 파생한 값이라 서버 전기 검사(잔액 행의 예약 · 피킹 · 묶음)가 막지
 * 않는다. 예약 · 피킹은 서버(DB 검사)도 막으므로 실사 줄도 그대로 막는다.
 */
export const protectedQtyOf = (row: AdjustRow): number =>
  row.reserved + row.picked + (row.countLineId === null ? row.blocked : 0);

export interface RowCheck {
  /** 전표에 넣을 수량. 빈칸 · 0 · 못 읽은 값이면 `null` */
  qty: number | null;
  /** 조정 후 — 잔액을 모르거나 넣은 값이 없으면 `null` */
  after: number | null;
  error: string | null;
}

/**
 * 한 줄 검사 — **서버 전기 검사와 같은 규칙**(명세 3-3).
 *
 * 조정 후 ≥ 0 이면 「조정 후 ≥ 보호 수량」, 조정 후 < 0 이면 「품목 음수 허용 + 보호 수량 0」.
 * 화면은 창을 연 시각의 수량으로 미리 보일 뿐이고, 최종 판단은 전기할 때 서버가 한다.
 *
 * @param negativeAllowed 품목 음수 허용 여부. 아직 모르면 `null` — 그때는 그 검사만 서버에 맡긴다.
 */
export const checkRow = (
  row: AdjustRow,
  raw: string,
  negativeAllowed: boolean | null,
): RowCheck => {
  const input = readAdjustQty(raw);

  if (input.kind === 'empty') return { qty: null, after: null, error: null };
  if (input.kind === 'invalid') return { qty: null, after: null, error: t.errors.notNumber };
  if (input.value === 0) return { qty: null, after: row.onHand, error: null };

  if (row.onHand === null) return { qty: input.value, after: null, error: null };

  const after = row.onHand + input.value;
  const protectedQty = protectedQtyOf(row);

  /* 부호와 관계없이 조정 후 수량으로 본다 — 서버 전기 검사(`negativeErrors`)와 같은 차례다. */
  if (after >= 0) {
    return {
      qty: input.value,
      after,
      error: after < protectedQty ? t.errors.belowProtected : null,
    };
  }

  if (negativeAllowed === false) {
    return { qty: input.value, after, error: t.errors.negativeNotAllowed };
  }
  if (protectedQty > 0) return { qty: input.value, after, error: t.errors.negativeWithProtected };

  return { qty: input.value, after, error: null };
};

export interface AdjustSummary {
  includedCount: number;
  minus: number;
  plus: number;
  errorCount: number;
}

export const summarize = (checks: readonly RowCheck[]): AdjustSummary =>
  checks.reduce<AdjustSummary>(
    (sum, check) => ({
      includedCount: sum.includedCount + (check.qty === null ? 0 : 1),
      minus: sum.minus + (check.qty !== null && check.qty < 0 ? -check.qty : 0),
      plus: sum.plus + (check.qty !== null && check.qty > 0 ? check.qty : 0),
      errorCount: sum.errorCount + (check.error === null ? 0 : 1),
    }),
    { includedCount: 0, minus: 0, plus: 0, errorCount: 0 },
  );

export interface AdjustBodyInput {
  reasonCode: string;
  sendToErp: boolean;
  inventoryCountId: number | null;
  rows: readonly AdjustRow[];
  checks: readonly RowCheck[];
}

/** 등록 본문. 빈칸 · 0 인 줄은 싣지 않는다(서버도 0 을 받지 않는다). 낼 것이 없으면 `null`. */
export const toAdjustBody = (input: AdjustBodyInput): InventoryAdjustmentCreate | null => {
  const reasonCode = input.reasonCode.trim();

  if (reasonCode === '') return null;

  const lines = input.rows.flatMap((row, index) => {
    const qty = input.checks[index]?.qty ?? null;

    if (qty === null) return [];

    return [
      {
        locationId: row.locationId,
        itemId: row.itemId,
        uomId: row.uomId,
        adjustmentQty: qty,
        ...(row.lotId === null ? {} : { lotId: row.lotId }),
        ...(row.countLineId === null ? {} : { inventoryCountLineId: row.countLineId }),
      },
    ];
  });

  if (lines.length === 0) return null;

  return {
    reasonCode,
    sendToErp: input.sendToErp,
    ...(input.inventoryCountId === null ? {} : { inventoryCountId: input.inventoryCountId }),
    lines,
  };
};
