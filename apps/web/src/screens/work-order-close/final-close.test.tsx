import { messages, vi } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { WorkOrderCloseCandidateScreen } from './candidate-screen';
import { toWorkOrderCloseCandidateFilters } from './candidate-screen-model';
import { canFilterByJudgment } from './filter-initialization';
import {
  autoFinalizeBlockedText,
  autoFinalizeText,
  CANCELLED_CONSUMPTION_MISMATCH_STATUS_FILTER,
  CONSUMPTION_MISMATCH_STATUS_FILTER,
  fieldReturnAvailableOf,
  fillQtyOf,
  finalizeErrorText,
  judgementOf,
  lotActionsOf,
  lotsOfMaterial,
  needsInputConfirm,
  NOT_FINALIZED_STATUS_FILTER,
  notTargetTextOf,
  scrapAvailableOf,
  toFinalCloseBlockers,
  toFinalCloseSummary,
  toReconcileBlockerBanners,
  toStatusQuery,
} from './final-close-model';
import type {
  IssuedLotRow,
  WorkOrderCloseAdjustment,
  WorkOrderFinalClosePreview,
  WorkOrderFinalClosePreviewMaterial,
} from './queries';

const t = messages.workOrderClose;
const f = t.finalClose;
const etag = '"synthetic-final-version-3"';

const material = (
  extra: Partial<WorkOrderFinalClosePreviewMaterial> = {},
): WorkOrderFinalClosePreviewMaterial => ({
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
  uomId: 920001,
  uomCode: 'EA',
  expectedQty: 200,
  issuedQty: 220,
  returnedQty: 0,
  scrappedQty: 0,
  filledQty: 0,
  transferredInQty: 0,
  transferredOutQty: 0,
  actualQty: 220,
  diffQty: 20,
  judgement: 'SURPLUS',
  ...extra,
});

const materialB = (extra: Partial<WorkOrderFinalClosePreviewMaterial> = {}) =>
  material({
    itemId: 2,
    itemCode: 'SYN-B',
    itemName: '합성 자재 B',
    expectedQty: 100,
    issuedQty: 90,
    actualQty: 90,
    diffQty: -10,
    judgement: 'SHORTAGE',
    ...extra,
  });

const without = <T extends object, K extends keyof T>(value: T, ...keys: K[]): T => {
  const copy = { ...value };
  for (const key of keys) delete copy[key];
  return copy;
};

const lot = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow => ({
  lotId: 31,
  lotNo: 'SYN-A-LOT1',
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
  lotTypeCode: 'MATERIAL',
  uomId: 920001,
  uomCode: 'EA',
  issuedQty: 120,
  fieldReturnQty: 0,
  warehouseReturnQty: 0,
  returnedQty: 0,
  scrappedQty: 0,
  filledQty: 0,
  transferredInQty: 0,
  transferredOutQty: 0,
  purgedQty: 0,
  remainingQty: 120,
  inputState: 'NONE',
  inputRequired: false,
  lastIssuedAt: '2026-11-30T08:00:00+07:00',
  ...extra,
});

const semiLot = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow =>
  lot({
    lotId: 91,
    lotNo: 'SYN-S-LOT1',
    itemId: 9,
    itemCode: 'SYN-S',
    itemName: '합성 반제품',
    lotTypeCode: 'PRODUCTION',
    issuedQty: 13,
    remainingQty: 3,
    inputState: 'SCANNED',
    productionLotReturnableQty: 13,
    ...extra,
  });

const semiMaterial = (extra: Partial<WorkOrderFinalClosePreviewMaterial> = {}) =>
  material({
    itemId: 9,
    itemCode: 'SYN-S',
    itemName: '합성 반제품',
    expectedQty: 10,
    issuedQty: 13,
    actualQty: 13,
    diffQty: 3,
    judgement: 'SURPLUS',
    ...extra,
  });

const lotsS2 = (): IssuedLotRow[] => [
  lot(),
  lot({
    lotId: 32,
    lotNo: 'SYN-A-LOT2',
    issuedQty: 100,
    remainingQty: 100,
    lastIssuedAt: '2026-11-30T09:00:00+07:00',
  }),
  lot({ lotId: 41, lotNo: 'SYN-B-LOT1', itemId: 2, issuedQty: 60, remainingQty: 60 }),
  lot({
    lotId: 42,
    lotNo: 'SYN-B-LOT2',
    itemId: 2,
    issuedQty: 30,
    remainingQty: 30,
    lastIssuedAt: '2026-11-30T09:30:00+07:00',
  }),
];

const previewOf = (
  extra: Partial<WorkOrderFinalClosePreview> = {},
): WorkOrderFinalClosePreview => ({
  workOrderId: 801,
  closed: true,
  finalized: false,
  openSessionCount: 0,
  autoFinalizeOn: '2026-12-03',
  materialInputScan: false,
  reconcileTarget: true,
  trackingSystem: false,
  blockers: ['CONSUMPTION_MISMATCH'],
  issueCancelPendingLotNos: [],
  returnNotReceivedLotNos: [],
  productionLots: [
    { lotId: 11, lotNo: 'SYN-P1', producedQty: 50 },
    { lotId: 12, lotNo: 'SYN-P2', producedQty: 50 },
  ],
  materials: [material(), materialB()],
  lots: lotsS2(),
  adjustmentPlan: { fills: [], inputConfirms: [], leftovers: [] },
  ...extra,
});

const matchedPreview = (): WorkOrderFinalClosePreview =>
  previewOf({
    blockers: [],
    materials: [
      material({ returnedQty: 15, scrappedQty: 5, actualQty: 200, diffQty: 0, judgement: 'MATCH' }),
      materialB({ filledQty: 10, actualQty: 100, diffQty: 0, judgement: 'MATCH' }),
    ],
  });

const record = (extra: Partial<WorkOrderCloseAdjustment> = {}): WorkOrderCloseAdjustment => ({
  adjustmentId: 7001,
  workOrderId: 801,
  kind: 'SCRAP',
  itemId: 1,
  itemCode: 'SYN-A',
  itemName: '합성 자재 A',
  lotId: 32,
  lotNo: 'SYN-A-LOT2',
  qty: 5,
  uomCode: 'EA',
  reason: '공정 중 오염',
  createdAt: '2026-11-30T16:10:00+07:00',
  createdByName: '합성 관리자',
  ...extra,
});

