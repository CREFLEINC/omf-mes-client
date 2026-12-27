import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { useOrderedLines } from './process-lines';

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

describe('useOrderedLines', () => {
  afterEach(() => vi.useRealTimers());

  const Probe = () => {
    const { lines: ordered } = useOrderedLines(7, 100, [21, 22, 21], lines);
    return <p>{idsOf(ordered).join(',')}</p>;
  };
  const page = (items: unknown[]) =>
    jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });

  it('이번 달 이 품목의 W/O 와 공장 설비를 물어 순서를 정한다', async () => {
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
        return page([work(200, 4), work(100, 2)]);
      },
    });

    expect(await screen.findByText('2,3,4,1')).toBeVisible();
    const works = asked.filter((url) => url.pathname === '/production/work-orders');
    expect(works.map((url) => url.searchParams.get('itemId'))).toEqual(['100']);
    expect(works.every((url) => !url.searchParams.has('itemQ'))).toBe(true);
    expect(works.every((url) => url.searchParams.get('plantId') === '7')).toBe(true);
    expect(works.every((url) => url.searchParams.get('sort') === 'plannedStartAt,desc')).toBe(true);
    // 베트남 시각으로는 이미 1월 1일이다
    expect(works[0]?.searchParams.get('plannedStartFrom')).toBe('2027-01-01T00:00:00+07:00');
    expect(works[0]?.searchParams.get('plannedStartTo')).toBe('2027-02-01T00:00:00+07:00');
    expect(asked).toHaveLength(2);
  });
});
