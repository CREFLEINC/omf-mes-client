import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { productionOrderKeys, toProductionOrderFact, useProductionOrderDetail } from './queries';

const LIST_PATH = '/planning/production-orders';
const DETAIL_PATH = '/planning/production-orders/202';

const isExactly = (request: Request, pathname: string): boolean =>
  new URL(request.url).pathname === pathname;

const productionOrder = (productionOrderId: number) => ({
  productionOrderId,
  productionOrderNo: `PO-${String(productionOrderId)}`,
  itemId: 7000 + productionOrderId,
  orderQty: 12.5,
  uomId: 8001,
  statusCode: 'RELEASED',
  receivedAt: '2026-11-01T00:00:00Z',
  expandedWorkOrderCount: 2,
  plannedWorkOrderCount: 3,
});

const recordingFetch = (route: StubRoute): { fetch: StubFetch; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch([route]);

  return {
    urls,
    fetch: async (request) => {
      urls.push(new URL(request.url));
      return stub(request);
    },
  };
};

describe('toProductionOrderFact', () => {
  it('ERP 입고 창고 정보는 응답 그대로 보존한다', () => {
    const input = {
      ...productionOrder(101),
      erpStorageLocationCode: 'WH-A',
      erpStorageWarehouse: { id: 35, code: 'WH-A', name: '입고 창고' },
    };
    expect(toProductionOrderFact(input)).toMatchObject({
      erpStorageLocationCode: 'WH-A',
      erpStorageWarehouse: input.erpStorageWarehouse,
    });
  });
  it('ERP 계획 시작일을 납기와 구분하여 보존한다', () => {
    expect(
      toProductionOrderFact({
        ...productionOrder(101),
        plannedStartDate: '2026-11-10',
        dueDate: '2026-11-20',
      }),
    ).toMatchObject({ plannedStartDate: '2026-11-10', dueDate: '2026-11-20' });
  });
  it('목록과 상세가 공유하는 선택적 계약 필드의 안전한 fact를 만든다', () => {
    expect(toProductionOrderFact(productionOrder(101))).toMatchObject({
      erpOrderNo: null,
      parentProductionOrderId: null,
      bomLevel: 0,
      businessUnitId: null,
      plantId: null,
      dueDate: null,
      plannedStartDate: null,
      remarks: null,
      expandedWorkOrderCount: 2,
      plannedWorkOrderCount: 3,
    });
  });
  it('자동 배포 상태는 RUNNING · FAILED 만 옮기고, 까닭은 FAILED 일 때만 둔다', () => {
    const fact = (extra: object) => toProductionOrderFact({ ...productionOrder(101), ...extra });

    expect(fact({ autoWorkOrderStateCode: 'RUNNING' })).toMatchObject({
      autoWorkOrderStateCode: 'RUNNING',
    });
    expect(fact({ autoWorkOrderStateCode: 'RUNNING' })).not.toHaveProperty(
      'autoWorkOrderErrorText',
    );
    expect(
      fact({ autoWorkOrderStateCode: 'FAILED', autoWorkOrderErrorText: 'BOM 없음' }),
    ).toMatchObject({ autoWorkOrderStateCode: 'FAILED', autoWorkOrderErrorText: 'BOM 없음' });
    expect(fact({ autoWorkOrderStateCode: 'SOMETHING_NEW' })).not.toHaveProperty(
      'autoWorkOrderStateCode',
    );
    expect(fact({})).not.toHaveProperty('autoWorkOrderStateCode');
  });
});

describe('서버 생산계획 집계 보존', () => {
  it('미확정 집계를 중복 차감하지 않고 음수 미계획 수량도 보존한다', () => {
    const input = {
      ...productionOrder(101),
      confirmedPlanQty: 8,
      draftPlanQty: 5,
      remainingQty: -0.5,
    };
    expect(toProductionOrderFact(input)).toMatchObject({
      confirmedPlanQty: 8,
      draftPlanQty: 5,
      remainingQty: -0.5,
    });
  });
  it('만든 수량, 만들 예정, 소멸을 그대로 담고 없는 값은 만들지 않는다', () => {
    const supply = { producedQty: 20200, openWorkOrderQty: 12300, writtenOffQty: 0 };
    expect(toProductionOrderFact({ ...productionOrder(101), ...supply })).toMatchObject(supply);
    const missing = toProductionOrderFact(productionOrder(101));
    expect(missing).not.toHaveProperty('producedQty');
    expect(missing).not.toHaveProperty('openWorkOrderQty');
    expect(missing).not.toHaveProperty('writtenOffQty');
  });
  it('집계 필드가 없는 응답을 임의의 0으로 표시하지 않는다', () => {
    expect(toProductionOrderFact(productionOrder(101)).confirmedPlanQty).toBeUndefined();
    expect(toProductionOrderFact(productionOrder(101)).remainingQty).toBeUndefined();
  });
});

describe('useProductionOrderDetail', () => {
  it('선택 전에는 상세 요청을 보내지 않는다', async () => {
    const fetch: StubFetch = async () => {
      throw new Error('선택 전 상세 요청을 보내면 안 됩니다.');
    };
    const { result } = renderHookWithProviders(() => useProductionOrderDetail(null), { fetch });

    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.data).toBeUndefined();
  });

  it('ID별 exact path를 조회하고 목록과 같은 fact로 옮긴다', async () => {
    const { fetch, urls } = recordingFetch({
      match: (request) => isExactly(request, DETAIL_PATH),
      respond: () =>
        jsonResponse({
          ...productionOrder(202),
          erpOrderNo: 'ERP-202',
          parentProductionOrderId: 101,
          bomLevel: 2,
          plantId: 3101,
          dueDate: '2026-08-14',
          businessUnitId: 2101,
          remarks: 'Synthetic remarks',
          versionNo: 7,
          expandedWorkOrderCount: 4,
          plannedWorkOrderCount: 5,
        }),
    });
    const { result } = renderHookWithProviders(() => useProductionOrderDetail(202), { fetch });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(urls).toHaveLength(1);
    expect(urls[0]?.pathname).toBe(DETAIL_PATH);
    expect(result.current.data).toEqual({
      productionOrderId: 202,
      productionOrderNo: 'PO-202',
      versionNo: 7,
      erpOrderNo: 'ERP-202',
      parentProductionOrderId: 101,
      bomLevel: 2,
      businessUnitId: 2101,
      plantId: 3101,
      itemId: 7202,
      orderQty: 12.5,
      uomId: 8001,
      dueDate: '2026-08-14',
      plannedStartDate: null,
      remarks: 'Synthetic remarks',
      statusCode: 'RELEASED',
      expandedWorkOrderCount: 4,
      plannedWorkOrderCount: 5,
      autoPlan: null,
      worklistState: null,
      worklistReasons: [],
      releasePendingWorkOrderCount: null,
      liveWorkOrderCount: null,
    });
    expect(productionOrderKeys.detail(202)).not.toEqual(productionOrderKeys.detail(203));
  });

  it('상세 HTTP 실패를 성공 데이터로 바꾸지 않는다', async () => {
    const { fetch } = recordingFetch({
      match: (request) => isExactly(request, DETAIL_PATH),
      respond: () => jsonResponse({ message: 'synthetic missing detail' }, { status: 404 }),
    });
    const { result } = renderHookWithProviders(() => useProductionOrderDetail(202), { fetch });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it('상세 네트워크 실패를 성공 데이터로 바꾸지 않는다', async () => {
    const fetch: StubFetch = async () => {
      throw new TypeError('synthetic detail network failure');
    };
    const { result } = renderHookWithProviders(() => useProductionOrderDetail(202), { fetch });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});