describe('소모 대조 — 순수 판정', () => {
  it('017-US4-5 「최종 마감 전」은 합성 보기 — statusCode=CLOSED · finalized=false 로 묻고 판정으로 거르지 않는다', () => {
    const filters = toWorkOrderCloseCandidateFilters(
      {
        initializationKind: 'READY',
        appliedFilters: {
          productionOrderId: '',
          itemQ: '',
          plannedStartFrom: '',
          plannedStartTo: '',
          statusCode: NOT_FINALIZED_STATUS_FILTER,
          judgmentCode: 'UNDER',
          autoSettle: '',
        },
        page: 1,
        selectedWorkOrderId: null,
      },
      420,
    );
    expect(filters.statusCode).toBe('CLOSED');
    expect(filters.finalized).toBe(false);
    expect(filters.consumptionMismatch).toBeUndefined();
    expect(filters.completionJudgmentCode).toBeNull();
    expect(canFilterByJudgment(NOT_FINALIZED_STATUS_FILTER)).toBe(false);
  });

  it('US5-3 「최종 마감 대기 · 소모 불일치」 — CLOSED · finalized=false · consumptionMismatch=true, 판정으로 거르지 않는다', () => {
    const filters = toWorkOrderCloseCandidateFilters(
      {
        initializationKind: 'READY',
        appliedFilters: {
          productionOrderId: '',
          itemQ: '',
          plannedStartFrom: '',
          plannedStartTo: '',
          statusCode: CONSUMPTION_MISMATCH_STATUS_FILTER,
          judgmentCode: 'UNDER',
          autoSettle: '',
        },
        page: 1,
        selectedWorkOrderId: null,
      },
      420,
    );
    expect(filters).toMatchObject({
      statusCode: 'CLOSED',
      finalized: false,
      consumptionMismatch: true,
      completionJudgmentCode: null,
    });
    expect(canFilterByJudgment(CONSUMPTION_MISMATCH_STATUS_FILTER)).toBe(false);
  });

  it('US1-1 US1-2 US1-3 차이 칩 — 일치 · 남음 n · 모자람 n · 환산 불가 · 반제품', () => {
    expect(judgementOf(material({ diffQty: 0, judgement: 'MATCH' }))).toEqual({
      text: '일치',
      tone: 'success',
    });
    expect(judgementOf(material())).toEqual({ text: '잔량 20', tone: 'warning' });
    expect(judgementOf(materialB())).toEqual({ text: '부족 10', tone: 'error' });
    expect(judgementOf(materialB({ toleranceQty: 10 }))).toEqual({
      text: '허용 범위 내 부족 10',
      tone: 'idle',
    });
    expect(judgementOf(materialB({ toleranceQty: 9.99 }))).toEqual({
      text: '부족 10',
      tone: 'error',
    });
    expect(
      judgementOf(material({ expectedQty: null, diffQty: null, judgement: 'UOM_UNCONVERTIBLE' })),
    ).toEqual({ text: '환산 불가', tone: 'error' });
    expect(judgementOf(material({ judgement: 'NOT_RECONCILED' })).text).toBe(
      f.judgements.NOT_RECONCILED,
    );
  });

  it('US2-1 LOT 표는 나중에 나간 LOT 이 위, 출고 없는 채움 LOT 은 맨 위', () => {
    const rows = [
      ...lotsS2(),
      without(
        lot({ lotId: 51, lotNo: 'SYN-A-LOT9', issuedQty: 0, inputState: 'FILLED' }),
        'lastIssuedAt',
      ),
    ];
    expect(lotsOfMaterial(rows, 1).map((row) => row.lotNo)).toEqual([
      'SYN-A-LOT9',
      'SYN-A-LOT2',
      'SYN-A-LOT1',
    ]);
  });

  it('정한 것 ① 줄마다 맞는 단추 — 남는 품목 LOT 은 반납·폐기, 모자라는 품목은 채움만, 맞는 품목은 없음', () => {
    const [a1] = lotsS2();
    expect(lotActionsOf(a1!, material())).toEqual(['FIELD_RETURN', 'SCRAP']);
    expect(lotActionsOf(lot({ itemId: 2 }), materialB())).toEqual([]);
    expect(lotActionsOf(a1!, material({ judgement: 'MATCH', diffQty: 0 }))).toEqual([]);
    expect(lotActionsOf(lot({ remainingQty: 0 }), material())).toEqual([]);
    expect(fillQtyOf(materialB())).toBe(10);
    expect(fillQtyOf(material())).toBeNull();
  });

  it('반제품 생산 LOT 줄은 남은 양이 있으면 「되돌림」 하나만, 투입 확인 대상이 아니다', () => {
    expect(lotActionsOf(semiLot(), semiMaterial())).toEqual(['PRODUCTION_LOT_RETURN']);
    expect(
      lotActionsOf(semiLot(), semiMaterial({ judgement: 'NOT_RECONCILED', diffQty: null })),
    ).toEqual(['PRODUCTION_LOT_RETURN']);
    expect(lotActionsOf(semiLot({ remainingQty: 0 }), semiMaterial())).toEqual([]);
    const unscanned = semiLot({ inputRequired: true, inputState: 'NONE' });
    expect(needsInputConfirm(unscanned)).toBe(false);
    expect(lotActionsOf(unscanned, semiMaterial())).toEqual(['PRODUCTION_LOT_RETURN']);
  });

  it('창고에서 출고받은 반제품 LOT(되돌림 칸 없음)은 자재 LOT 처럼 반납·폐기한다(omf-all-around#513)', () => {
    const issued = semiLot();
    delete issued.productionLotReturnableQty;
    expect(lotActionsOf(issued, semiMaterial())).toEqual(['FIELD_RETURN', 'SCRAP']);
    expect(lotActionsOf(issued, semiMaterial({ judgement: 'MATCH', diffQty: 0 }))).toEqual([]);
  });

  it('US6-5 투입 확인 안 된 LOT — 「투입 확인」이 먼저, 쓰지 않았을 수 있어 반납·폐기도 함께', () => {
    const unconfirmed = lot({ inputRequired: true, inputState: 'NONE', remainingQty: 80 });
    expect(lotActionsOf(unconfirmed, material({ judgement: 'MATCH', diffQty: 0 }))).toEqual([
      'INPUT_CONFIRM',
      'FIELD_RETURN',
      'SCRAP',
    ]);
    expect(
      lotActionsOf(
        lot({ inputRequired: true, inputState: 'FILLED' }),
        material({ judgement: 'MATCH' }),
      ),
    ).toEqual([]);
  });

  it('US2-5 I-1 가능 양 — 현장 반납 = 출고 − 현장 반납 − 폐기, 폐기 = 남은 양', () => {
    const a2 = lot({
      issuedQty: 100,
      fieldReturnQty: 0,
      warehouseReturnQty: 15,
      returnedQty: 15,
      scrappedQty: 0,
      remainingQty: 85,
    });
    expect(fieldReturnAvailableOf(a2)).toBe(100);
    expect(scrapAvailableOf(a2)).toBe(85);
  });

  it('US1-2 US6-5 막힘 — 소모 불일치(환산 불가 품목 줄 포함) · 투입 확인 안 된 LOT 번호', () => {
    const banners = toReconcileBlockerBanners(
      previewOf({
        blockers: ['CONSUMPTION_MISMATCH', 'INPUT_UNCONFIRMED'],
        materials: [
          material(),
          material({
            itemId: 4,
            itemCode: 'SYN-D',
            expectedQty: null,
            diffQty: null,
            judgement: 'UOM_UNCONVERTIBLE',
          }),
        ],
        lots: [lot({ lotNo: 'SYN-A-LOT2', inputRequired: true, inputState: 'NONE' })],
      }),
    );
    expect(banners.map((banner) => banner.title)).toEqual([
      '자재 수량이 실적과 맞지 않습니다',
      '투입 미확인 자재 LOT 이 있습니다',
    ]);
    expect(banners[0]?.lines[1]).toBe(
      '품목 SYN-D의 BOM 단위를 재고 단위로 환산할 수 없습니다. 품목 단위 환산을 먼저 등록해 주세요.',
    );
    expect(banners[1]?.lines[0]).toBe(
      '사용하지 않은 LOT 은 반납하거나 폐기하고, 사용한 LOT 은 투입 확인해 주세요. (SYN-A-LOT2)',
    );
  });

  it('FR-017 FR-017a 대조 대상이 아니면 막지 않고 까닭 한 줄 — 020 전 배포 · 연동', () => {
    const legacy = previewOf({ reconcileTarget: false, blockers: ['CONSUMPTION_MISMATCH'] });
    expect(toReconcileBlockerBanners(legacy)).toEqual([]);
    expect(notTargetTextOf(legacy)).toBe(f.notTarget.legacy);
    expect(notTargetTextOf(previewOf({ reconcileTarget: false, trackingSystem: true }))).toBe(
      f.notTarget.tracking,
    );
    expect(notTargetTextOf(previewOf())).toBeNull();
  });

  it('017-US4-2 017 막힘(열린 세션)은 그대로', () => {
    expect(toFinalCloseBlockers(previewOf())).toEqual([]);
    expect(toFinalCloseBlockers(previewOf({ openSessionCount: 2 }))).toEqual([
      f.blockers.openSession(2),
    ]);
  });

  it('US6-9 확인 대화 요약 — 대조표 LOT 줄 수(채움 LOT 포함)를 잇고, 반제품 품목은 따로 말한다', () => {
    expect(toFinalCloseSummary(matchedPreview())).toEqual([
      '출고 순서로 자재 LOT 4개를 생산 LOT SYN-P1·SYN-P2에 연결합니다.',
    ]);
    const filled = matchedPreview();
    expect(
      toFinalCloseSummary({
        ...filled,
        lots: [
          ...filled.lots,
          without(
            lot({
              lotId: 43,
              lotNo: 'SYN-B-LOT9',
              itemId: 2,
              issuedQty: 0,
              filledQty: 10,
              remainingQty: 0,
            }),
            'lastIssuedAt',
          ),
        ],
      }),
    ).toEqual(['출고 순서로 자재 LOT 5개를 생산 LOT SYN-P1·SYN-P2에 연결합니다.']);
    const lines = toFinalCloseSummary(
      previewOf({
        materials: [material({ itemId: 9, itemCode: 'SYN-S', judgement: 'NOT_RECONCILED' })],
        lots: [],
      }),
    );
    expect(lines).toEqual([
      '생산 LOT SYN-P1·SYN-P2에 연결할 자재 LOT 이 없습니다.',
      'SYN-S는 앞 공정 반제품이라 투입 스캔 기록으로 연결합니다.',
    ]);
  });

  it('017-US5-1 US5-1 자동 최종 마감 한 줄 — 평소 날짜, 막혔으면 「건너뜁니다」', () => {
    expect(autoFinalizeText('2026-11-27T17:40:00+07:00', '2026-11-30')).toBe(
      '마감 후 2일이 지나 11-30에 자동으로 정산됩니다.',
    );
    expect(autoFinalizeText(null, '2026-11-30')).toBe('11-30에 자동으로 정산됩니다.');
    expect(autoFinalizeText('2026-11-27T17:40:00+07:00', null)).toBeNull();
    expect(autoFinalizeBlockedText('2026-12-03')).toBe(
      '수량을 맞추지 않으면 12-03 자동 정산에서 제외됩니다.',
    );
  });

  it('017-US4-2 US1-2 409 문구는 서버 것을 그대로, 없으면 코드별 문구(FINAL_CLOSE_BLOCKED 포함)', () => {
    expect(
      finalizeErrorText({
        kind: 'http',
        status: 409,
        code: 'ALREADY_FINALIZED',
        message: '서버 문구',
      }),
    ).toBe('서버 문구');
    expect(finalizeErrorText({ kind: 'http', status: 409, code: 'ALREADY_FINALIZED' })).toBe(
      f.errors.ALREADY_FINALIZED,
    );
    expect(finalizeErrorText({ kind: 'http', status: 409, code: 'FINAL_CLOSE_BLOCKED' })).toBe(
      f.errors.FINAL_CLOSE_BLOCKED,
    );
  });
});

type FinalizeMode = 'success' | 'forbidden';

interface Api {
  fetch: StubFetch;
  urls: URL[];
  finalizeRequests: { etag: string | null; key: string | null; body: unknown }[];
  setFinalized: (value: boolean) => void;
  setCancelled: () => void;
  setFinalizeMode: (mode: FinalizeMode) => void;
  setPreview: (preview: WorkOrderFinalClosePreview) => void;
  setHasOpenSession: (value: boolean) => void;
  adjustmentPosts: { key: string | null; ifMatch: string | null; body: Record<string, unknown> }[];
  cancelPosts: string[];
  setRecords: (value: WorkOrderCloseAdjustment[]) => void;
  setBalances: (value: { id: number; warehouseId: number; available: number }[]) => void;
  setStockLots: (value: { lotId: number; lotNo: string; available: number }[]) => void;
  setAdjustReject: (value: { status: number; body: unknown } | null) => void;
  setIssuedLots: (value: IssuedLotRow[]) => void;
  batchPosts: { key: string | null; body: { items: Record<string, unknown>[] } }[];
  setBatchReject: (value: { status: number; body: unknown } | null) => void;
}

