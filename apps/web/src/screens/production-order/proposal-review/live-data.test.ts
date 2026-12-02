import { describe, expect, it } from 'vitest';
import type { PlanProposal } from '@omf-mes/api-client';

import { isPutawayStaging, proposalReason, toLiveProposal, type LiveCatalog } from './live-data';

const storage = (code: string, systemRoleCode: 'PUTAWAY_STAGING' | 'WAREHOUSE_WHOLE' | null) => ({
  location: { id: 50, code, name: '위치', systemRoleCode },
});

const catalog = (firstShifts: [number, number][]): LiveCatalog => ({
  values: new Map(),
  lines: new Map([[31, { id: 31, code: 'L1', name: '라인 1' }]]),
  equipment: new Map(),
  molds: new Map(),
  items: new Map(),
  firstShifts: new Map(firstShifts),
  plants: new Map(),
  uoms: new Map(),
  warehouses: [],
});

const workOrder = (productionLineId: number | null) => ({
  routingOperationId: 10,
  operationSeq: 10,
  operationName: '성형',
  processCode: 'PR-01',
  processId: 1,
  proposedQty: 100,
  expectedDurationSec: null,
  predecessors: [],
  plannedStartAt: null,
  plannedEndAt: null,
  defaultFgLocationSource: 'NONE',
  equipmentRequired: false,
  moldRequired: false,
  productionLineId,
  plannedEquipmentId: null,
  plannedMoldId: null,
  defaultFgLocationId: null,
  defaultScrapLocationId: null,
});

/** toLiveProposal 이 읽는 칸만 채운 제안(계획 교대 시험용). */
const proposal = (
  plans: { key: string; plannedShiftId: number | null; lineId: number | null }[],
): PlanProposal =>
  ({
    productionOrderId: 7,
    productionOrderNo: 'PD-7',
    itemId: 1,
    plantId: 1053,
    uomId: 1,
    reasons: [{ code: 'LINE_SHIFT_OCCUPIED', category: 'INPUT' }],
    issues: [],
    erpStorage: { location: null },
    plans: plans.map((plan) => ({
      proposalPlanKey: plan.key,
      planSource: plan.plannedShiftId === null ? 'NEW' : 'EXISTING_DRAFT',
      planDate: '2026-12-03',
      proposedQty: 100,
      bomCode: 'BOM',
      bomVersion: 1,
      routingCode: 'RT',
      routingVersion: 1,
      plannedShiftId: plan.plannedShiftId,
      workOrders: [workOrder(plan.lineId)],
    })),
  }) as unknown as PlanProposal;

describe('계획 제안의 계획 교대(서버 #1213)', () => {
  it('작성중 계획은 저장된 교대, 라인이 있는 새 제안은 공장의 첫 교대, 라인이 없으면 교대 없음', () => {
    const live = toLiveProposal(
      proposal([
        { key: 'plan-1', plannedShiftId: 42, lineId: 31 },
        { key: 'new-1', plannedShiftId: null, lineId: 31 },
        { key: 'new-2', plannedShiftId: null, lineId: null },
      ]),
      catalog([[1053, 41]]),
    );
    expect(live.plans.map((plan) => plan.shiftId)).toEqual([42, 41, null]);
  });

  it('공장에 사용 중 교대가 없으면 새 제안의 교대는 비운다 — 화면이 교대를 고르게 한다', () => {
    const live = toLiveProposal(
      proposal([{ key: 'new-1', plannedShiftId: null, lineId: 31 }]),
      catalog([]),
    );
    expect(live.plans[0]!.shiftId).toBeNull();
  });

  it('한 칸 겹침 사유를 이름으로 보인다', () => {
    expect(proposalReason('LINE_SHIFT_OCCUPIED')).toBe(
      '같은 날짜 · 생산 라인 · 교대에 다른 계획 있음',
    );
  });
});

describe('isPutawayStaging', () => {
  it('역할이 적치 대기면 적치 대기로 본다 — 코드 글자는 보지 않는다(#292)', () => {
    expect(isPutawayStaging(storage('K7PM-SYS-STAGING', 'PUTAWAY_STAGING'))).toBe(true);
    expect(isPutawayStaging(storage('K7PM-Z01', 'PUTAWAY_STAGING'))).toBe(true);
  });

  it('창고 전체 · 사람이 만든 위치 · 위치 없음은 아니다', () => {
    expect(isPutawayStaging(storage('K7PM-SYS-WHOLE', 'WAREHOUSE_WHOLE'))).toBe(false);
    expect(isPutawayStaging(storage('SYS-STAGING', null))).toBe(false);
    expect(isPutawayStaging({ location: null })).toBe(false);
  });
});
