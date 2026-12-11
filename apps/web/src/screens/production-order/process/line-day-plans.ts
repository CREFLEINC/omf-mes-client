/**
 * 한 생산 라인 · 한 날 · 한 교대에는 생산계획을 하나만 둔다(사용자 지시 2026-12-02 「생산 분배할 때, 같은 날짜와 시간대,
 * 같은 생산 라인에 분배되지 않도록 방지」 · 「교대(주간/야간) 단위로」 · 「선택 계획 편집에서도 막아」 · 「서버에서도 막아」).
 *
 * 시간대는 기준정보 관리 › 교대 관리의 교대다. 계획은 생산 라인을 고르면 교대도 고른다. 라인을 정하지 않은 계획은 자리를
 * 차지하지 않는다 — 어느 라인에서 만들지 아직 모른다. 교대가 빈 옛 계획(교대 칸이 생기기 전)은 서버가 첫 교대로 채워 넣기로
 * 했고(사용자 결정), 그 전까지는 그날 그 라인의 모든 교대를 차지한 것으로 본다.
 *
 * | 어디서 | 어떻게 막나 |
 * | --- | --- |
 * | 자동 분배 · 균등 배분 | 그 조건의 라인 · 교대가 찬 날은 휴일처럼 건너뛴다(`previewSegments`) |
 * | 자동 분배 · 일별 직접 입력 | 찬 날에 수량을 넣으면 미리보기를 거부한다 |
 * | 수동 분배 | 찬 날짜 · 라인 · 교대면 [추가]를 잠근다(`PlanAddDialog`) |
 * | 선택 계획 편집 | 찬 칸으로 옮기면 교대 칸 아래 까닭을 보이고 저장 · 확정을 잠근다(`usePlanSlotConflicts`) |
 * | 서버 | 같은 규칙으로 409 `LINE_SHIFT_OCCUPIED` — 화면이 놓친 것(동시 저장 등)을 막는다(서버 #1210). 화면은 meta 로 교대 칸에 안내한다 |
 *
 * 견주는 계획은 둘이다 — 화면이 편집 중인 ERP W/O 의 계획(저장 전 행 포함)과 같은 공장의 다른 ERP W/O 계획(서버).
 */
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient, LineShiftOccupied } from '@omf-mes/api-client';

import { useApiClient } from '../../../patterns/api-context';
import { fetchOtherOrderPlans } from './weekly-plan-context';

/** 교대가 빈 계획 — 그날 모든 교대를 차지한다. */
export const WHOLE_DAY = '';

/** 라인의 하루를 가리키는 열쇠. */
export const lineDayKey = (planDate: string, lineId: string | number): string =>
  `${planDate}|${String(lineId)}`;

/** 계획이 있는 라인의 하루 → 교대(빈 값은 하루 전체) → 그 계획의 ERP W/O 번호. */
export type TakenLineShifts = ReadonlyMap<string, ReadonlyMap<string, string>>;

export interface LineShiftPlan {
  planDate: string;
  plannedLineId: string;
  plannedShiftId: string;
  /** 안내에 적는 ERP W/O 번호. */
  by: string;
}

/** 칸을 채운다. 이미 찬 칸은 먼저 넣은 계획을 남긴다. 라인 없는 계획은 건너뛴다. */
export const takeLineShift = (
  taken: Map<string, Map<string, string>>,
  { planDate, plannedLineId, plannedShiftId, by }: LineShiftPlan,
): void => {
  if (!planDate || !plannedLineId) return;
  const key = lineDayKey(planDate, plannedLineId);
  const day = taken.get(key) ?? new Map<string, string>();
  if (!day.has(plannedShiftId)) day.set(plannedShiftId, by);
  taken.set(key, day);
};

/** 여러 계획으로 찬 칸 표를 만든다. */
export const takenLineShifts = (
  plans: readonly LineShiftPlan[],
  base: TakenLineShifts = new Map(),
): Map<string, Map<string, string>> => {
  const taken = new Map([...base].map(([key, day]) => [key, new Map(day)]));
  for (const plan of plans) takeLineShift(taken, plan);
  return taken;
};

/**
 * 그 날 · 라인 · 교대를 차지한 계획의 ERP W/O 번호. 비었으면 `undefined`.
 * 교대가 빈 쪽(옛 계획 · 교대를 아직 안 고른 칸)은 그날 모든 교대와 겹친다.
 */
export const lineShiftTakenBy = (
  taken: TakenLineShifts,
  planDate: string,
  lineId: string,
  shiftId: string,
): string | undefined => {
  if (!planDate || !lineId) return undefined;
  const day = taken.get(lineDayKey(planDate, lineId));
  if (day === undefined) return undefined;
  if (shiftId === WHOLE_DAY) return day.values().next().value;
  return day.get(shiftId) ?? day.get(WHOLE_DAY);
};