const makeApi = (): Api => {
  const urls: URL[] = [];
  const finalizeRequests: Api['finalizeRequests'] = [];
  let finalized = false;
  let settledStatus = 'CLOSED';
  let finalizeMode: FinalizeMode = 'success';
  let preview = previewOf();
  let hasOpenSession = false;
  const adjustmentPosts: Api['adjustmentPosts'] = [];
  const cancelPosts: string[] = [];
  let records: WorkOrderCloseAdjustment[] = [];
  let balances: { id: number; warehouseId: number; available: number }[] = [];
  let stockLots: { lotId: number; lotNo: string; available: number }[] = [];
  let adjustReject: { status: number; body: unknown } | null = null;
  let issuedLots: IssuedLotRow[] | null = null;
  const batchPosts: Api['batchPosts'] = [];
  let batchReject: { status: number; body: unknown } | null = null;

  const workOrder = (id: number, statusCode: string) => ({
    workOrderId: id,
    workOrderNo: `SYN-WO-${String(id)}`,
    productionPlanId: 501,
    routingOperationId: 601,
    itemId: 910001,
    orderQty: 200,
    uomId: 920001,
    workOrderTypeCode: 'NORMAL',
    processId: 901,
    priorityNo: 1,
    statusCode,
    progress: {
      goodQty: 200,
      defectQty: 0,
      achievementRate: 1,
      varianceQty: 0,
      completionJudgmentCode: 'NORMAL',
    },
    preIssuedLots: { slotCount: 2, withResultCount: 2, withoutResultCount: 0 },
    ...(statusCode === 'CLOSED'
      ? {
          closedAt: '2026-11-27T17:40:00+07:00',
          closedWorkerName: '합성 작업자',
          closedWorkerNo: '900001',
          closeJudgmentCode: 'NORMAL',
          finalizedAt: finalized ? '2026-11-29T10:14:00+07:00' : null,
          finalizedByName: finalized ? '합성 관리자' : null,
          finalizeMethodCode: finalized ? 'MANUAL' : null,
        }
      : {
          finalizedAt: finalized ? '2026-12-20T10:14:00+07:00' : null,
          finalizedByName: finalized ? '합성 관리자' : null,
          finalizeMethodCode: finalized ? 'MANUAL' : null,
        }),
  });

  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);
    urls.push(url);
    const path = url.pathname;
    if (path === '/mdm/code-values') {
      const group = url.searchParams.get('codeGroupCode');
      const items =
        group === 'WORK_ORDER_STATUS'
          ? [
              { code: 'IN_PROGRESS', codeName: '진행', displayOrder: 1, isActive: true },
              { code: 'CLOSED', codeName: '마감', displayOrder: 2, isActive: true },
              { code: 'CANCELLED', codeName: '취소', displayOrder: 3, isActive: true },
            ]
          : [];
      return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    }
    if (path === '/planning/production-orders')
      return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
    if (path === '/production/work-orders') {
      const closed = url.searchParams.get('statusCode') === settledStatus;
      const mismatch = url.searchParams.get('consumptionMismatch') === 'true';
      return jsonResponse({
        items: mismatch
          ? [
              { ...workOrder(801, 'CLOSED'), consumptionBlockCode: 'CONSUMPTION_MISMATCH' },
              {
                ...workOrder(802, 'CLOSED'),
                workOrderNo: 'SYN-WO-802',
                consumptionBlockCode: 'INPUT_UNCONFIRMED',
              },
              {
                ...workOrder(803, 'CLOSED'),
                workOrderNo: 'SYN-WO-803',
                consumptionBlockCode: 'WIP_INPUT_SHORTAGE',
              },
            ]
          : [closed ? workOrder(801, settledStatus) : workOrder(701, 'IN_PROGRESS')],
        page: { page: 1, size: 50, total: mismatch ? 3 : 1 },
      });
    }
    if (path.endsWith('/issued-lots')) return jsonResponse({ items: issuedLots ?? preview.lots });
    if (path.endsWith('/close-adjustments:batch') && request.method === 'POST') {
      const body = (await request.clone().json()) as { items: Record<string, unknown>[] };
      batchPosts.push({ key: request.headers.get('Idempotency-Key'), body });
      if (batchReject !== null)
        return jsonResponse(batchReject.body, { status: batchReject.status });
      preview = { ...preview, adjustmentPlan: { fills: [], inputConfirms: [], leftovers: [] } };
      return jsonResponse(
        {
          items: body.items.map((item, index) =>
            record({
              adjustmentId: 7200 + index,
              kind: item.kind as WorkOrderCloseAdjustment['kind'],
              lotId: Number(item.lotId),
            }),
          ),
        },
        { status: 201 },
      );
    }
    if (/\/close-adjustments\/\d+:cancel$/.test(path) && request.method === 'POST') {
      const id = Number(/close-adjustments\/(\d+):cancel$/.exec(path)?.[1]);
      cancelPosts.push(String(id));
      records = records.map((item) =>
        item.adjustmentId === id
          ? { ...item, cancelledAt: '2026-11-30T16:20:00+07:00', cancelledByName: '합성 관리자' }
          : item,
      );
      return jsonResponse(records.find((item) => item.adjustmentId === id));
    }
    if (/\/close-adjustments$/.test(path)) {
      if (request.method === 'GET') return jsonResponse({ items: records });
      const body = (await request.clone().json()) as Record<string, unknown>;
      adjustmentPosts.push({
        key: request.headers.get('Idempotency-Key'),
        ifMatch: request.headers.get('If-Match'),
        body,
      });
      if (adjustReject !== null) {
        const reject = adjustReject;
        adjustReject = null;
        return jsonResponse(reject.body, { status: reject.status });
      }
      if (body.kind === 'FILL' && balances.length === 0 && body.stockUnconfirmed !== true)
        return jsonResponse(
          {
            code: 'STOCK_UNCONFIRMED',
            message: '재고가 확인되지 않습니다(서버)',
            meta: { availableQty: 0 },
          },
          { status: 409 },
        );
      const created = without(
        record({
          adjustmentId: 7100 + adjustmentPosts.length,
          kind: body.kind as WorkOrderCloseAdjustment['kind'],
          lotId: Number(body.lotId),
          lotNo: body.kind === 'FILL' ? 'SYN-B-LOT9' : 'SYN-A-LOT2',
          ...(typeof body.qty === 'number' ? { qty: body.qty } : {}),
          ...(typeof body.reason === 'string' ? { reason: body.reason } : {}),
          ...(body.kind === 'FILL' ? { stockPosted: body.stockUnconfirmed !== true } : {}),
        }),
        ...(typeof body.qty === 'number' ? [] : (['qty'] as const)),
        ...(typeof body.reason === 'string' ? [] : (['reason'] as const)),
      );
      records = [...records, created];
      return jsonResponse(created, { status: 201 });
    }
    if (path === '/trace/lots' && url.searchParams.has('lotNo')) {
      const lotNo = url.searchParams.get('lotNo');
      return jsonResponse({
        items:
          lotNo === 'SYN-B-LOT9'
            ? [{ lotId: 49, lotNo: 'SYN-B-LOT9', itemId: 2, lotTypeCode: 'MATERIAL' }]
            : [],
        page: { page: 1, size: 2, total: lotNo === 'SYN-B-LOT9' ? 1 : 0 },
      });
    }
    if (path === '/inventory/balances' && url.searchParams.get('groupBy') === 'LOT')
      return jsonResponse({
        summary: {
          itemCount: 1,
          lotCount: 1,
          onHandQty: 0,
          availableQty: 0,
          blockedQty: 0,
          asOf: '',
        },
        items: stockLots.map((lot) => ({
          groupBy: 'LOT',
          itemId: Number(url.searchParams.get('itemId')),
          lotId: lot.lotId,
          lotNo: lot.lotNo,
          ownershipTypeCode: 'OWN',
          onHandQty: lot.available,
          reservedQty: 0,
          pickedQty: 0,
          blockedQty: 0,
          uomId: 920001,
        })),
        page: { page: 1, size: 20, total: stockLots.length },
      });
    if (path === '/inventory/balances')
      return jsonResponse({
        summary: {
          itemCount: 1,
          lotCount: 1,
          onHandQty: 0,
          availableQty: 0,
          blockedQty: 0,
          asOf: '',
        },
        items: balances.map((balance) => ({
          groupBy: 'LOCATION',
          inventoryBalanceId: balance.id,
          warehouseId: balance.warehouseId,
          itemId: 2,
          lotId: 49,
          ownershipTypeCode: 'OWN',
          onHandQty: balance.available,
          reservedQty: 0,
          pickedQty: 0,
          blockedQty: 0,
          uomId: 920001,
        })),
        page: { page: 1, size: 50, total: balances.length },
      });
    if (path === '/mdm/warehouses')
      return jsonResponse({
        items: [
          { warehouseId: 61, warehouseName: '합성 생산창고' },
          { warehouseId: 62, warehouseName: '합성 자재창고' },
        ],
        page: { page: 1, size: 200, total: 2 },
      });
    if (request.method === 'POST' && path.endsWith(':finalize')) {
      finalizeRequests.push({
        etag: request.headers.get('If-Match'),
        key: request.headers.get('Idempotency-Key'),
        body: await request.clone().json(),
      });
      if (finalizeMode === 'forbidden')
        return jsonResponse(
          { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '권한 없음(합성)' }] },
          { status: 403 },
        );
      finalized = true;
      preview = { ...preview, finalized: true };
      return jsonResponse({ ...workOrder(801, settledStatus), matchedRelationCount: 6 });
    }
    if (/\/production\/work-orders\/\d+\/final-close-preview$/.test(path))
      return jsonResponse(preview);
    if (/\/production\/work-orders\/\d+\/daily-results$/.test(path))
      return jsonResponse({
        uomId: 920001,
        uomCode: 'EA',
        orderQty: 200,
        items: [],
        totals: {
          goodQty: 0,
          defectQty: 0,
          holdQty: 0,
          scrapQty: 0,
          reworkQty: 0,
          resultCount: 0,
          correctedCount: 0,
        },
      });
    if (/^\/production\/work-orders\/\d+$/.test(path)) {
      const id = Number(path.split('/').at(-1));
      return jsonResponse(workOrder(id, id === 801 ? settledStatus : 'IN_PROGRESS'), {
        headers: { ETag: etag },
      });
    }
    if (path === '/production/work-sessions')
      return jsonResponse({
        items: hasOpenSession
          ? [
              {
                workSessionId: 930001,
                workOrderId: 701,
                sessionNo: 1,
                shiftId: 401,
                terminalId: 501,
                versionNo: 1,
                statusCode: 'RUNNING',
                startedAt: '2026-11-27T09:00:00+07:00',
              },
            ]
          : [],
        page: { page: 1, size: 20, total: hasOpenSession ? 1 : 0 },
      });
    if (path === '/trace/lots')
      return jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } });
    if (path === '/mdm/production-lines')
      return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
    if (path === '/mdm/uoms')
      return jsonResponse({
        items: [{ uomId: 920001, uomCode: 'EA', uomName: 'Each', decimalScale: 0, isActive: true }],
        page: { page: 1, size: 20, total: 1 },
      });
    if (path.startsWith('/mdm/items/'))
      return jsonResponse({
        item: {
          itemId: 910001,
          itemCode: 'SYN-ITEM',
          itemName: '합성 품목',
          itemTypeCode: 'PRODUCT',
          baseUomId: 920001,
          lotControlled: true,
          serialControlTypeCode: 'NONE',
          inspectionRequired: false,
          fifoPolicyCode: 'FIFO',
          negativeStockAllowed: false,
          isActive: true,
        },
        editability: { codeEditable: false, reason: 'RECEIVED_FROM_ERP', referenceCount: null },
      });
    throw new Error(`Unexpected request: ${request.method} ${path}`);
  };

  return {
    fetch,
    urls,
    finalizeRequests,
    setCancelled: () => {
      settledStatus = 'CANCELLED';
    },
    setFinalized: (value) => {
      finalized = value;
      preview = { ...preview, finalized: value };
    },
    setFinalizeMode: (mode) => (finalizeMode = mode),
    setPreview: (value) => (preview = value),
    setHasOpenSession: (value) => (hasOpenSession = value),
    adjustmentPosts,
    cancelPosts,
    setRecords: (value) => (records = value),
    setBalances: (value) => (balances = value),
    setStockLots: (value) => (stockLots = value),
    setAdjustReject: (value) => (adjustReject = value),
    setIssuedLots: (value) => (issuedLots = value),
    batchPosts,
    setBatchReject: (value) => (batchReject = value),
  };
};

