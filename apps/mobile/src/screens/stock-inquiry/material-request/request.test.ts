import type { ApiError } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import {
  canCancel,
  freeStocksOf,
  readQty,
  requestFailureOf,
  resultOf,
  sourceWarehousesOf,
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

    expect(sourceWarehousesOf(all, 62).map((each) => each.warehouseId)).toEqual([63, 64]);
  });

  it('연결된 자재 창고가 있으면 다른 자재 창고는 고르지 않는다', () => {
    const all = [
      production(21, 31),
      production(22, 32),
      warehouse(31),
      warehouse(32),
      warehouse(56),
    ];

    expect(sourceWarehousesOf(all, 21).map((each) => each.warehouseId)).toEqual([31]);
    expect(sourceWarehousesOf(all, 22).map((each) => each.warehouseId)).toEqual([32]);
  });

  it('연결된 자재 창고가 없거나 쓸 수 없으면 공장의 자재 창고를 모두 고른다', () => {
    const idsWith = (linkedId: number | null) =>
      sourceWarehousesOf(
        [
          production(53, linkedId),
          warehouse(45),
          warehouse(54, { isActive: false }),
          warehouse(55, { isDefect: true }),
          warehouse(56),
        ],
        53,
      ).map((each) => each.warehouseId);

    expect(idsWith(null)).toEqual([45, 56]);
    expect(idsWith(54)).toEqual([45, 56]);
    expect(idsWith(55)).toEqual([45, 56]);
  });

  it('한 번에 물을 수 있는 20곳을 넘기지 않는다', () => {
    const all = [
      warehouse(1, { warehouseTypeCode: 'PRODUCTION' }),
      ...Array.from({ length: 25 }, (_, index) => warehouse(100 + index)),
    ];

    expect(sourceWarehousesOf(all, 1)).toHaveLength(20);
  });

  it('보낼 수 있는 양이 많은 창고부터 보이고 0인 창고는 뺀다', () => {
    const row = (warehouseId: number, freeQty: number) => ({
      warehouseId,
      itemId: 31,
      availableQty: 900,
      plannedQty: 0,
      freeQty,
    });

    expect(
      freeStocksOf([row(63, 100), row(64, 300), row(65, 0)], [warehouse(63), warehouse(64)]),
    ).toEqual([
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
