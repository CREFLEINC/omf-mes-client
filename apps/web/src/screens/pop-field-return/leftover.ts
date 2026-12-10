import type { IssuedLotRowForward } from '@omf-mes/api-client';

import { canTransfer, defaultTransferQtyText, issuedLotsOf, parseReturnQty } from './lines';
import type { TransferTarget } from './lines';

/**
 * 작업지시 마감 뒤 「남은 자재」 단계의 순수 판정(사용자 결정 2026-12-10 · 서버 회신 msg_8e62904ef01a).
 *
 * - 줄 = 이 W/O 가 가진 자재 LOT 가운데 실적 기준 남는 양(`leftoverQty`)이 있는 것. 0 이면 다 쓴 LOT 이라 뺀다.
 *   앞서 다른 W/O 로 이관한 LOT 도 남는 양이 있으면 보인다 — 다시 이관할 수는 없어(LOT 하나에 이관 하나) 반납 줄이다.
 *   서버가 남는 양을 모르면(키 없음 · 환산 불가) 남은 양이 있고 이관하지 않은 LOT 만 보인다.
 * - 이관 받을 작업지시는 화면에 하나 — 이관 예정(`transferPlan`)이 있으면 그 W/O, 없으면 같은 라인에서 계획 시작이 이
 *   W/O 보다 늦은 것 가운데 가장 이른 W/O.
 * - 이관 수량의 처음 값 = 그 LOT 의 남는 양. 상한은 그 LOT 의 남은 양(`remainingQty`) — 막는 것은 서버다.
 * - 반납은 기록하지 않는다(창고가 반납 입고로 받는다).
 */

export type LeftoverLot = IssuedLotRowForward;
export type LeftoverChoice = 'transfer' | 'return';

/** 「남은 자재」 줄 — 나중에 나간(이관 받은) LOT 이 위(반납 처리 목록과 같은 순서). */
export const leftoverLotsOf = (rows: readonly LeftoverLot[]): LeftoverLot[] =>
  issuedLotsOf(rows).filter((row) =>
    row.leftoverQty === undefined ? canTransfer(row) : row.leftoverQty > 0 && row.remainingQty > 0,
  );

/** 이 줄을 이관할 수 있나 — 받을 W/O 가 이 LOT 을 받고, 이 LOT 을 아직 이관하지 않았다(서버 409 `ALREADY_TRANSFERRED`). */
export const transferableLot = (lot: LeftoverLot, targetAccepts: boolean): boolean =>
  targetAccepts && canTransfer(lot);

/**
 * 이관 수량 칸의 처음 값. 서버가 LOT 별 남는 양을 주면 그 값, 아니면(서버 #1367 전 서버 · 환산 불가) 품목의 남는 양
 * (`transfer-targets` 의 `surplusQty`)을 그 품목 LOT 이 하나뿐일 때만 쓴다 — 여럿이면 어느 LOT 몫인지 몰라 비운다.
 */
export const leftoverQtyTextOf = (
  lot: LeftoverLot,
  lots: readonly LeftoverLot[],
  itemSurplusQty: number | null | undefined,
): string => {
  if (lot.leftoverQty !== undefined)
    return defaultTransferQtyText(lot.leftoverQty, lot.remainingQty);
  const sameItem = lots.filter((row) => row.itemId === lot.itemId).length;
  return sameItem === 1 ? defaultTransferQtyText(itemSurplusQty ?? null, lot.remainingQty) : '';
};

/** LOT 별로 이관 받을 수 있는 W/O 를 합친 목록 — 같은 W/O 는 한 번, 계획 시작이 이른 순(없으면 뒤). */
export const targetsUnionOf = (lists: readonly (readonly TransferTarget[])[]): TransferTarget[] => {
  const seen = new Map<number, TransferTarget>();
  for (const list of lists) for (const target of list) seen.set(target.workOrderId, target);
  return [...seen.values()].sort((left, right) => startOf(left) - startOf(right));
};

const startOf = (target: { plannedStartAt?: string | null }): number => {
  const at = target.plannedStartAt;
  const ms = at === undefined || at === null ? Number.NaN : Date.parse(at);
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
};

/**
 * 이관 받을 작업지시의 처음 값 — 이관 예정이 있으면 그 W/O(서버가 출고 때 잡아 둔 다음 W/O), 없으면 이 W/O 보다 계획
 * 시작이 늦은 W/O 가운데 가장 이른 것. 이 W/O 의 계획 시작을 모르면 목록 맨 앞(계획 시작이 이른 순)이다.
 */
export const defaultTargetIdOf = (
  lots: readonly LeftoverLot[],
  targets: readonly TransferTarget[],
  plannedStartAt: string | undefined,
): number | null => {
  const planned = lots.find((lot) => lot.transferPlan !== undefined)?.transferPlan;
  if (planned !== undefined) return planned.toWorkOrderId;
  const own = plannedStartAt === undefined ? Number.NaN : Date.parse(plannedStartAt);
  const later = Number.isNaN(own) ? targets : targets.filter((target) => startOf(target) > own);
  return later[0]?.workOrderId ?? null;
};

export type LeftoverProblem = { kind: 'empty' | 'over'; lotNo: string; remainingQty: number };

/** [확인] 전에 이관할 줄의 수량을 본다 — 비었거나 남은 양을 넘는 첫 줄. */
export const leftoverProblemOf = (
  rows: readonly { lot: LeftoverLot; choice: LeftoverChoice; qtyText: string }[],
): LeftoverProblem | null => {
  for (const row of rows) {
    if (row.choice !== 'transfer') continue;
    const qty = parseReturnQty(row.qtyText);
    if (qty === null)
      return { kind: 'empty', lotNo: row.lot.lotNo, remainingQty: row.lot.remainingQty };
    if (qty > row.lot.remainingQty)
      return { kind: 'over', lotNo: row.lot.lotNo, remainingQty: row.lot.remainingQty };
  }
  return null;
};

/** 자재 LOT 번호의 끝 칸(`…|0001-S1` → `0001-S1`) — 1024 폭 표에서 번호 전체 대신 보인다. */
export const lotTailOf = (lotNo: string): string => {
  const parts = lotNo.split('|');
  return parts[parts.length - 1] ?? lotNo;
};