const withFinal = { ...SYNTHETIC_SESSION, permissions: ['W-02-05', 'W-02-05-FINAL'] };
const withoutFinal = { ...SYNTHETIC_SESSION, permissions: ['W-02-05'] };

const pickSettlement = async (user: ReturnType<typeof userEvent.setup>, label: string) => {
  const group = screen.getByRole('group', { name: t.filter.status });
  const closed = within(group).getByRole('checkbox', { name: '마감' });
  for (const box of within(group).getAllByRole('checkbox')) {
    if ((box as HTMLInputElement).checked !== (box === closed)) await user.click(box);
  }
  await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
  await user.click(screen.getByRole('combobox', { name: t.filter.settlement }));
  await user.click(await screen.findByRole('option', { name: label }));
};

const openNotFinalized = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
  await pickSettlement(user, f.chips.notFinalized);
  await user.click(screen.getByRole('button', { name: t.filter.search }));
  await user.click(await screen.findByRole('button', { name: 'SYN-WO-801 선택' }));
  return screen.findByRole('region', { name: f.pane });
};

const openCancelled = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
  const group = screen.getByRole('group', { name: t.filter.status });
  const cancelled = within(group).getByRole('checkbox', { name: '취소' });
  for (const box of within(group).getAllByRole('checkbox')) {
    if ((box as HTMLInputElement).checked !== (box === cancelled)) await user.click(box);
  }
  await user.click(screen.getByRole('button', { name: t.filter.search }));
  await user.click(await screen.findByRole('button', { name: 'SYN-WO-801 선택' }));
  return screen.findByRole('region', { name: f.pane });
};

const render = (api: Api, session = withFinal) =>
  renderWithProviders(<WorkOrderCloseCandidateScreen />, {
    withSessionProvider: true,
    fetch: api.fetch,
    session,
  });

const planPreview = (): WorkOrderFinalClosePreview =>
  previewOf({
    adjustmentPlan: {
      fills: [
        {
          itemId: material().itemId,
          lotId: 2101,
          lotNo: 'SYN-PLAN-F1',
          qty: 6,
          availableQty: 6,
          stockUnconfirmed: false,
        },
        {
          itemId: material().itemId,
          lotId: 2101,
          lotNo: 'SYN-PLAN-F1',
          qty: 4,
          availableQty: 6,
          stockUnconfirmed: true,
        },
      ],
      inputConfirms: [
        {
          itemId: materialB().itemId,
          lotId: 2102,
          lotNo: 'SYN-PLAN-C1',
          reason: '최종 마감 일괄 확인',
        },
      ],
      leftovers: [{ itemId: materialB().itemId, surplusQty: 3, lotCount: 2 }],
    },
  });

describe('W-02-05 최종 마감 조정안', () => {
  it('채움·투입 확인 제안을 고를 수 있게 보이고, 재고 미확인 줄은 처음에 고르지 않으며, 남음은 표시만 한다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(planPreview());
    render(api);
    const pane = await openNotFinalized(user);
    const plan = await within(pane).findByRole('region', { name: f.plan.title });
    const fillRows = within(plan).getAllByRole('checkbox', {
      name: f.plan.checkRow(f.plan.kinds.FILL, 'SYN-PLAN-F1'),
    });
    expect(fillRows.map((box) => (box as HTMLInputElement).checked)).toEqual([true, false]);
    expect(
      within(plan).getByRole('checkbox', {
        name: f.plan.checkRow(f.plan.kinds.INPUT_CONFIRM, 'SYN-PLAN-C1'),
      }),
    ).toBeChecked();
    expect(within(plan).getByText(f.plan.stockUnconfirmed)).toBeVisible();
    expect(within(plan).getByText(f.plan.leftover(materialB().itemCode, '3', 2))).toBeVisible();
    expect(
      within(plan).getByRole('button', { name: `${f.plan.apply} ${f.plan.applyCount(2)}` }),
    ).toBeEnabled();
  });

  it('[조정안 적용]은 고른 줄을 채움 먼저 한 번에 보내고, 재고 미확인 줄을 고르면 stockUnconfirmed 를 함께 보낸다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(planPreview());
    render(api);
    const pane = await openNotFinalized(user);
    const plan = await within(pane).findByRole('region', { name: f.plan.title });
    const fillRows = within(plan).getAllByRole('checkbox', {
      name: f.plan.checkRow(f.plan.kinds.FILL, 'SYN-PLAN-F1'),
    });
    await user.click(fillRows[1] as HTMLElement);
    await user.click(
      within(plan).getByRole('button', { name: `${f.plan.apply} ${f.plan.applyCount(3)}` }),
    );
    await waitFor(() => expect(api.batchPosts).toHaveLength(1));
    expect(api.batchPosts[0]?.key).toBeTruthy();
    expect(api.batchPosts[0]?.body.items).toEqual([
      { kind: 'FILL', lotId: 2101, qty: 6 },
      { kind: 'FILL', lotId: 2101, qty: 4, stockUnconfirmed: true },
      { kind: 'INPUT_CONFIRM', lotId: 2102, reason: '최종 마감 일괄 확인' },
    ]);
    expect(await screen.findByText(f.plan.applied(3))).toBeVisible();
  });

  it('실패하면 몇 번째 줄의 어느 LOT 인지 서버 문구와 함께 알린다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(planPreview());
    api.setBatchReject({
      status: 409,
      body: {
        code: 'ALREADY_CONFIRMED',
        message: '이미 투입 확인된 LOT 입니다(서버)',
        meta: { itemIndex: 1 },
      },
    });
    render(api);
    const pane = await openNotFinalized(user);
    const plan = await within(pane).findByRole('region', { name: f.plan.title });
    await user.click(
      within(plan).getByRole('button', { name: `${f.plan.apply} ${f.plan.applyCount(2)}` }),
    );
    expect(
      await within(plan).findByText(
        f.plan.failedRow(
          2,
          f.plan.kinds.INPUT_CONFIRM,
          'SYN-PLAN-C1',
          '이미 투입 확인된 LOT 입니다(서버)',
        ),
      ),
    ).toBeVisible();
  });

  it('조정안이 비어 있으면 칸을 보이지 않는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    const pane = await openNotFinalized(user);
    await within(pane).findByRole('region', { name: f.records.title });
    expect(within(pane).queryByRole('region', { name: f.plan.title })).toBeNull();
  });
});

describe('W-02-05 최종 마감 화면 — 017 흐름', () => {
  it('017-US4-5 처음 조건은 진행·중단·마감(자재 정산 전), 마감만 체크하면 조회는 CLOSED + finalized=false, 목록 제목·칩', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
    const first = api.urls.find((url) => url.pathname === '/production/work-orders');
    expect(first?.searchParams.get('statusCode')).toBe('IN_PROGRESS,SUSPENDED,CLOSED');
    expect(first?.searchParams.get('finalized')).toBe('false');
    expect(
      screen.getByRole('button', {
        name: messages.common.filterMore.remove(t.filter.chipSettlement(t.filter.notFinalized)),
      }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    expect(screen.getByRole('combobox', { name: t.filter.settlement })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: messages.common.filterMore.close }));
    await pickSettlement(user, f.chips.notFinalized);
    await user.click(screen.getByRole('button', { name: t.filter.search }));
    await waitFor(() => {
      const last = api.urls.filter((url) => url.pathname === '/production/work-orders').at(-1);
      expect(last?.searchParams.get('statusCode')).toBe('CLOSED');
      expect(last?.searchParams.get('finalized')).toBe('false');
      expect(last?.searchParams.has('consumptionMismatch')).toBe(false);
      expect(last?.searchParams.has('completionJudgmentCode')).toBe(false);
    });
    const list = await screen.findByRole('region', { name: t.notFinalizedCandidateList.pane });
    expect(await within(list).findByText(t.candidateList.finalizeChips.notFinalized)).toBeVisible();
  });

  it('017-US4-3 확인 대화 → :finalize(If-Match · Idempotency-Key) → 「최종 마감됨」', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(matchedPreview());
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await screen.findByRole('button', { name: f.action }));
    const dialog = await screen.findByRole('dialog', { name: 'SYN-WO-801 자재 정산을 할까요?' });
    expect(within(dialog).getByText(f.lead)).toBeVisible();
    expect(
      await within(dialog).findByText(
        '출고 순서로 자재 LOT 4개를 생산 LOT SYN-P1·SYN-P2에 연결합니다.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: f.dialog.confirm }));
    await waitFor(() => expect(api.finalizeRequests).toHaveLength(1));
    expect(api.finalizeRequests[0]).toMatchObject({ etag, body: {} });
    expect(api.finalizeRequests[0]?.key).toBeTruthy();
    const done = await screen.findByRole('region', { name: f.pane });
    expect(await within(done).findByText(f.chips.finalized)).toBeVisible();
    expect(within(done).getByText('합성 관리자')).toBeVisible();
    expect(within(done).getByText(f.done.byMethod.MANUAL)).toBeVisible();
    expect(screen.queryByRole('button', { name: f.action })).not.toBeInTheDocument();
  });

  it('안 D(2026-12-10) 마감 전 상세에는 작업지시 마감 단추 하나만, 열린 세션이면 막힌다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setHasOpenSession(true);
    render(api);
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    await screen.findByRole('button', { name: t.status.sessions.recheck });
    expect(screen.getByRole('button', { name: t.confirm.confirm })).toBeDisabled();
    expect(screen.queryByRole('button', { name: f.action })).not.toBeInTheDocument();
  });
});

