import { describe, expect, it } from 'vitest';

import { requestItemRowsOf, type ListedOrder } from './model';

const order = (overrides: object): ListedOrder =>
  ({
    pickingOrderId: 1,
    itemCount: 1,
    leadItem: { itemId: 701, itemCode: 'SYN-A', itemName: '합성 품목 A' },
    pickedLotCount: 0,
    stockAvailable: true,
    statusCode: 'REGISTERED',
    ...overrides,
  }) as unknown as ListedOrder;

const item = (itemId: number, overrides: object = {}) => ({
  itemId,
  itemCode: `SYN-${String(itemId)}`,
  itemName: `합성 품목 ${String(itemId)}`,
  itemSpec: null,
  uomCode: 'EA',
  requestedQty: 10,
  pickedQty: 0,
  remainingQty: 10,
  noLotLeft: false,
  locations: [{ locationId: 1, locationCode: 'SYN-R1', qty: 10 }],
  ...overrides,
});

const rowsOf = (value: ListedOrder, itemQ = '') =>
  requestItemRowsOf(value, { today: '2026-12-28', itemQ });

describe('출고 요청의 품목별 줄', () => {
  it('요청 품목마다 한 줄을 만들고 상태를 품목별로 정한다', () => {
    const rows = rowsOf(
      order({
        itemCount: 4,
        items: [
          item(1, { pickedQty: 4, remainingQty: 6 }),
          item(2, { noLotLeft: true, locations: [] }),
          item(3),
          item(4, { pickedQty: 15, remainingQty: -5, locations: [] }),
        ],
      }),
    );

    expect(rows.map((row) => [row.itemCode, row.state, row.remainingQty, row.isFirst])).toEqual([
      ['SYN-1', 'PICKING', 6, true],
      ['SYN-2', 'NO_STOCK', 10, false],
      ['SYN-3', 'WAITING', 10, false],
      ['SYN-4', 'DONE', 0, false],
    ]);
  });

  it('출고를 마친 요청은 품목을 모두 완료로 두고 위치를 비운다', () => {
    const [row] = rowsOf(order({ statusCode: 'POSTED', items: [item(1)] }));

    expect(row).toMatchObject({ state: 'DONE', places: [] });
  });

  it('품목으로 검색하면 맞는 품목만 남기고, 맞는 품목을 못 찾으면 모두 보인다', () => {
    const value = order({ itemCount: 2, items: [item(1), item(2, { itemName: 'Resin PC' })] });

    expect(rowsOf(value, 'resin').map((row) => [row.itemCode, row.isFirst])).toEqual([
      ['SYN-2', true],
    ]);
    expect(rowsOf(value, 'SYN-9')).toHaveLength(2);
  });

  it('품목 목록이 없는 응답은 첫 품목 한 줄로 보이고 합계를 그 품목의 수량으로 쓰지 않는다', () => {
    const [single] = rowsOf(order({ requestedQty: 12.5, uomCode: 'KG' }));
    const [many] = rowsOf(order({ itemCount: 3, requestedQty: 700, uomCode: 'EA' }));

    expect(single).toMatchObject({ itemName: '합성 품목 A', requestedQty: 12.5, uomCode: 'KG' });
    expect(many).toMatchObject({ itemName: '합성 품목 A 외 2', requestedQty: null, uomCode: null });
  });
});