/**
 * 칸을 차지한 쪽. 다른 ERP W/O 의 계획이면 그 번호(`by`)만, 같은 ERP W/O 의 다른 줄이면 그 줄 이름(`plan` — 계획 번호나
 * 「2026-12-10 / 400 EA」)도 둔다 — 자기 ERP W/O 번호를 「PD… 계획이 이미 있습니다」로 적으면 남의 계획처럼 읽힌다(2026-12-02 실서버).
 */
export interface SlotHolder {
  by: string;
  plan?: string;
}

/** 안내에 적는 차지한 쪽 — 「PD… 계획」 · 「같은 ERP W/O의 다른 계획(PP-…)」. 문자열이면 ERP W/O 번호다. */
export const slotHolderText = (holder: SlotHolder | string): string =>
  typeof holder === 'string'
    ? `${holder} 계획`
    : holder.plan !== undefined
      ? `같은 ERP W/O의 다른 계획(${holder.plan})`
      : `${holder.by} 계획`;

/** 찬 칸 안내 — 「2026-12-03 라인 1 주간에는 PD… 계획이 이미 있습니다.」 */
export const lineShiftTakenMessage = (
  planDate: string,
  lineName: string,
  shiftName: string,
  holder: SlotHolder | string,
): string =>
  `${[planDate, lineName, shiftName].filter(Boolean).join(' ')}에는 ${slotHolderText(holder)}이 이미 있습니다.`;

/**
 * 서버가 막은 칸(409 `LINE_SHIFT_OCCUPIED` · 서버 #1210 · #1212) 안내 — 「2026-12-03 같은 생산 라인 · 교대에는 PD… 계획이
 * 이미 있습니다. 날짜나 생산 라인, 교대를 바꾸세요.」 서버 문장 대신 meta 로 만든다. 계획 제안 확정에서 같은 요청의 다른
 * 계획과 겹쳤으면 먼저 있는 계획이 없어 `otherPlan`(「계획 2」)을 적는다.
 */
export const lineShiftOccupiedMessage = (
  occupied: LineShiftOccupied,
  otherPlan?: string,
): string => {
  const by = occupied.erpOrderNo ?? occupied.productionOrderNo ?? occupied.planNo;
  const where = [occupied.planDate, '같은 생산 라인 · 교대'].filter(Boolean).join(' ');
  const head =
    by !== undefined
      ? `${where}에는 ${by} 계획이 이미 있습니다.`
      : otherPlan !== undefined
        ? `${otherPlan}도 ${where}를 골랐습니다.`
        : `${where}에는 다른 계획이 이미 있습니다.`;
  return `${head} 날짜나 생산 라인, 교대를 바꾸세요.`;
};

/** 다른 계획이 찬 칸과 그 칸의 품목 — 라인의 하루 → 교대 → (ERP W/O 번호 · 품목). */
export interface TakenLineSlots {
  taken: Map<string, Map<string, string>>;
  /** 자동 분배가 생산 전환(앞 칸과 품목이 같은가)을 볼 때 쓴다. */
  items: Map<string, Map<string, number>>;
  /** 칸을 차지한 계획의 품목코드 — 자동 분배 달력이 「다른 W/O 가 찬 칸」에 보인다(사용자 지시 2026-12-02). */
  codes: Map<string, Map<string, string>>;
  /** 칸을 차지한 계획의 생산량 — 자동 분배 달력이 품목코드와 함께 보인다(사용자 지시 2026-12-02). */
  quantities: Map<string, Map<string, number>>;
}

const fetchTakenLineSlots = async (
  client: ApiClient['client'],
  queryClient: QueryClient,
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
): Promise<TakenLineSlots> => {
  const taken = new Map<string, Map<string, string>>();
  const items = new Map<string, Map<string, number>>();
  const codes = new Map<string, Map<string, string>>();
  const quantities = new Map<string, Map<string, number>>();
  for (const plantId of new Set(plantIds)) {
    const plans = await fetchOtherOrderPlans(
      client,
      queryClient,
      plantId,
      from,
      to,
      excludedOrderIds,
    );
    for (const plan of plans) {
      const slot = {
        planDate: plan.planDate,
        plannedLineId: plan.plannedLineId === null ? '' : String(plan.plannedLineId),
        plannedShiftId: plan.plannedShiftId === null ? WHOLE_DAY : String(plan.plannedShiftId),
      };
      takeLineShift(taken, { ...slot, by: plan.orderNo });
      if (!slot.plannedLineId) continue;
      const key = lineDayKey(slot.planDate, slot.plannedLineId);
      const day = items.get(key) ?? new Map<string, number>();
      if (!day.has(slot.plannedShiftId)) day.set(slot.plannedShiftId, plan.itemId);
      items.set(key, day);
      const codeDay = codes.get(key) ?? new Map<string, string>();
      if (!codeDay.has(slot.plannedShiftId)) codeDay.set(slot.plannedShiftId, plan.itemCode);
      codes.set(key, codeDay);
      const qtyDay = quantities.get(key) ?? new Map<string, number>();
      qtyDay.set(slot.plannedShiftId, (qtyDay.get(slot.plannedShiftId) ?? 0) + plan.plannedQty);
      quantities.set(key, qtyDay);
    }
  }
  return { taken, items, codes, quantities };
};

