import { describe, expect, it } from 'vitest';

import { itemRowsOf, nextRowAfter } from './item-rows';
import type { PickingLine } from './picking';
import { rangeSelected } from './use-range-select';
import { zonesToHelpOf, zoneNameOf, zonesOf } from './zones';

const line = (id: number, locationCode: string | null, pickedQty = 0) =>
  ({
    pickingLineId: id,
    pickingOrderId: 7,
    lineNo: id,
    itemId: id,
    lotId: id,
    locationId: locationCode === null ? null : 20 + id,
    locationCode,
    plannedQty: 100,
    pickedQty,
    uomId: 9,
    statusCode: 'ASSIGNED',
    recommended: true,
    pickedLots: [],
    lotRemainingQty: 0,
  }) as unknown as PickingLine;

const placeOf = (row: ReturnType<typeof itemRowsOf>[number]) => row.target.locationCode ?? '';

describe('구역', () => {
  it.each([
    ['K-45-1-01', 'K-45'],
    ['L-1-1-03', 'L-1'],
    ['HQZJ-Z09-R077-L01', 'HQZJ-Z09'],
    ['A1-02', 'A1'],
    ['A1.1', 'A1.1'],
  ])('재고위치 %s 의 구역은 %s 이다', (place, zone) => {
    expect(zoneNameOf(place)).toBe(zone);
  });

  it('구역마다 아직 피킹할 자재 종류를 센다', () => {
    const rows = itemRowsOf(
      [line(1, 'K-45-1-01'), line(2, 'K-45-1-02', 100), line(3, 'A-2-1-01'), line(4, null)],
      [],
    );

    expect(zonesOf(rows, placeOf)).toEqual([
      { name: 'A-2', left: 1 },
      { name: 'K-45', left: 1 },
    ]);
  });
});

describe('rangeSelected', () => {
  const names = ['K-43', 'K-44', 'K-45', 'K-46', 'L-1'];

  it('처음 칸부터 마지막 칸까지 순서대로 고르고, 이미 고른 칸은 남긴다', () => {
    expect([...rangeSelected(names, new Set(['L-1']), 'K-43', 'K-45')].sort()).toEqual([
      'K-43',
      'K-44',
      'K-45',
      'L-1',
    ]);
  });

  it('거꾸로 끌어도 그 사이를 고른다', () => {
    expect(rangeSelected(names, new Set(), 'K-45', 'K-44')).toEqual(new Set(['K-44', 'K-45']));
  });

  it('고른 칸에서 시작하면 그 사이의 선택을 푼다', () => {
    expect(rangeSelected(names, new Set(names), 'K-44', 'K-46')).toEqual(new Set(['K-43', 'L-1']));
  });
});

describe('nextRowAfter', () => {
  const rows = itemRowsOf(
    [line(1, 'A-1-1-01'), line(2, 'K-44-1-08', 100), line(3, 'K-44-1-09'), line(4, 'L-1-1-01')],
    [],
  );

  it('방금 피킹한 위치 다음 자재를 고른다', () => {
    expect(nextRowAfter(rows, 'K-44-1-08')?.target.itemId).toBe(3);
  });

  it('뒤에 남은 자재가 없으면 맨 앞으로 돌아간다', () => {
    expect(nextRowAfter(rows, 'P-1-1-01')?.target.itemId).toBe(1);
  });

  it('아직 피킹한 것이 없으면 목록 맨 위 자재를 고른다', () => {
    expect(nextRowAfter(rows, null)?.target.itemId).toBe(1);
  });
});

const picking = (terminalId: number, ...names: string[]) => ({
  terminalId,
  workerNo: String(terminalId),
  zones: names,
});
const namesFor = (...args: Parameters<typeof zonesToHelpOf>) =>
  zonesToHelpOf(...args).map(({ name }) => name);

describe('도울 구역 추천', () => {
  it('다른 기기가 고르지 않은 구역을 먼저, 그 안에서 많이 남은 순으로 보인다', () => {
    const zones = [
      { name: 'A-01', left: 3 },
      { name: 'K-45', left: 17 },
      { name: 'K-47', left: 14 },
      { name: 'L-1', left: 9 },
      { name: 'T-1', left: 0 },
    ];

    expect(namesFor(zones, [picking(8, 'K-45', 'K-47')], 7)).toEqual([
      'L-1',
      'A-01',
      'K-45',
      'K-47',
    ]);
  });

  it('남은 구역이 모두 작업 중이면 한 사람 몫이 많은 구역부터 보인다', () => {
    const zones = [
      { name: 'K-45', left: 20 },
      { name: 'K-47', left: 14 },
      { name: 'T-1', left: 0 },
    ];

    expect(namesFor(zones, [picking(8, 'K-45'), picking(9, 'K-47')], 7)).toEqual(['K-45', 'K-47']);
    expect(
      namesFor(zones, [picking(8, 'K-45'), picking(9, 'K-47'), picking(10, 'K-45')], 7),
    ).toEqual(['K-47', 'K-45']);
  });

  it('함께 구역을 끝낸 기기마다 맨 위 구역이 다르다', () => {
    const zones = [
      { name: 'A-01', left: 9 },
      { name: 'K-45', left: 17 },
      { name: 'K-47', left: 14 },
      { name: 'T-1', left: 0 },
      { name: 'T-2', left: 0 },
      { name: 'T-3', left: 0 },
    ];
    const selections = [
      picking(4, 'K-45'),
      picking(7, 'T-1'),
      picking(8, 'T-2'),
      picking(9, 'T-3'),
    ];

    expect([7, 8, 9].map((mine) => namesFor(zones, selections, mine)[0])).toEqual([
      'K-47',
      'A-01',
      'K-45',
    ]);
  });

  it('남은 구역이 없으면 비운다', () => {
    expect(namesFor([{ name: 'T-1', left: 0 }], [picking(8, 'T-1')], 9)).toEqual([]);
  });
});
