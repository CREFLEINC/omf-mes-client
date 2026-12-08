import { createApiClient } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { jsonResponse } from '../../../test/api-harness';
import type { ProductionPlanEditorStateRow } from '../../production-plan/editor-state';
import { deletePlan, runPlanStep } from './plan-runner';

const plan = (id: number, statusCode = 'DRAFT', versionNo = 4) => ({
  productionPlanId: id,
  productionOrderId: 701,
  planNo: `PP-${String(id)}`,
  planDate: '2026-10-21',
  plannedQty: 300,
  uomId: 1,
  bomId: 11,
  routingId: 21,
  plannedLineId: 2,
  statusCode,
  versionNo,
});

const baseRow = (
  overrides: Partial<ProductionPlanEditorStateRow>,
): ProductionPlanEditorStateRow => ({
  key: 'plan-501',
  displayNo: 1,
  planNo: 'PP-501',
  statusCode: 'DRAFT',
  confirmed: false,
  isPending: false,
  isDirty: false,
  productionPlanId: 501,
  versionNo: 3,
  baseline: {
    planDate: '2026-10-21',
    plannedQty: 300,
    bomId: 11,
    routingId: 21,
    plannedLineId: null,
    plannedShiftId: null,
    remarks: null,
  },
  draft: {
    planDate: '2026-10-21',
    plannedQty: '300',
    bomId: '11',
    routingId: '21',
    plannedLineId: '2',
    plannedShiftId: '41',
    remarks: '',
  },
  errors: {},
  ...overrides,
});

interface Call {
  method: string;
  path: string;
  ifMatch: string | null;
}

/** 서버 판이 `serverVersion`인 계획 501. If-Match가 다르면 409(충돌)로 돌려준다. */
const stubServer = (serverVersion: number) => {
  const calls: Call[] = [];
  let version = serverVersion;
  const client = createApiClient({
    baseUrl: 'http://api.test',
    fetch: async (request) => {
      const url = new URL(request.url);
      const ifMatch = request.headers.get('If-Match');
      calls.push({ method: request.method, path: url.pathname, ifMatch });
      if (ifMatch !== String(version)) {
        return jsonResponse({ conflictCause: 'user', message: '' }, { status: 409 });
      }
      version += 1;
      if (request.method === 'PUT') return jsonResponse(plan(501, 'DRAFT', version));
      if (request.method === 'POST' && url.pathname.endsWith(':confirm'))
        return jsonResponse(plan(501, 'CONFIRMED', version));
      if (request.method === 'DELETE') return new Response(null, { status: 204 });
      throw new Error(`unexpected ${request.method} ${url.pathname}`);
    },
  }).client;
  return { client, calls };
};