describe('W-02-05 최종 마감 — 소모 대조(020)', () => {
  it('안 D(2026-12-10) 진행 W/O 는 대조가 막혀도 대조표 · 막힘 줄 없이 작업지시 마감만 된다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview({ ...previewOf(), closed: false });
    render(api);
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: t.confirm.confirm })).toBeEnabled(),
    );
    expect(screen.queryByText(f.reconcileBlockers.mismatchTitle)).not.toBeInTheDocument();
    expect(screen.queryByText('잔량 20')).not.toBeInTheDocument();
  });

  it('US1-2 US1-3 US2-1 대조표 8칸 · 차이 칩 · 남는 품목은 펼쳐 LOT 표(나중 LOT 위) · 막힘 배너 · 단추 막힘', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    const pane = await openNotFinalized(user);
    expect(await within(pane).findByText('SYN-A')).toBeVisible();
    const { transferredIn, transferredOut, ...baseColumns } = f.columns;
    for (const column of Object.values(baseColumns))
      expect(within(pane).getAllByRole('columnheader', { name: column }).length).toBeGreaterThan(0);
    expect(within(pane).queryByRole('columnheader', { name: transferredIn })).toBeNull();
    expect(within(pane).queryByRole('columnheader', { name: transferredOut })).toBeNull();
    expect(within(pane).getByText('잔량 20')).toBeVisible();
    expect(within(pane).getByText('부족 10')).toBeVisible();
    const lots = within(pane).getByRole('table', { name: f.toggle.expand('SYN-A') });
    const lotNos = within(lots)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[0]?.textContent);
    expect(lotNos).toEqual(['SYN-A-LOT2', 'SYN-A-LOT1']);
    expect(within(lots).queryByRole('columnheader', { name: f.lotColumns.input })).toBeNull();
    expect(within(pane).queryByRole('table', { name: f.toggle.expand('SYN-B') })).toBeNull();
    expect(within(pane).getByText(f.reconcileBlockers.mismatchTitle)).toBeVisible();
    expect(screen.getByText('수량을 맞추지 않으면 12-03 자동 정산에서 제외됩니다.')).toBeVisible();
    expect(screen.getByRole('button', { name: f.action })).toBeDisabled();
    await user.click(within(pane).getByRole('button', { name: f.toggle.expand('SYN-B') }));
    expect(within(pane).getByRole('table', { name: f.toggle.expand('SYN-B') })).toBeVisible();
  });

  it('정한 것 ① 줄 단추 — 남는 LOT 줄에 「현장 반납」「사용 후 폐기」, 모자라는 품목 줄에 「채움 10」만', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    const pane = await openNotFinalized(user);
    await within(pane).findByText('SYN-A');
    expect(within(pane).getByRole('button', { name: 'SYN-A-LOT2 현장 반납' })).toBeVisible();
    expect(within(pane).getByRole('button', { name: 'SYN-A-LOT1 사용 후 폐기' })).toBeVisible();
    expect(within(pane).getByRole('button', { name: 'SYN-B 채움 10' })).toBeVisible();
    expect(within(pane).queryByRole('button', { name: /SYN-A 채움/ })).toBeNull();
    expect(within(pane).queryByRole('button', { name: /투입 확인$/ })).toBeNull();
  });

  it('US2-2 현장 반납 등록 — 가능 양 안내, 멱등 키만(If-Match 없음), 등록 뒤 미리보기·기록 다시 읽기', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-A-LOT2 현장 반납' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.fieldReturn.title });
    expect(within(dialog).getByText('100 EA (출고 100 − 반납 0 − 폐기 0)')).toBeVisible();
    expect(within(dialog).getByText(f.adjust.fieldReturn.hint)).toBeVisible();
    const reads = () =>
      api.urls.filter((url) => url.pathname.endsWith('/close-adjustments')).length;
    const before = reads();
    await user.type(within(dialog).getByRole('textbox', { name: /반납 수량/ }), '15');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    await waitFor(() => expect(api.adjustmentPosts).toHaveLength(1));
    expect(api.adjustmentPosts[0]?.body).toEqual({ kind: 'FIELD_RETURN', lotId: 32, qty: 15 });
    expect(api.adjustmentPosts[0]?.key).toBeTruthy();
    expect(api.adjustmentPosts[0]?.ifMatch).toBeNull();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
  });

  it('US2-5 출고보다 많이 반납하면 칸 아래 「가능 n」, 등록 단추가 막힌다 · 서버 409 문구는 그대로', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-A-LOT2 현장 반납' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.fieldReturn.title });
    const input = within(dialog).getByRole('textbox', { name: /반납 수량/ });
    await user.type(input, '120');
    expect(
      within(dialog).getAllByText('이 W/O 로 나간 양보다 많이 반납·폐기할 수 없습니다 (가능 100)')
        .length,
    ).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: f.adjust.submit })).toBeDisabled();
    await user.clear(input);
    await user.type(input, '15');
    api.setAdjustReject({
      status: 409,
      body: {
        code: 'QTY_EXCEEDED',
        message: '이 W/O 로 나간 양보다 많이 반납·폐기할 수 없습니다 (가능 10)',
      },
    });
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    expect(
      await within(dialog).findByText(
        '이 W/O 로 나간 양보다 많이 반납·폐기할 수 없습니다 (가능 10)',
      ),
    ).toBeVisible();
  });

  it('반제품 되돌림 — issued-lots 의 되돌릴 수 있는 양 · 기본 도착지로 열고, 고른 도착지를 보낸다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(
      previewOf({
        materials: [material(), materialB(), semiMaterial()],
        lots: [...lotsS2(), semiLot()],
      }),
    );
    api.setIssuedLots([
      ...lotsS2(),
      semiLot({
        leftoverQty: 3,
        productionLotReturnableQty: 13,
        returnDestinationDefault: 'WAREHOUSE',
        returnWarehouse: { warehouseId: 20, warehouseCode: 'WH20', warehouseName: '합성 제품창고' },
      }),
    ]);
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-S-LOT1 되돌림' }));
    expect(within(pane).queryByRole('button', { name: 'SYN-S-LOT1 현장 반납' })).toBeNull();
    expect(within(pane).queryByRole('button', { name: 'SYN-S-LOT1 사용 후 폐기' })).toBeNull();
    const dialog = await screen.findByRole('dialog', { name: f.adjust.lotReturn.title });
    await waitFor(() =>
      expect(within(dialog).getByRole('textbox', { name: /되돌림 수량/ })).toHaveValue('3'),
    );
    expect(within(dialog).getByText('13 EA')).toBeVisible();
    expect(
      within(dialog).getByRole('radio', { name: f.adjust.lotReturn.warehouse('합성 제품창고') }),
    ).toBeChecked();
    await user.click(within(dialog).getByRole('radio', { name: f.adjust.lotReturn.inProcess }));
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    await waitFor(() => expect(api.adjustmentPosts).toHaveLength(1));
    expect(api.adjustmentPosts[0]?.body).toEqual({
      kind: 'PRODUCTION_LOT_RETURN',
      lotId: 91,
      qty: 3,
      destination: 'IN_PROCESS',
    });
  });

  it('반제품 되돌림 — 원래 창고가 없으면 재공창고로만, 되돌릴 수 있는 양을 넘으면 막는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(
      previewOf({
        materials: [material(), materialB(), semiMaterial()],
        lots: [...lotsS2(), semiLot()],
      }),
    );
    api.setIssuedLots([
      ...lotsS2(),
      semiLot({
        leftoverQty: 3,
        productionLotReturnableQty: 2,
        returnDestinationDefault: 'IN_PROCESS',
      }),
    ]);
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-S-LOT1 되돌림' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.lotReturn.title });
    expect(await within(dialog).findByText(f.adjust.lotReturn.inProcessOnly)).toBeVisible();
    expect(within(dialog).queryByRole('radio')).toBeNull();
    const input = within(dialog).getByRole('textbox', { name: /되돌림 수량/ });
    expect(input).toHaveValue('2');
    await user.clear(input);
    await user.type(input, '3');
    expect(within(dialog).getAllByText(f.adjust.lotReturn.over('2')).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: f.adjust.submit })).toBeDisabled();
    await user.clear(input);
    await user.type(input, '2');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    await waitFor(() => expect(api.adjustmentPosts).toHaveLength(1));
    expect(api.adjustmentPosts[0]?.body).toMatchObject({ destination: 'IN_PROCESS', qty: 2 });
  });

  it('US2-3 US2-4 사용 후 폐기 — 사유가 비면 등록이 막히고, 사유를 쓰면 함께 보낸다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-A-LOT2 사용 후 폐기' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.scrap.title });
    expect(within(dialog).getByText(f.adjust.scrap.ledgerNote)).toBeVisible();
    await user.type(within(dialog).getByRole('textbox', { name: /폐기 수량/ }), '5');
    expect(within(dialog).getByRole('button', { name: f.adjust.submit })).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /사유/ }), '   ');
    expect(within(dialog).getByRole('button', { name: f.adjust.submit })).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /사유/ }), '공정 중 오염');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    await waitFor(() => expect(api.adjustmentPosts).toHaveLength(1));
    expect(api.adjustmentPosts[0]?.body).toEqual({
      kind: 'SCRAP',
      lotId: 32,
      qty: 5,
      reason: '공정 중 오염',
    });
  });

  it('US3-2 채움 — LOT 확인 뒤 잔액 행이 여럿이면 줄일 곳을 고르고 balanceId 를 싣는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setBalances([
      { id: 81, warehouseId: 61, available: 24 },
      { id: 82, warehouseId: 62, available: 6 },
    ]);
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-B 채움 10' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.fill.title });
    expect(within(dialog).getByText('SYN-B 합성 자재 B · 부족 10 EA')).toBeVisible();
    await user.type(within(dialog).getByRole('textbox', { name: /자재 LOT/ }), 'SYN-B-LOT9');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.fill.lotFind }));
    await user.click(await within(dialog).findByRole('radio', { name: '합성 자재창고 가용 6 EA' }));
    await user.type(within(dialog).getByRole('textbox', { name: /채움 수량/ }), '6');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    await waitFor(() => expect(api.adjustmentPosts).toHaveLength(1));
    expect(api.adjustmentPosts[0]?.body).toEqual({
      kind: 'FILL',
      lotId: 49,
      qty: 6,
      balanceId: 82,
    });
  });

  it('채움 — 같은 품목 재고 LOT 을 고르면 LOT 번호가 채워지고 그 LOT 의 줄일 곳이 나온다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setStockLots([
      { lotId: 49, lotNo: 'SYN-B-LOT9', available: 30 },
      { lotId: 48, lotNo: 'SYN-B-LOT8', available: 0 },
    ]);
    api.setBalances([{ id: 81, warehouseId: 61, available: 24 }]);
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-B 채움 10' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.fill.title });
    const lots = await within(dialog).findByRole('radiogroup', { name: f.adjust.fill.stockLots });
    expect(within(lots).getAllByRole('radio')).toHaveLength(1);

    await user.click(within(lots).getByRole('radio', { name: 'SYN-B-LOT9 가용 30 EA' }));

    expect(within(dialog).getByRole('textbox', { name: /자재 LOT/ })).toHaveValue('SYN-B-LOT9');
    expect(await within(dialog).findByText(/가용 24 EA/)).toBeVisible();
  });

  it('채움 — 쓸 수 있는 같은 품목 재고 LOT 이 없으면 그렇다고 알린다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-B 채움 10' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.fill.title });
    expect(await within(dialog).findByText(f.adjust.fill.noStockLots)).toBeVisible();
  });

  it('US3-3 FR-012 재고 없음 409 STOCK_UNCONFIRMED → 「실제 재고가 확인되지 않습니다…」 → [등록] 이면 stockUnconfirmed=true 로 다시', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-B 채움 10' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.fill.title });
    await user.type(within(dialog).getByRole('textbox', { name: /자재 LOT/ }), 'SYN-B-LOT9');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.fill.lotFind }));
    expect(await within(dialog).findByText(f.adjust.fill.noBalance)).toBeVisible();
    await user.type(within(dialog).getByRole('textbox', { name: /채움 수량/ }), '4');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    const ask = await screen.findByRole('alertdialog', { name: f.adjust.stockConfirm.title });
    expect(
      within(ask).getByText('실제 재고가 확인되지 않습니다. 그래도 등록하시겠습니까?'),
    ).toBeVisible();
    await user.click(within(ask).getByRole('button', { name: f.adjust.stockConfirm.cancel }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(api.adjustmentPosts).toHaveLength(1);
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    const again = await screen.findByRole('alertdialog', { name: f.adjust.stockConfirm.title });
    await user.click(within(again).getByRole('button', { name: f.adjust.stockConfirm.confirm }));
    await waitFor(() => expect(api.adjustmentPosts).toHaveLength(3));
    expect(api.adjustmentPosts[2]?.body).toEqual({
      kind: 'FILL',
      lotId: 49,
      qty: 4,
      stockUnconfirmed: true,
    });
    expect(api.adjustmentPosts[2]?.key).not.toBe(api.adjustmentPosts[1]?.key);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('US3-1 채움 수량이 모자란 양을 넘으면 저장 전에 막고 「모자란 양(n)보다 많이 채울 수 없습니다」', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setBalances([{ id: 81, warehouseId: 61, available: 24 }]);
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-B 채움 10' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.fill.title });
    await user.type(within(dialog).getByRole('textbox', { name: /자재 LOT/ }), 'SYN-B-LOT9');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.fill.lotFind }));
    await within(dialog).findByText(/가용 24 EA/);
    const qty = within(dialog).getByRole('textbox', { name: /채움 수량/ });
    await user.type(qty, '12');
    expect(within(dialog).getAllByText(f.adjust.fill.over('10')).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('button', { name: f.adjust.submit })).toBeDisabled();
    await user.clear(qty);
    await user.type(qty, '10');
    expect(within(dialog).queryByText(f.adjust.fill.over('10'))).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    await waitFor(() => expect(api.adjustmentPosts).toHaveLength(1));
    expect(api.adjustmentPosts[0]?.body).toEqual({ kind: 'FILL', lotId: 49, qty: 10 });
  });

  it.each([
    [
      '그사이 다른 사람이 채움(409 QTY_EXCEEDED)',
      409,
      {
        code: 'QTY_EXCEEDED',
        message: '모자란 양보다 많이 채울 수 없습니다 (가능 4)',
        meta: { availableQty: 4 },
      },
      '모자란 양보다 많이 채울 수 없습니다 (가능 4)',
    ],
    [
      '불량·보류 LOT(400 STATE_LOCKED · lotId)',
      400,
      {
        errors: [
          {
            scope: 'field',
            field: 'lotId',
            code: 'STATE_LOCKED',
            message: '불량·보류·검사 대기 중인 LOT 으로는 채울 수 없습니다. 정상 LOT 을 고르세요.',
          },
        ],
      },
      '불량·보류·검사 대기 중인 LOT 으로는 채울 수 없습니다. 정상 LOT 을 고르세요.',
    ],
  ])('US3-1 채움 거절 — %s 이면 서버 문구를 그대로 보인다', async (_, status, body, text) => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setBalances([{ id: 81, warehouseId: 61, available: 24 }]);
    api.setAdjustReject({ status, body });
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-B 채움 10' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.fill.title });
    await user.type(within(dialog).getByRole('textbox', { name: /자재 LOT/ }), 'SYN-B-LOT9');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.fill.lotFind }));
    await within(dialog).findByText(/가용 24 EA/);
    await user.type(within(dialog).getByRole('textbox', { name: /채움 수량/ }), '6');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    expect(await within(dialog).findByText(text)).toBeVisible();
    expect(screen.getByRole('dialog', { name: f.adjust.fill.title })).toBeInTheDocument();
  });

  it('US3-1 채움 LOT 번호가 없으면 「그 번호의 LOT 이 없습니다.」, 등록 막힘', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    const pane = await openNotFinalized(user);
    await user.click(await within(pane).findByRole('button', { name: 'SYN-B 채움 10' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.fill.title });
    await user.type(within(dialog).getByRole('textbox', { name: /자재 LOT/ }), 'SYN-NONE');
    await user.click(within(dialog).getByRole('button', { name: f.adjust.fill.lotFind }));
    expect(await within(dialog).findByText(f.adjust.fill.lotNotFound)).toBeVisible();
    await user.type(within(dialog).getByRole('textbox', { name: /채움 수량/ }), '4');
    expect(within(dialog).getByRole('button', { name: f.adjust.submit })).toBeDisabled();
  });

  it('US6-5 US6-6 투입 스캔 공정 — 「투입」 칸 · 「확인 안 됨」 · 투입 확인(사유) 등록, 막힘 배너에 LOT 번호', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(
      previewOf({
        materialInputScan: true,
        blockers: ['INPUT_UNCONFIRMED'],
        materials: [material({ actualQty: 200, issuedQty: 200, diffQty: 0, judgement: 'MATCH' })],
        lots: [
          lot({ inputRequired: true, inputState: 'SCANNED' }),
          lot({
            lotId: 32,
            lotNo: 'SYN-A-LOT2',
            issuedQty: 80,
            remainingQty: 80,
            inputRequired: true,
            inputState: 'NONE',
            lastIssuedAt: '2026-11-30T09:00:00+07:00',
          }),
        ],
      }),
    );
    render(api);
    const pane = await openNotFinalized(user);
    expect(await within(pane).findByText(f.chips.scanProcess)).toBeVisible();
    expect(f.chips.scanProcess).toBe('자재 투입 스캔 공정');
    expect(vi.workOrderClose.finalClose.chips.scanProcess).toBe('Công đoạn quét nạp vật tư');
    const lots = within(pane).getByRole('table', { name: f.toggle.expand('SYN-A') });
    expect(within(lots).getByRole('columnheader', { name: f.lotColumns.input })).toBeVisible();
    expect(within(lots).getByText(f.inputStates.NONE)).toBeVisible();
    expect(within(lots).getByText(f.inputStates.SCANNED)).toBeVisible();
    expect(
      within(pane).getByText(
        /사용하지 않은 LOT 은 반납하거나 폐기하고, 사용한 LOT 은 투입 확인해 주세요\. \(SYN-A-LOT2\)/,
      ),
    ).toBeVisible();
    expect(within(pane).queryByRole('button', { name: 'SYN-A-LOT1 투입 확인' })).toBeNull();
    await user.click(within(pane).getByRole('button', { name: 'SYN-A-LOT2 투입 확인' }));
    const dialog = await screen.findByRole('dialog', { name: f.adjust.inputConfirm.title });
    expect(within(dialog).getByText('80 EA · 투입 스캔 없음')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: f.adjust.submit })).toBeDisabled();
    await user.type(
      within(dialog).getByRole('textbox', { name: /사유/ }),
      '스캔 누락 — 현장 확인함',
    );
    await user.click(within(dialog).getByRole('button', { name: f.adjust.submit }));
    await waitFor(() => expect(api.adjustmentPosts).toHaveLength(1));
    expect(api.adjustmentPosts[0]?.body).toEqual({
      kind: 'INPUT_CONFIRM',
      lotId: 32,
      reason: '스캔 누락 — 현장 확인함',
    });
  });

  it('조정 기록 — 사유 코드로 등록한 폐기는 사유 이름을 앞에, 자유 입력 사유가 있으면 함께', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(matchedPreview());
    api.setRecords([
      without(
        record({
          adjustmentId: 7006,
          lotNo: 'SYN-A-LOT3',
          reasonCode: 'CONTAMINATED',
          reasonName: '합성 오염',
          terminalKindCode: 'POP',
          terminalCode: 'SYN-POP-A',
          workerName: '합성 현장',
        }),
        'reason',
      ),
      record({
        adjustmentId: 7007,
        lotNo: 'SYN-A-LOT4',
        reasonCode: 'ETC',
        reasonName: '합성 기타',
        reason: '바닥에 쏟음',
      }),
    ]);
    render(api);
    const pane = await openNotFinalized(user);
    const records = await within(pane).findByRole('region', { name: f.records.title });
    expect(await within(records).findByText('합성 오염 · POP SYN-POP-A · 합성 현장')).toBeVisible();
    expect(within(records).getByText('합성 기타 · 바닥에 쏟음')).toBeVisible();
  });

  it('US2-6 US3-6 조정 기록 — 종류·LOT·수량·사유/재고·등록, 취소됨 칩, 채움 취소 대화는 재고 되돌림을 말한다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(matchedPreview());
    api.setRecords([
      without(
        record({
          adjustmentId: 7001,
          kind: 'FIELD_RETURN',
          qty: 15,
          terminalKindCode: 'POP',
          terminalCode: 'SYN-POP-A',
          workerName: '합성 현장',
        }),
        'reason',
        'createdByName',
      ),
      record({ adjustmentId: 7002 }),
      without(
        record({
          adjustmentId: 7003,
          kind: 'FILL',
          lotNo: 'SYN-B-LOT5',
          qty: 6,
          stockPosted: true,
          stockLocationName: '합성 생산창고 A-01',
        }),
        'reason',
      ),
      without(
        record({
          adjustmentId: 7004,
          kind: 'FILL',
          lotNo: 'SYN-B-LOT9',
          qty: 4,
          stockPosted: false,
        }),
        'reason',
      ),
      record({
        adjustmentId: 7005,
        lotNo: 'SYN-A-LOT1',
        reason: '입력 실수',
        cancelledAt: '2026-11-30T16:09:00+07:00',
      }),
    ]);
    render(api);
    const pane = await openNotFinalized(user);
    const records = await within(pane).findByRole('region', { name: f.records.title });
    expect(await within(records).findByText('POP SYN-POP-A · 합성 현장')).toBeVisible();
    expect(within(records).getByText('공정 중 오염')).toBeVisible();
    expect(within(records).getByText('재고 차감 · 합성 생산창고 A-01')).toBeVisible();
    expect(within(records).getByText(f.records.stockUnconfirmed)).toBeVisible();
    expect(within(records).getByText(f.records.cancelled)).toBeVisible();
    expect(within(records).getByText('5건')).toBeVisible();
    expect(screen.getByRole('button', { name: f.action })).toBeEnabled();
    await user.click(within(records).getByRole('button', { name: 'SYN-B-LOT5 채움 기록 취소' }));
    const ask = await screen.findByRole('alertdialog', { name: '채움 기록을 취소할까요?' });
    expect(
      within(ask).getByText('차감한 재고 6 EA만큼 되돌립니다. 원래 업무일로 기록됩니다.'),
    ).toBeVisible();
    await user.click(within(ask).getByRole('button', { name: f.adjust.cancelRecord.confirm }));
    await waitFor(() => expect(api.cancelPosts).toEqual(['7003']));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(await within(records).findAllByText(f.records.cancelled)).toHaveLength(2);
  });

  it('이관 — 이관이 있는 작업지시는 대조표 · LOT 표에 「이관 받음 · 이관 보냄」 칸, 조정 기록에 이관한 줄 · 이관 받은 줄, 이관 받은 줄 취소는 보낸 작업지시로', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(
      previewOf({
        blockers: [],
        materials: [
          material({
            transferredOutQty: 20,
            actualQty: 200,
            diffQty: 0,
            judgement: 'MATCH',
          }),
          materialB({
            transferredInQty: 10,
            actualQty: 100,
            diffQty: 0,
            judgement: 'MATCH',
          }),
        ],
        lots: [
          lot({ lotId: 32, lotNo: 'SYN-A-LOT2', transferredOutQty: 20, remainingQty: 100 }),
          lot({
            lotId: 41,
            lotNo: 'SYN-B-LOT7',
            itemId: 2,
            itemCode: 'SYN-B',
            itemName: '합성 자재 B',
            issuedQty: 0,
            transferredInQty: 10,
            remainingQty: 10,
          }),
        ],
      }),
    );
    api.setRecords([
      without(
        record({
          adjustmentId: 7101,
          kind: 'TRANSFER',
          qty: 20,
          workOrderNo: 'SYN-WO-801',
          toWorkOrderId: 802,
          toWorkOrderNo: 'SYN-WO-802',
          terminalKindCode: 'POP',
          terminalCode: 'SYN-POP-A',
          workerName: '합성 현장',
        }),
        'reason',
        'createdByName',
      ),
      without(
        record({
          adjustmentId: 7102,
          kind: 'TRANSFER',
          workOrderId: 800,
          workOrderNo: 'SYN-WO-800',
          toWorkOrderId: 801,
          toWorkOrderNo: 'SYN-WO-801',
          lotId: 41,
          lotNo: 'SYN-B-LOT7',
          itemId: 2,
          itemCode: 'SYN-B',
          itemName: '합성 자재 B',
          qty: 10,
        }),
        'reason',
      ),
    ]);
    render(api);
    const pane = await openNotFinalized(user);
    expect(await within(pane).findByText('SYN-A')).toBeVisible();
    for (const column of [f.columns.transferredIn, f.columns.transferredOut])
      expect(within(pane).getAllByRole('columnheader', { name: column }).length).toBeGreaterThan(0);

    const records = await within(pane).findByRole('region', { name: f.records.title });
    const sent = (await within(records).findByText('SYN-A-LOT2')).closest('tr') as HTMLElement;
    expect(within(sent).getByText(f.records.kinds.TRANSFER)).toBeVisible();
    expect(within(sent).getByText('받은 작업지시 SYN-WO-802')).toBeVisible();
    const received = within(records).getByText('SYN-B-LOT7').closest('tr') as HTMLElement;
    expect(within(received).getByText(f.records.kindReceived)).toBeVisible();
    expect(within(received).getByText('보낸 작업지시 SYN-WO-800')).toBeVisible();

    await user.click(
      within(received).getByRole('button', { name: 'SYN-B-LOT7 이관 받음 기록 취소' }),
    );
    const ask = await screen.findByRole('alertdialog');
    await user.click(within(ask).getByRole('button', { name: f.adjust.cancelRecord.confirm }));
    await waitFor(() => expect(api.cancelPosts).toEqual(['7102']));
    expect(
      api.urls.some((url) =>
        url.pathname.endsWith('/work-orders/800/close-adjustments/7102:cancel'),
      ),
    ).toBe(true);
  });

  it('FR-026 W-02-05-FINAL 이 없으면 표·기록은 보이고 등록·취소·자재 정산 단추가 없다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setRecords([record()]);
    render(api, withoutFinal);
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-701 선택' }));
    await screen.findByRole('button', { name: t.confirm.confirm });
    await pickSettlement(user, f.chips.notFinalized);
    await user.click(screen.getByRole('button', { name: t.filter.search }));
    await user.click(await screen.findByRole('button', { name: 'SYN-WO-801 선택' }));
    const pane = await screen.findByRole('region', { name: f.pane });
    expect(await within(pane).findByText('SYN-A')).toBeVisible();
    expect(await within(pane).findByText('공정 중 오염')).toBeVisible();
    expect(screen.getByText(f.noPermission)).toBeVisible();
    expect(screen.queryByRole('button', { name: f.action })).not.toBeInTheDocument();
    expect(
      within(pane).queryByRole('button', { name: /현장 반납|사용 후 폐기|채움|투입 확인/ }),
    ).toBeNull();
    expect(within(pane).queryByRole('button', { name: /기록 취소/ })).toBeNull();
  });

  it('FR-017a 020 전 배포 W/O — 「대조 안 함」 칩과 까닭 한 줄, 등록 단추·대조 막힘 없이 최종 마감 가능', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(previewOf({ reconcileTarget: false, blockers: [] }));
    render(api);
    const pane = await openNotFinalized(user);
    expect(await within(pane).findByText(f.notTarget.legacy)).toBeVisible();
    expect(within(pane).getByText(f.chips.notReconciled)).toBeVisible();
    expect(within(pane).queryByText(f.reconcileBlockers.mismatchTitle)).toBeNull();
    expect(within(pane).queryByRole('button', { name: 'SYN-B 채움 10' })).toBeNull();
    expect(screen.getByRole('button', { name: f.action })).toBeEnabled();
  });

  it('US1-6 반제품 줄은 칸을 합쳐 「반제품 · 대조 안 함」, 환산 불가 줄은 기대 소모 「—」와 빨간 칩', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(
      previewOf({
        materials: [
          material({
            itemId: 9,
            itemCode: 'SYN-S',
            itemName: '합성 반제품',
            judgement: 'NOT_RECONCILED',
          }),
          material({
            itemId: 4,
            itemCode: 'SYN-D',
            expectedQty: null,
            issuedQty: 4,
            actualQty: 4,
            diffQty: null,
            judgement: 'UOM_UNCONVERTIBLE',
          }),
        ],
        lots: [],
      }),
    );
    render(api);
    const pane = await openNotFinalized(user);
    expect(await within(pane).findByText(f.judgements.NOT_RECONCILED)).toBeVisible();
    const row = within(pane).getByText('SYN-D').closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getAllByText('—')).toHaveLength(2);
    expect(within(row as HTMLElement).getByText(f.judgements.UOM_UNCONVERTIBLE)).toBeVisible();
    expect(
      within(pane).getByText(/품목 SYN-D의 BOM 단위를 재고 단위로 환산할 수 없습니다/),
    ).toBeVisible();
  });

  it('US5-3·US2-6 「최종 마감 대기 · 소모 불일치」 보기 — consumptionMismatch=true 로 묻고 줄마다 까닭 칩(반제품 투입 부족 포함)', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    render(api);
    await screen.findByRole('button', { name: 'SYN-WO-701 선택' });
    await pickSettlement(user, t.filter.consumptionMismatch);
    await user.click(screen.getByRole('button', { name: t.filter.search }));
    await waitFor(() => {
      const last = api.urls.filter((url) => url.pathname === '/production/work-orders').at(-1);
      expect(last?.searchParams.get('statusCode')).toBe('CLOSED');
      expect(last?.searchParams.get('finalized')).toBe('false');
      expect(last?.searchParams.get('consumptionMismatch')).toBe('true');
    });
    const list = await screen.findByRole('region', {
      name: t.consumptionMismatchCandidateList.pane,
    });
    expect(
      await within(list).findByText(t.candidateList.consumptionChips.CONSUMPTION_MISMATCH),
    ).toBeVisible();
    expect(
      within(list).getByText(t.candidateList.consumptionChips.INPUT_UNCONFIRMED),
    ).toBeVisible();
    expect(
      within(list).getByText(t.candidateList.consumptionChips.WIP_INPUT_SHORTAGE),
    ).toBeVisible();
    expect(t.candidateList.consumptionChips.WIP_INPUT_SHORTAGE).toBe('반제품 투입 부족');
    await user.click(within(list).getByRole('button', { name: 'SYN-WO-801 선택' }));
    expect(await screen.findByRole('region', { name: f.pane })).toBeVisible();
  });
});

