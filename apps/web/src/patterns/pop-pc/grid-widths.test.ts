import { describe, expect, it } from 'vitest';

import {
  gridWidths,
  holdOthers,
  NO_SAVED,
  parseSaved,
  releaseColumn,
  type ColumnNeed,
} from './grid-widths';

const need = (key: string, base: number | undefined, content: number): ColumnNeed => ({
  key,
  base,
  content,
  isControl: false,
});
const sum = (widths: number[]): number => widths.reduce((total, width) => total + width, 0);
const LIST = [need('code', 100, 160), need('name', undefined, 200), need('qty', 90, 40)];

describe('gridWidths', () => {
  it('정한 폭보다 긴 값에 맞춰 넓히고 남는 폭은 이름 열이 받는다', () => {
    expect(gridWidths(LIST, NO_SAVED, 1000)).toEqual([160, 750, 90]);
  });

  it('자리가 모자라면 값이 짧은 열의 여유부터 줄이고 값은 자르지 않는다', () => {
    expect(gridWidths(LIST, NO_SAVED, 420)).toEqual([160, 200, 60]);
    expect(gridWidths(LIST, NO_SAVED, 300)).toEqual([160, 200, 40]);
  });

  it('이름 열이 없으면 남는 폭을 모두 나눠 받는다', () => {
    const widths = gridWidths(
      [need('a', 100, 0), need('b', 100, 0), need('c', 100, 0)],
      NO_SAVED,
      1000,
    );

    expect(sum(widths)).toBe(1000);
  });

  it('끌어 바꾼 뒤에는 다른 열 폭이 움직이지 않는다', () => {
    const start = holdOthers(LIST, NO_SAVED, gridWidths(LIST, NO_SAVED, 1000));

    expect(gridWidths(LIST, { ...start, dragged: { qty: 200 } }, 1000)).toEqual([160, 750, 200]);
    expect(gridWidths(LIST, { ...start, dragged: { code: 60 } }, 1000)).toEqual([60, 750, 90]);
  });
});

describe('releaseColumn', () => {
  it('마지막으로 끈 열을 되돌리면 처음 배치로 돌아간다', () => {
    const saved = { dragged: { qty: 200 }, held: { name: 750 } };

    expect(releaseColumn(saved, 'qty')).toEqual(NO_SAVED);
    expect(releaseColumn({ ...saved, dragged: { qty: 200, code: 60 } }, 'qty')).toEqual({
      dragged: { code: 60 },
      held: { name: 750 },
    });
  });
});

describe('parseSaved', () => {
  it('깨진 저장값은 버린다', () => {
    expect(parseSaved('{')).toEqual(NO_SAVED);
    expect(parseSaved('null')).toEqual(NO_SAVED);
    expect(parseSaved('{"dragged":{"a":"x","b":5000}}')).toEqual({ dragged: { b: 960 }, held: {} });
  });
});
