import type { ApiError } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import {
  canCancel,
  freeStocksOf,
  readQty,
  requestFailureOf,
  requestSourcesOf,
  resultOf,
  stageOf,
  type IssueRequest,
  type RequestCreated,
  type Warehouse,
} from './request';

const warehouse = (warehouseId: number, over: Partial<Warehouse> = {}): Warehouse =>
  ({
    warehouseId,
    warehouseCode: `W${String(warehouseId)}`,
    warehouseTypeCode: 'MATERIAL',
    plantId: 3,
    isActive: true,
    isDefect: false,
    ...over,
  }) as Warehouse;

const request = (over: Partial<IssueRequest> = {}): IssueRequest =>
  ({
    materialIssueRequestId: 1,
    issueRequestNo: 'MIR-1',
    replenishmentOriginCode: 'DIRECT',
    replenishmentStatus: 'DISPATCHED',
    versionNo: 2,
    ...over,
  }) as IssueRequest;

const production = (warehouseId: number, replenishSourceWarehouseId: number | null) =>
  warehouse(warehouseId, { warehouseTypeCode: 'PRODUCTION', replenishSourceWarehouseId });

const sourceIdsOf = (all: Warehouse[], ownWarehouseId: number) =>
  requestSourcesOf(all, ownWarehouseId).warehouses.map((each) => each.warehouseId);

const freeRow = (warehouseId: number, freeQty: number) => ({
  warehouseId,
  itemId: 31,
  availableQty: 900,
  plannedQty: 0,
  freeQty,
});

describe('보내는 자재 창고', () => {
  it('같은 공장에서 쓰는 자재 창고만 고른다', () => {
    const all = [
      warehouse(62, { warehouseTypeCode: 'PRODUCTION' }),
      warehouse(63),
      warehouse(64),
      warehouse(65, { isDefect: true }),
      warehouse(66, { isActive: false }),
      warehouse(90, { plantId: 4 }),
    ];

    expect(sourceIdsOf(all, 62)).toEqual([63, 64]);
  });

  it('한 번에 물을 수 있는 20곳을 넘기지 않는다', () => {
    const all = [
      warehouse(1, { warehouseTypeCode: 'PRODUCTION' }),
      ...Array.from({ length: 25 }, (_, index) => warehouse(100 + index)),
    ];

    expect(sourceIdsOf(all, 1)).toHaveLength(20);
  });

  it('연결된 자재 창고가 있으면 그 창고와 다른 생산 창고에 연결된 자재 창고만 고른다', () => {
    const all = [
      production(21, 31),
      production(22, 32),
      production(23, 33),
      production(90, 92),
      warehouse(31),
      warehouse(32),
      warehouse(33, { isActive: false }),
      warehouse(56),
      warehouse(92, { plantId: 4 }),
    ];

    expect(sourceIdsOf(all, 21)).toEqual([31, 32]);
    expect(sourceIdsOf(all, 22)).toEqual([32, 31]);
  });

  it('쓰지 않는 생산 창고에 연결된 자재 창고는 뺀다', () => {
    const all = [
      production(53, 54),
      { ...production(52, 45), isActive: false },
      warehouse(45),
      warehouse(54),
      warehouse(56),
    ];

    expect(sourceIdsOf(all, 53)).toEqual([54]);
  });

  it('연결된 자재 창고가 없거나 쓰지 않으면 공장의 자재 창고를 모두 고른다', () => {
    const materials = [warehouse(54, { isActive: false }), warehouse(45), warehouse(56)];

    expect(sourceIdsOf([production(53, null), ...materials], 53)).toEqual([45, 56]);
    expect(sourceIdsOf([production(53, 54), ...materials], 53)).toEqual([45, 56]);
  });

  it('연결된 자재 창고를 재고가 적어도 먼저 보이고 재고가 없으면 다음 창고를 먼저 보인다', () => {
    const sources = requestSourcesOf(
      [
        production(21, 31),
        production(22, 32),
        production(23, 33),
        ...[31, 32, 33].map((id) => warehouse(id)),
      ],
      21,
    );
    const shown = (linkedQty: number) =>
      freeStocksOf([freeRow(32, 500), freeRow(33, 900), freeRow(31, linkedQty)], sources).map(
        (each) => each.warehouseId,
      );

    expect(shown(10)).toEqual([31, 33, 32]);
    expect(shown(0)).toEqual([33, 32]);
  });

  it('연결된 자재 창고가 없으면 보낼 수 있는 양이 많은 창고부터 보이고 0인 창고는 뺀다', () => {
    const sources = { warehouses: [warehouse(63), warehouse(64)], linkedWarehouseId: null };

    expect(freeStocksOf([freeRow(63, 100), freeRow(64, 300), freeRow(65, 0)], sources)).toEqual([
      { warehouseId: 64, warehouseCode: 'W64', freeQty: 300 },
      { warehouseId: 63, warehouseCode: 'W63', freeQty: 100 },
    ]);
  });
});