describe('창고에서 받지 않은 반납', () => {
  const waiting = () => lot({ fieldReturnQty: 20, warehouseReturnQty: 5, remainingQty: 100 });

  it.each([true, false])(
    '대조 대상 여부(%s)와 상관없이 막고 서버가 준 LOT 번호를 알려 준다',
    (reconcileTarget) => {
      const banners = toReconcileBlockerBanners(
        previewOf({
          reconcileTarget,
          blockers: ['RETURN_NOT_RECEIVED'],
          returnNotReceivedLotNos: ['SYN-A-LOT1', 'SYN-A-LOT7'],
          lots: [
            waiting(),
            lot({ lotNo: 'SYN-A-LOT2', fieldReturnQty: 10, warehouseReturnQty: 10 }),
          ],
        }),
      );
      expect(banners).toEqual([
        {
          code: 'RETURN_NOT_RECEIVED',
          title: f.reconcileBlockers.returnTitle,
          lines: [f.reconcileBlockers.returnDetail('SYN-A-LOT1, SYN-A-LOT7')],
        },
      ]);
    },
  );

  it('서버가 LOT 번호 칸을 주지 않으면 출고 LOT 줄에서 받지 않은 LOT 을 찾는다', () => {
    const { returnNotReceivedLotNos: _omitted, ...older } = previewOf({
      blockers: ['RETURN_NOT_RECEIVED'],
      lots: [waiting(), lot({ lotNo: 'SYN-A-LOT2', fieldReturnQty: 10, warehouseReturnQty: 10 })],
    });
    const banners = toReconcileBlockerBanners(older as WorkOrderFinalClosePreview);
    expect(banners[0]?.lines).toEqual([f.reconcileBlockers.returnDetail('SYN-A-LOT1')]);
  });

  it('정산 단추를 누를 수 없고 사유가 보인다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(previewOf({ blockers: ['RETURN_NOT_RECEIVED'], lots: [waiting()] }));
    render(api);
    const pane = await openNotFinalized(user);
    expect(await within(pane).findByText(f.reconcileBlockers.returnTitle)).toBeVisible();
    expect(screen.getByText(f.autoBlockedReturn('12-03'))).toBeVisible();
    expect(screen.getByRole('button', { name: f.action })).toBeDisabled();
  });
});

