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

const ids = (own: number[], other: number[] = []) => ({ own: new Set(own), other: new Set(other) });

describe('scopeLines — 라우팅 공정에 맞는 라인만', () => {
  it('공정 설비가 있는 라인만 보이고, 모든 라인을 켜면 다 보인다', () => {
    expect(scopeLines(lines, ids([1, 2]), false)).toEqual({
      shown: [lines[0], lines[1]],
      canNarrow: true,
    });
    expect(scopeLines(lines, ids([1, 2]), true)).toEqual({ shown: lines, canNarrow: true });
  });

  it('공정 설비가 있는 라인이 없으면 다른 공정 설비가 놓인 라인만 뺀다(조립 W/O 에서 사출 라인)', () => {
    expect(scopeLines(lines, ids([], [1, 2]), false)).toEqual({
      shown: [lines[2], lines[3]],
      canNarrow: true,
    });
    expect(scopeLines(lines, ids([], [1, 2]), true)).toEqual({ shown: lines, canNarrow: true });
  });

  it('가를 근거가 없거나 모두 맞거나 아직 모르면 거르지 않는다', () => {
    const all = { shown: lines, canNarrow: false };
    expect(scopeLines(lines, ids([9]), false)).toEqual(all);
    expect(scopeLines(lines, ids([], [1, 2, 3, 4]), false)).toEqual(all);
    expect(scopeLines(lines, ids([1, 2, 3, 4]), false)).toEqual(all);
    expect(scopeLines(lines, undefined, false)).toEqual(all);
  });
});

describe('useProcessLineIds', () => {
  it('공장 설비를 받아 이 공정 라인과 다른 공정 라인으로 가른다', async () => {
    const asked: URL[] = [];
    const Probe = () => {
      const { data } = useProcessLineIds(7, [21, 22, 21]);

      return (
        <p>
          {data === undefined ? '받는 중' : `${[...data.own].join()} / ${[...data.other].join()}`}
        </p>
      );
    };
    renderWithProviders(<Probe />, {
      fetch: async (request) => {
        asked.push(new URL(request.url));
        const items = [
          { equipmentId: 1, processId: 21, productionLineId: 1 },
          { equipmentId: 2, processId: 21, productionLineId: null },
          { equipmentId: 3, processId: 22, productionLineId: 2 },
          { equipmentId: 4, processId: 30, productionLineId: 2 },
          { equipmentId: 5, processId: 30, productionLineId: 3 },
          { equipmentId: 6, processId: null, productionLineId: 4 },
        ];

        return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
      },
    });

    expect(await screen.findByText('1,2 / 3')).toBeVisible();
    expect(asked).toHaveLength(1);
    expect(asked[0]?.searchParams.get('plantId')).toBe('7');
  });
});
