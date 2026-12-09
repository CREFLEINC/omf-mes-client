import { describe, expect, it } from 'vitest';

import { orderWarehouses } from './queries';
import type { Warehouse } from './types';

const warehouse = (warehouseCode: string, isExternal: boolean): Warehouse =>
  ({ warehouseCode, isExternal }) as Warehouse;

describe('창고 적재 위치 라벨 — 창고를 고르는 차례', () => {
  it('사내 창고가 앞, 외부 창고가 뒤이고 각 묶음 안은 코드순이다', () => {
    const ordered = orderWarehouses([
      warehouse('OH02', true),
      warehouse('WH20', false),
      warehouse('OH01', true),
      warehouse('RM01', false),
    ]);

    expect(ordered.map((each) => each.warehouseCode)).toEqual(['RM01', 'WH20', 'OH01', 'OH02']);
  });

  it('외부 표시가 꺼져 있어도 코드가 OH 로 시작하면 뒤로 간다', () => {
    const ordered = orderWarehouses([
      warehouse('OH100073', false),
      warehouse('WH20', false),
      warehouse('OH10076', false),
      warehouse('WH10', false),
    ]);

    expect(ordered.map((each) => each.warehouseCode)).toEqual([
      'WH10',
      'WH20',
      'OH100073',
      'OH10076',
    ]);
  });

  it('받은 목록을 바꾸지 않는다', () => {
    const given = [warehouse('OH01', true), warehouse('RM01', false)];
    orderWarehouses(given);

    expect(given.map((each) => each.warehouseCode)).toEqual(['OH01', 'RM01']);
  });
});
