import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { lineTonnageTexts, useLineNameOf, useOrderedLines } from './process-lines';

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

describe('라인 이름 뒤 톤수', () => {
  it('톤수가 있는 설비의 라인에만 붙인다', async () => {
    const Names = () => {
      const nameOf = useLineNameOf(7);
      return (
        <p>
          {[
            { productionLineId: 1, lineName: '사출 1호기' },
            { productionLineId: 3, lineName: '조립 1' },
          ]
            .map(nameOf)
            .join(', ')}
        </p>
      );
    };
    renderWithProviders(<Names />, {
      fetch: async () =>
        jsonResponse({
          items: [
            { equipmentId: 1, processId: null, productionLineId: 1, tonnage: 120 },
            { equipmentId: 2, processId: 21, productionLineId: 3, tonnage: null },
          ],
          page: { page: 1, size: 200, total: 2 },
        }),
    });

    expect(await screen.findByText('사출 1호기 120T, 조립 1')).toBeVisible();
  });

  it('한 라인에 톤수가 여럿이면 작은 것부터 한 번씩 적는다', () => {
    expect(
      lineTonnageTexts([
        { lineId: 1, tonnage: 180 },
        { lineId: 1, tonnage: 120 },
        { lineId: 1, tonnage: 180 },
      ]).get(1),
    ).toBe('120T/180T');
  });
});

describe('useOrderedLines', () => {
  afterEach(() => vi.useRealTimers());

  const Probe = () => {
    const { lines: ordered } = useOrderedLines(7, 100, [21, 22, 21], lines);
    return (
      <>
        <p>{idsOf(ordered).join(',')}</p>
        <p>{ordered.map((line) => `${line.name} ${line.type ?? '모름'}`).join(', ')}</p>
      </>
    );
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
    expect(asked.filter((url) => url.pathname === '/mdm/equipments')).toHaveLength(1);
  });

  const processes = [
    { processId: 21, processTypeCode: 'ASSEMBLY' },
    { processId: 30, processTypeCode: 'MACHINING' },
  ];
  const server = (failing?: string) => async (request: Request) => {
    const { pathname } = new URL(request.url);
    if (pathname === failing) return jsonResponse({}, { status: 500 });
    if (pathname === '/mdm/processes') return page(processes);
    if (pathname === '/mdm/equipments')
      return page([
        { equipmentId: 1, processId: 21, productionLineId: 3 },
        { equipmentId: 2, processId: 30, productionLineId: 1 },
        { equipmentId: 3, processId: 30, productionLineId: 2 },
      ]);
    return page([]);
  };

  it('사출 설비가 있는 라인은 사출, 그 밖의 라인은 후가공으로 나눈다', async () => {
    renderWithProviders(<Probe />, { fetch: server() });
    expect(
      await screen.findByText(
        '조립 1 assembly, 조립 2 assembly, 사출 1 injection, 사출 2 injection',
      ),
    ).toBeVisible();
  });

  it('공정 유형을 불러오지 못하면 라인 유형을 정하지 않는다', async () => {
    renderWithProviders(<Probe />, { fetch: server('/mdm/processes') });
    expect(
      await screen.findByText('조립 1 모름, 조립 2 모름, 사출 1 모름, 사출 2 모름'),
    ).toBeVisible();
  });
});