describe('생산계획 단계 저장과 전개 확정(T-W-C 중간 단계의 확정)', () => {
  it('바뀐 줄을 불러온 시점의 판으로 저장하고, 확정은 저장 응답의 판으로 보낸다', async () => {
    const { client, calls } = stubServer(3);

    const result = await runPlanStep(
      client,
      [baseRow({ isDirty: true })],
      { productionOrderId: 701, uomId: 1 },
      true,
    );

    expect(result.failures).toEqual([]);
    expect(result.confirmed).toBe(1);
    expect(calls).toEqual([
      { method: 'PUT', path: '/planning/production-plans/501', ifMatch: '3' },
      { method: 'POST', path: '/planning/production-plans/501:confirm', ifMatch: '4' },
    ]);
  });

  it('불러온 뒤 서버 계획이 바뀌었으면 409를 실패로 돌려주고 덮어쓰지도 확정하지도 않는다', async () => {
    const { client, calls } = stubServer(5);

    const result = await runPlanStep(
      client,
      [baseRow({ isDirty: true })],
      { productionOrderId: 701, uomId: 1 },
      true,
    );

    expect(result.confirmed).toBe(0);
    expect(result.saved).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.error?.kind).toBe('conflict');
    expect(calls).toEqual([
      { method: 'PUT', path: '/planning/production-plans/501', ifMatch: '3' },
    ]);
  });

  it('한 칸에 다른 계획이 있다는 409(LINE_SHIFT_OCCUPIED)는 교대 칸에 붙이고 다시 불러오기로 돌리지 않는다(서버 #1210)', async () => {
    // 실서버처럼 계약에 없는 conflictCause 도 함께 온다(2026-12-02 확인) — 그래도 다시 불러오기로 돌리지 않는다.
    const occupied = {
      code: 'LINE_SHIFT_OCCUPIED',
      conflictCause: 'user',
      message: '서버 문장',
      meta: {
        field: 'plannedShiftId',
        productionLineId: 2,
        planDate: '2026-10-21',
        shiftId: 41,
        productionPlanId: 900,
        planNo: 'PP-900',
        productionOrderId: 77,
        productionOrderNo: 'PD-900',
      },
    };
    const text =
      '2026-10-21 같은 생산 라인 · 교대에는 PD-900 계획이 이미 있습니다. 날짜나 생산 라인, 교대를 바꾸세요.';
    const client = (failOn: 'PUT' | 'confirm') =>
      createApiClient({
        baseUrl: 'http://api.test',
        fetch: async (request) => {
          const url = new URL(request.url);
          const confirming = url.pathname.endsWith(':confirm');
          if (
            (failOn === 'PUT' && request.method === 'PUT') ||
            (failOn === 'confirm' && confirming)
          )
            return jsonResponse(occupied, { status: 409 });
          return jsonResponse(plan(501, confirming ? 'CONFIRMED' : 'DRAFT', 4));
        },
      }).client;

    const saved = await runPlanStep(
      client('PUT'),
      [baseRow({ isDirty: true })],
      { productionOrderId: 701, uomId: 1 },
      true,
    );
    expect(saved.failures).toEqual([
      expect.objectContaining({ errors: { plannedShiftId: { message: text } }, message: text }),
    ]);
    expect(saved.failures[0]?.error?.kind).toBe('http');

    const confirmed = await runPlanStep(
      client('confirm'),
      [baseRow({ isDirty: true })],
      { productionOrderId: 701, uomId: 1 },
      true,
    );
    expect(confirmed.confirmed).toBe(0);
    expect(confirmed.failures).toEqual([
      expect.objectContaining({ errors: { plannedShiftId: { message: text } }, message: text }),
    ]);
  });

  it('고치지 않은 줄의 확정도 불러온 판으로 보내 바뀐 계획을 확정하지 않는다', async () => {
    const { client } = stubServer(5);

    const result = await runPlanStep(
      client,
      [baseRow({})],
      { productionOrderId: 701, uomId: 1 },
      true,
    );

    expect(result.confirmed).toBe(0);
    expect(result.failures[0]?.error?.kind).toBe('conflict');
  });

  it('판을 모르는 줄은 빈 If-Match를 보내지 않고 다시 불러오기를 안내한다', async () => {
    const { client, calls } = stubServer(3);

    const result = await runPlanStep(
      client,
      [baseRow({ isDirty: true, versionNo: null })],
      { productionOrderId: 701, uomId: 1 },
      false,
    );

    expect(calls).toEqual([]);
    expect(result.failures[0]?.error?.kind).toBe('validation');
  });

  it('삭제도 불러온 판으로 잠근다. 판이 다르면 409, 판이 없으면 보내지 않는다', async () => {
    const stale = stubServer(5);
    expect((await deletePlan(stale.client, 501, 3))?.kind).toBe('conflict');

    const fresh = stubServer(3);
    expect(await deletePlan(fresh.client, 501, 3)).toBeNull();

    const unknown = stubServer(3);
    expect((await deletePlan(unknown.client, 501, null))?.kind).toBe('validation');
    expect(unknown.calls).toEqual([]);
  });

  it('잘못된 줄이 있으면 아무것도 확정하지 않는다', async () => {
    const client = createApiClient({
      baseUrl: 'http://api.test',
      fetch: async () => {
        throw new Error('보내면 안 된다');
      },
    }).client;
    const row = baseRow({
      productionPlanId: null,
      baseline: null,
      planNo: null,
      draft: {
        planDate: '',
        plannedQty: '300',
        bomId: '11',
        routingId: '21',
        plannedLineId: '2',
        plannedShiftId: '41',
        remarks: '',
      },
    });

    const result = await runPlanStep(client, [row], { productionOrderId: 701, uomId: 1 }, true);

    expect(result.confirmed).toBe(0);
    expect(result.failures[0]?.errors.planDate).toBeDefined();
  });
  it('분할 원본 저장이 충돌하면 여유 수량이 있어도 새 분할 행을 생성하지 않는다', async () => {
    const { client, calls } = stubServer(5);
    const original = baseRow({ isDirty: true });
    original.draft.plannedQty = '200';
    const child = baseRow({
      key: 'new-split',
      productionPlanId: null,
      baseline: null,
      isDirty: true,
      splitSourceKey: original.key,
    });
    child.draft = { ...original.draft, plannedQty: '100' };
    const result = await runPlanStep(
      client,
      [original, child],
      { productionOrderId: 701, uomId: 1 },
      false,
    );
    expect(result.failures).toHaveLength(2);
    expect(result.failures[1]?.message).toContain('분할 원본');
    expect(calls).toEqual([
      { method: 'PUT', path: '/planning/production-plans/501', ifMatch: '3' },
    ]);
  });

  describe('확정 순서 — 계획일 → 교대 시작 시각(omf-all-around#478)', () => {
    /* 고치지 않은 줄들 — 확정만 보낸다. 확정한 계획 번호를 순서대로 모은다. */
    const confirmOrder = async (
      rows: ProductionPlanEditorStateRow[],
      shiftStartOf?: (shiftId: string) => string | undefined,
    ): Promise<string[]> => {
      const confirmed: string[] = [];
      const client = createApiClient({
        baseUrl: 'http://api.test',
        fetch: async (request) => {
          const url = new URL(request.url);
          const id = Number(/production-plans\/(\d+)/.exec(url.pathname)?.[1]);
          if (request.method === 'PUT') return jsonResponse(plan(id, 'DRAFT', 4));
          confirmed.push(String(id));
          return jsonResponse(plan(id, 'CONFIRMED', 5));
        },
      }).client;
      await runPlanStep(client, rows, { productionOrderId: 701, uomId: 1, shiftStartOf }, true);
      return confirmed;
    };
    const row = (id: number, planDate: string, plannedShiftId: string) =>
      baseRow({
        key: `plan-${String(id)}`,
        productionPlanId: id,
        draft: { ...baseRow({}).draft, planDate, plannedShiftId },
      });
    const start = (shiftId: string): string | undefined =>
      ({ '41': '07:00:00', '42': '20:00:00' })[shiftId];

    it('야간 줄이 위에 있어도 같은 날 주간 계획을 먼저 확정한다', async () => {
      const order = await confirmOrder(
        [row(601, '2026-12-08', '42'), row(602, '2026-12-08', '41')],
        start,
      );

      expect(order).toEqual(['602', '601']);
    });

    it('날짜가 다르면 이른 날짜를 먼저 확정한다 — 교대보다 계획일이 앞선다', async () => {
      const order = await confirmOrder(
        [row(601, '2026-12-09', '41'), row(602, '2026-12-08', '42')],
        start,
      );

      expect(order).toEqual(['602', '601']);
    });

    it('교대 시작을 모르면 줄 순서 그대로 확정한다', async () => {
      const order = await confirmOrder([
        row(601, '2026-12-08', '42'),
        row(602, '2026-12-08', '41'),
      ]);

      expect(order).toEqual(['601', '602']);
    });
  });
});