describe('취소를 기다리는 출고', () => {
  const issueCancelBanner = {
    code: 'ISSUE_CANCEL_PENDING',
    title: f.reconcileBlockers.issueCancelTitle,
    lines: [f.reconcileBlockers.issueCancelDetail('SYN-A-LOT3, SYN-A-LOT4')],
  };

  it.each([true, false])(
    '대조 대상 여부(%s)와 상관없이 다른 사유보다 먼저 알린다',
    (reconcileTarget) => {
      const banners = toReconcileBlockerBanners(
        previewOf({
          reconcileTarget,
          blockers: ['ISSUE_CANCEL_PENDING', 'RETURN_NOT_RECEIVED'],
          issueCancelPendingLotNos: ['SYN-A-LOT3', 'SYN-A-LOT4'],
          returnNotReceivedLotNos: ['SYN-A-LOT1'],
          lots: [lot({ fieldReturnQty: 20, warehouseReturnQty: 5, remainingQty: 100 })],
        }),
      );
      expect(banners.map((banner) => banner.code)).toEqual([
        'ISSUE_CANCEL_PENDING',
        'RETURN_NOT_RECEIVED',
      ]);
      expect(banners[0]).toEqual(issueCancelBanner);
    },
  );

  it('정산 단추를 누를 수 없고 사유와 자동 정산 제외 안내가 보인다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(
      previewOf({ blockers: ['ISSUE_CANCEL_PENDING'], issueCancelPendingLotNos: ['SYN-A-LOT3'] }),
    );
    render(api);
    const pane = await openNotFinalized(user);
    expect(await within(pane).findByText(f.reconcileBlockers.issueCancelTitle)).toBeVisible();
    expect(
      within(pane).getByText(f.reconcileBlockers.issueCancelDetail('SYN-A-LOT3')),
    ).toBeVisible();
    expect(screen.getByText(f.autoBlockedIssueCancel('12-03'))).toBeVisible();
    expect(screen.getByRole('button', { name: f.action })).toBeDisabled();
  });

  it('서버가 LOT 번호 칸을 주지 않으면 LOT 번호 없이 알린다', () => {
    const { issueCancelPendingLotNos: _omitted, ...older } = previewOf({
      blockers: ['ISSUE_CANCEL_PENDING'],
    });
    const banners = toReconcileBlockerBanners(older as WorkOrderFinalClosePreview);
    expect(banners[0]?.lines).toEqual([f.reconcileBlockers.issueCancelDetail('')]);
  });
});