describe('요청 상태', () => {
  it('출고가 끝난 요청은 아직 받지 않은 것만 도착 대기로 본다', () => {
    const completed = (issuedCount: number, receivedCount: number) =>
      stageOf(
        request({
          replenishmentStatus: 'COMPLETED',
          receiptSummary: { issuedCount, receivedCount },
        }),
      );

    expect(completed(2, 1)).toBe('arriving');
    expect(completed(2, 2)).toBeNull();
    expect(stageOf(request({ replenishmentStatus: 'CANCELLED' }))).toBeNull();
  });

  it('피킹 전인 직접 요청만 취소할 수 있다', () => {
    expect(canCancel(request())).toBe(true);
    expect(canCancel(request({ replenishmentOriginCode: 'AUTO' }))).toBe(false);
    expect(canCancel(request({ replenishmentStatus: 'IN_PROGRESS' }))).toBe(false);
  });
});

describe('요청 수량', () => {
  it.each([
    ['', 'EA', { qty: null, problem: null }],
    ['1,200', 'EA', { qty: 1200, problem: null }],
    ['0', 'EA', { qty: null, problem: 'positive' }],
    ['1.5', 'EA', { qty: null, problem: 'integer' }],
    ['1.5', 'KG', { qty: 1.5, problem: null }],
  ])('%s %s', (text, uomCode, expected) => {
    expect(readQty(text, uomCode)).toEqual(expected);
  });
});

describe('요청 결과', () => {
  it('실제로 요청된 수량과 보내는 창고를 읽는다', () => {
    const created = {
      requests: [
        request({
          sourceWarehouseId: 64,
          qtySummary: { requestedQty: 300, issuedQty: 0, closedQty: 0, uomCode: 'EA' },
        }),
      ],
      skippedLines: [],
    } as unknown as RequestCreated;

    expect(resultOf(created, 500)).toEqual({
      requestNo: 'MIR-1',
      sourceWarehouseId: 64,
      sentQty: 300,
      askedQty: 500,
    });
    expect(resultOf({ ...created, requests: [] }, 500)).toBeNull();
  });
});

describe('요청 실패', () => {
  it.each<[ApiError, ReturnType<typeof requestFailureOf>]>([
    [{ kind: 'network' }, { kind: 'unknown' }],
    [{ kind: 'http', status: 502 }, { kind: 'unknown' }],
    [{ kind: 'conflict', cause: 'user', message: '저장 충돌' }, { kind: 'changed' }],
    [
      {
        kind: 'stateLocked',
        errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '피킹을 시작했습니다.' }],
      },
      { kind: 'refused', message: '피킹을 시작했습니다.' },
    ],
    [
      { kind: 'http', status: 401, message: '이 기기에서는 할 수 없습니다.' },
      { kind: 'refused', message: '이 기기에서는 할 수 없습니다.' },
    ],
    [
      { kind: 'http', status: 404, message: ' ' },
      { kind: 'refused', message: null },
    ],
  ])('%j', (error, expected) => {
    expect(requestFailureOf(error)).toEqual(expected);
  });
});
