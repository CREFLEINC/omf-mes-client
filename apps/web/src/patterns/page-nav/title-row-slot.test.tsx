import { describe, expect, it } from 'vitest';

import { findTitleRow } from './title-row-slot';

const HEAD = '<div class="po-board-list-head" id="head"><h2 class="pane-title">목록</h2></div>';
const MARK = '<span id="mark"></span>';

const rowIdOf = (html: string): string | null => {
  const root = document.createElement('div');
  root.innerHTML = html;
  const mark = root.querySelector('#mark');
  return mark === null ? null : (findTitleRow(mark)?.id ?? null);
};

describe('findTitleRow', () => {
  it.each([
    ['같은 카드의 제목 줄', `<section class="pane">${HEAD}<div>${MARK}</div></section>`, 'head'],
    [
      '제목이 없는 줄',
      `<section class="pane"><div class="po-board-list-head"></div>${MARK}</section>`,
      null,
    ],
    [
      '옆 상세 카드',
      `<div class="po-board-split"><section class="pane">${HEAD}</section><div>${MARK}</div></div>`,
      null,
    ],
    ['카드 안에서 연 창', `<section class="pane">${HEAD}<dialog>${MARK}</dialog></section>`, null],
    ['표보다 아래에 있는 제목 줄', `<section class="pane">${MARK}${HEAD}</section>`, null],
  ])('%s', (_name, html, expected) => {
    expect(rowIdOf(html)).toBe(expected);
  });
});