describe('취소된 작업지시 자재 정산', () => {
  const cancelledPreview = (extra: Partial<WorkOrderFinalClosePreview> = {}) =>
    previewOf({
      closed: false,
      productionLots: [],
      materials: [material({ expectedQty: 0, issuedQty: 120, actualQty: 120, diffQty: 120 })],
      lots: [lot()],
      ...extra,
    });

  it('소모 불일치 조건은 상태를 그대로 보내고 finalized=false 를 붙인다', () => {
    expect(toStatusQuery(CANCELLED_CONSUMPTION_MISMATCH_STATUS_FILTER)).toEqual({
      statusCode: 'CANCELLED',
      finalized: false,
      consumptionMismatch: true,
    });
    expect(
      toStatusQuery(
        `${CONSUMPTION_MISMATCH_STATUS_FILTER},${CANCELLED_CONSUMPTION_MISMATCH_STATUS_FILTER}`,
      ),
    ).toEqual({ statusCode: 'CLOSED,CANCELLED', finalized: false, consumptionMismatch: true });
  });

  it('남은 자재가 있으면 정산을 막고 반납과 폐기를 할 수 있다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setCancelled();
    api.setPreview(cancelledPreview());
    render(api);
    const pane = await openCancelled(user);
    expect(await within(pane).findByText(f.cancelled.leftoverTitle)).toBeVisible();
    expect(within(pane).queryByText(f.reconcileBlockers.mismatchTitle)).toBeNull();
    expect(screen.getByRole('button', { name: f.action })).toBeDisabled();
    expect(
      within(pane).getByRole('button', {
        name: f.rowActions.on(f.rowActions.fieldReturn, 'SYN-A-LOT1'),
      }),
    ).toBeEnabled();
    expect(
      within(pane).getByRole('button', {
        name: f.rowActions.on(f.rowActions.scrap, 'SYN-A-LOT1'),
      }),
    ).toBeEnabled();
    expect(screen.getByRole('region', { name: t.detailSummary.cancelledPane })).toBeVisible();
    expect(screen.queryByText(t.todo.pane)).toBeNull();
    expect(screen.queryByRole('region', { name: t.closeResult.pane })).toBeNull();
  });

  it('모두 처리했으면 정산하고 결과를 보여 준다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setCancelled();
    api.setPreview(
      cancelledPreview({
        blockers: [],
        materials: [
          material({
            expectedQty: 0,
            issuedQty: 120,
            scrappedQty: 120,
            actualQty: 0,
            diffQty: 0,
            judgement: 'MATCH',
          }),
        ],
        lots: [lot({ scrappedQty: 120, remainingQty: 0 })],
      }),
    );
    render(api);
    const pane = await openCancelled(user);
    await within(pane).findByText('SYN-A');
    await user.click(screen.getByRole('button', { name: f.action }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(f.cancelled.lead)).toBeVisible();
    expect(within(dialog).queryByText(f.dialog.noProductionLots)).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: f.dialog.confirm }));
    await waitFor(() => expect(api.finalizeRequests).toHaveLength(1));
    expect(await within(pane).findByText(f.done.finalizedAt)).toBeVisible();
  });

  it('출고된 자재가 없으면 정산 단추를 보이지 않는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setCancelled();
    api.setPreview(
      cancelledPreview({ blockers: [], materials: [], lots: [], autoFinalizeOn: null }),
    );
    render(api);
    const pane = await openCancelled(user);
    expect(await within(pane).findByText(f.cancelled.nothing)).toBeVisible();
    expect(screen.queryByRole('button', { name: f.action })).toBeNull();
    expect(within(pane).queryByText(f.chips.notFinalized)).toBeNull();
  });
});

describe('최근 자동 정산 시도', () => {
  it('제외된 이유를 알리고, 단말 작업이 남아 있으면 정산된다고 안내하지 않는다', async () => {
    const user = userEvent.setup();
    const api = makeApi();
    api.setPreview(
      previewOf({
        openSessionCount: 1,
        blockers: [],
        lastAutoFinalizeAttempt: {
          attemptedAt: '2026-12-03T00:01:00+07:00',
          resultCode: 'BLOCKED',
          reasonCodes: ['OPEN_SESSION'],
        },
      }),
    );
    render(api);
    const pane = await openNotFinalized(user);
    expect(await within(pane).findByText(/제외되었습니다. 사유: 작업 미종료/)).toBeVisible();
    expect(screen.getByText(f.autoBlockedSession('12-03'))).toBeVisible();
    expect(screen.getByRole('button', { name: f.action })).toBeDisabled();
  });
});
