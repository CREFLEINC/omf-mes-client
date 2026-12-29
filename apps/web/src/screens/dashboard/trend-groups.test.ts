import { describe, expect, it } from 'vitest';

import { GROUP_COLOR_COUNT, toTrendGroupPalette } from './trend-groups';

const group = (itemGroupCode: string | null, totalQty: number) => ({
  itemGroupCode,
  itemGroupName: itemGroupCode === null ? null : `${itemGroupCode} 이름`,
  totalQty,
});

describe('toTrendGroupPalette', () => {
  it('서버가 제품군별 수량을 주지 않으면 null이다', () => {
    expect(toTrendGroupPalette([{ groups: null }, { groups: null }])).toBeNull();
    expect(toTrendGroupPalette([])).toBeNull();
  });

  it('수량 순위가 바뀌어도 제품군의 색은 그대로다', () => {
    const before = toTrendGroupPalette([{ groups: [group('A', 10), group('B', 90)] }]);
    const after = toTrendGroupPalette([{ groups: [group('B', 5), group('A', 80)] }]);

    expect(before?.colorOf('A')).toBe(after?.colorOf('A'));
    expect(before?.colorOf('B')).toBe(after?.colorOf('B'));
    expect(before?.colorOf('A')).not.toBe(before?.colorOf('B'));
  });

  it('색 수를 넘는 제품군은 수량이 적은 것부터 기타로 합치고, 하루 합은 그대로다', () => {
    const groups = Array.from({ length: GROUP_COLOR_COUNT + 2 }, (_, index) =>
      group(`G${String(index)}`, 100 - index),
    );
    const palette = toTrendGroupPalette([{ groups: [...groups, group(null, 7)] }]);
    const segments = palette?.segmentsOf({ groups: [...groups, group(null, 7)] }) ?? [];

    expect(palette?.series).toHaveLength(GROUP_COLOR_COUNT + 2);
    expect(palette?.colorOf('G6')).toBe(palette?.colorOf('G7'));
    expect(palette?.colorOf('G6')).not.toBe(palette?.colorOf(null));
    expect(segments.reduce((sum, segment) => sum + segment.qty, 0)).toBe(
      groups.reduce((sum, entry) => sum + entry.totalQty, 7),
    );
  });

  it('추이에 수량이 없는 제품군은 색이 없다', () => {
    const palette = toTrendGroupPalette([{ groups: [group('A', 10), group('B', 0)] }]);

    expect(palette?.colorOf('B')).toBeUndefined();
    expect(palette?.colorOf('C')).toBeUndefined();
    expect(palette?.colorOf(null)).toBeUndefined();
  });
});