/** 다른 ERP W/O 계획이 차지한 칸. 공장이 여럿이면 공장마다 받아 합친다. */
export const fetchTakenLineShifts = async (
  client: ApiClient['client'],
  queryClient: QueryClient,
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
): Promise<Map<string, Map<string, string>>> =>
  (await fetchTakenLineSlots(client, queryClient, plantIds, from, to, excludedOrderIds)).taken;

const takenQueryKey = (
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
) => [
  'production-plans',
  'line-shifts',
  [...new Set(plantIds)].sort((a, b) => a - b),
  from,
  to,
  [...excludedOrderIds].sort((a, b) => a - b),
];

/** 다른 계획이 찬 칸과 그 품목 — 자동 분배가 쓴다. `useTakenLineShifts` 와 같은 조회를 나눠 쓴다. */
export const useTakenLineSlots = (
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
  enabled = true,
) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const plants = [...new Set(plantIds)].sort((a, b) => a - b);
  return useQuery({
    queryKey: takenQueryKey(plantIds, from, to, excludedOrderIds),
    enabled: enabled && plants.length > 0 && from !== '' && to !== '' && from <= to,
    queryFn: () => fetchTakenLineSlots(client, queryClient, plants, from, to, excludedOrderIds),
  });
};

/** 기간 안 다른 ERP W/O 계획이 차지한 칸. 기간이나 공장을 모르면 묻지 않는다. */
export const useTakenLineShifts = (
  plantIds: readonly number[],
  from: string,
  to: string,
  excludedOrderIds: readonly number[],
  enabled = true,
) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const plants = [...new Set(plantIds)].sort((a, b) => a - b);
  return useQuery({
    queryKey: takenQueryKey(plantIds, from, to, excludedOrderIds),
    enabled: enabled && plants.length > 0 && from !== '' && to !== '' && from <= to,
    queryFn: () => fetchTakenLineSlots(client, queryClient, plants, from, to, excludedOrderIds),
    select: (data) => data.taken,
  });
};

/**
 * 편집 중인 계획 한 줄 — `editable` 이 아닌 줄(확정 계획)은 자리만 차지하고 따지지 않는다. `label` 은 같은 ERP W/O 의
 * 다른 줄과 겹칠 때 그 줄을 가리키는 이름이다(계획 번호, 저장 전이면 「2026-12-10 / 400 EA」).
 */
export interface SlotRow extends LineShiftPlan {
  key: string;
  editable: boolean;
  label?: string;
}

/**
 * 다른 계획과 겹치는 편집 줄 → 그 칸을 차지한 쪽. 편집 줄끼리 겹치면 둘 다 알린다. 같은 ERP W/O 의 줄끼리 겹치면
 * 차지한 줄의 이름을 함께 둔다(`SlotHolder.plan`).
 */
export const slotConflicts = (
  rows: readonly SlotRow[],
  others: TakenLineShifts,
): Map<string, SlotHolder> => {
  const conflicts = new Map<string, SlotHolder>();
  for (const row of rows) {
    if (!row.editable) continue;
    const by = lineShiftTakenBy(others, row.planDate, row.plannedLineId, row.plannedShiftId);
    if (by !== undefined) {
      conflicts.set(row.key, { by });
      continue;
    }
    const peer = rows.find(
      (candidate) =>
        candidate.key !== row.key &&
        lineShiftTakenBy(
          takenLineShifts([candidate]),
          row.planDate,
          row.plannedLineId,
          row.plannedShiftId,
        ) !== undefined,
    );
    if (peer === undefined) continue;
    conflicts.set(
      row.key,
      peer.by === row.by && peer.label !== undefined
        ? { by: peer.by, plan: peer.label }
        : { by: peer.by },
    );
  }
  return conflicts;
};

const NO_TAKEN: TakenLineShifts = new Map();

/**
 * 선택 계획 편집의 겹침(사용자 지시 2026-12-02 「선택 계획 편집에서도 막아」). 편집 줄이 걸친 기간의 다른 ERP W/O 계획을 받아
 * 견준다. `checking` 이나 `failed` 면 아직 막을지 모른다 — 부르는 쪽이 저장 · 확정을 잠근다.
 */
export const usePlanSlotConflicts = (
  rows: readonly SlotRow[],
  plantIds: readonly number[],
  orderIds: readonly number[],
) => {
  const dates = rows
    .filter((row) => row.editable && row.planDate && row.plannedLineId)
    .map((row) => row.planDate)
    .sort();
  const others = useTakenLineShifts(
    plantIds,
    dates[0] ?? '',
    dates.at(-1) ?? '',
    orderIds,
    dates.length > 0,
  );
  return {
    conflicts: slotConflicts(rows, others.data ?? NO_TAKEN),
    checking: dates.length > 0 && others.isLoading,
    failed: dates.length > 0 && others.isError,
  };
};
