import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { lineSelectOptions, orderLines, useOrderedLines } from './process-lines';

const lines = [
  { id: 1, code: 'I1', name: '사출 1' },
  { id: 2, code: 'I2', name: '사출 2' },
  { id: 3, code: 'A1', name: '조립 1' },
  { id: 4, code: 'A2', name: '조립 2' },
];
const work = (itemId: number, productionLineId: number | null, statusCode = 'CLOSED') => ({
  itemId,
  productionLineId,
  statusCode,
});
const idsOf = (ordered: { id: number }[]) => ordered.map((line) => line.id);

describe('orderLines — 이번 달 W/O 가 있는 라인을 먼저, 빠지는 라인은 없다', () => {
  it('같은 품목 라인, 같은 공정의 다른 품목 라인, 나머지 순서다', () => {
    const ordered = orderLines(lines, 100, [work(200, 1), work(100, 3), work(200, 3)]);

    expect(idsOf(ordered)).toEqual([3, 1, 2, 4]);
    expect(ordered.map((line) => line.recommended === true)).toEqual([true, true, false, false]);
  });

  it('취소한 W/O 와 라인 없는 W/O 는 이력으로 보지 않는다', () => {
    const ordered = orderLines(lines, 100, [work(100, 4, 'CANCELLED'), work(100, null)]);

    expect(ordered).toEqual(lines);
  });

  it('이력이 없으면 이 공정 설비 라인, 설비 공정을 모르는 라인, 다른 공정 라인 순서다', () => {
    const processLines = { own: new Set([4]), other: new Set([1, 2]) };

    expect(idsOf(orderLines(lines, 100, [], processLines))).toEqual([4, 3, 1, 2]);
    expect(idsOf(orderLines(lines, 100, [work(100, 2)], processLines))).toEqual([2, 4, 3, 1]);
  });
});

describe('lineSelectOptions', () => {
  it('추천이 있을 때만 추천 라인과 그 외 라인으로 묶는다', () => {
    expect(lineSelectOptions(lines.slice(0, 1))).toEqual([{ value: '1', label: '사출 1' }]);
    expect(lineSelectOptions(orderLines(lines.slice(0, 2), 100, [work(100, 2)]))).toEqual([
      { label: '추천 라인 (이번 달 작업지시)', options: [{ value: '2', label: '사출 2' }] },
      { label: '그 외 라인', options: [{ value: '1', label: '사출 1' }] },
    ]);
  });
});

describe('useOrderedLines', () => {
  afterEach(() => vi.useRealTimers());

  const Probe = () => {
    const { lines: ordered } = useOrderedLines(7, 100, [21, 22, 21], lines);
    return <p>{idsOf(ordered).join(',')}</p>;
  };
  const page = (items: unknown[]) =>
    jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });

  it('공정마다 W/O 이력을, 공장 설비는 한 번 물어 순서를 정한다', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T18:00:00Z') });
    const asked: URL[] = [];
    renderWithProviders(<Probe />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        asked.push(url);
        if (url.pathname === '/mdm/equipments')
          return page([
            { equipmentId: 1, processId: 21, productionLineId: 3 },
            { equipmentId: 2, processId: 30, productionLineId: 1 },
          ]);
        return page(url.searchParams.get('processId') === '22' ? [work(100, 2)] : []);
      },
    });

    expect(await screen.findByText('2,3,4,1')).toBeVisible();
    const works = asked.filter((url) => url.pathname === '/production/work-orders');
    expect(works.map((url) => url.searchParams.get('processId')).sort()).toEqual(['21', '22']);
    expect(works.every((url) => url.searchParams.get('plantId') === '7')).toBe(true);
    expect(works.every((url) => url.searchParams.get('sort') === 'plannedStartAt,desc')).toBe(true);
    // 베트남 시각으로는 이미 1월 1일이다
    expect(works[0]?.searchParams.get('plannedStartFrom')).toBe('2027-01-01T00:00:00+07:00');
    expect(works[0]?.searchParams.get('plannedStartTo')).toBe('2027-02-01T00:00:00+07:00');
    expect(asked).toHaveLength(3);
  });

  it('이력과 설비를 못 받아도 모든 라인을 등록 순서로 보인다', async () => {
    renderWithProviders(<Probe />, { fetch: async () => jsonResponse({}, { status: 500 }) });

    expect(await screen.findByText('1,2,3,4')).toBeVisible();
  });
});
