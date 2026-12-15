import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders } from '../../../test/api-harness';
import { scopeLines, useProcessLineIds } from './process-lines';

const lines = [
  { id: 1, name: '사출 1' },
  { id: 2, name: '사출 2' },
  { id: 3, name: '조립 1' },
  { id: 4, name: '시험 라인' },
];

describe('scopeLines — 라우팅 공정에 맞는 라인만', () => {
  it('공정 설비가 있는 라인만 보이고, 모든 라인을 켜면 다 보인다', () => {
    const matched = new Set([1, 2]);

    expect(scopeLines(lines, matched, false)).toEqual({
      shown: [lines[0], lines[1]],
      canNarrow: true,
    });
    expect(scopeLines(lines, matched, true)).toEqual({ shown: lines, canNarrow: true });
  });

  it('맞는 라인이 없거나 모두 맞거나 아직 모르면 거르지 않는다', () => {
    expect(scopeLines(lines, new Set([9]), false)).toEqual({ shown: lines, canNarrow: false });
    expect(scopeLines(lines, new Set([1, 2, 3, 4]), false)).toEqual({
      shown: lines,
      canNarrow: false,
    });
    expect(scopeLines(lines, undefined, false)).toEqual({ shown: lines, canNarrow: false });
  });
});

describe('useProcessLineIds', () => {
  it('공정마다 공장 설비를 물어 그 설비가 놓인 라인을 모은다', async () => {
    const asked: URL[] = [];
    const Probe = () => {
      const query = useProcessLineIds(7, [21, 22, 21]);

      return <p>{query.data === undefined ? '받는 중' : [...query.data].sort().join(',')}</p>;
    };
    renderWithProviders(<Probe />, {
      fetch: async (request) => {
        const url = new URL(request.url);
        asked.push(url);
        const processId = url.searchParams.get('processId');
        const items =
          processId === '21'
            ? [
                { equipmentId: 1, productionLineId: 1 },
                { equipmentId: 2, productionLineId: null },
              ]
            : [{ equipmentId: 3, productionLineId: 2 }];

        return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
      },
    });

    expect(await screen.findByText('1,2')).toBeVisible();
    expect(asked.map((url) => url.searchParams.get('processId')).sort()).toEqual(['21', '22']);
    expect(asked.every((url) => url.searchParams.get('plantId') === '7')).toBe(true);
  });
});
