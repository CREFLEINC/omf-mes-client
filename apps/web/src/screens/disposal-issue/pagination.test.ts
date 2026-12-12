import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { toPageView } from './pagination';

const t = messages.disposalIssue;

describe('toPageView', () => {
  it('보고 있는 범위와 전체 건수를 낸다', () => {
    const view = toPageView({ page: 2, size: 50, total: 120 }, 50);

    expect(view.rangeLabel).toBe(t.pageNav.range(51, 100, 120));
    expect(view.totalPages).toBe(3);
    expect(view.canPrev).toBe(true);
    expect(view.canNext).toBe(true);
  });

  it('첫 쪽에서는 이전으로 갈 수 없다', () => {
    const view = toPageView({ page: 1, size: 50, total: 120 }, 50);

    expect(view.canPrev).toBe(false);
    expect(view.canNext).toBe(true);
  });

  it('마지막 쪽에서는 다음으로 갈 수 없다', () => {
    const view = toPageView({ page: 3, size: 50, total: 120 }, 20);

    expect(view.canNext).toBe(false);
    expect(view.rangeLabel).toBe(t.pageNav.range(101, 120, 120));
  });

  it('결과가 없으면 전체 건수만 낸다', () => {
    expect(toPageView({ page: 1, size: 50, total: 0 }, 0).rangeLabel).toBe(t.pageNav.totalOnly(0));
  });

  it('쪽 밖을 가른다', () => {
    expect(toPageView({ page: 9, size: 50, total: 120 }, 0).isBeyondLast).toBe(true);
    expect(toPageView({ page: 1, size: 50, total: 0 }, 0).isBeyondLast).toBe(false);
    expect(toPageView({ page: 3, size: 50, total: 120 }, 20).isBeyondLast).toBe(false);
  });

  it('쪽 크기가 0이어도 계산이 깨지지 않는다', () => {
    const view = toPageView({ page: 0, size: 0, total: 0 }, 0);

    expect(view.page).toBe(1);
    expect(view.totalPages).toBe(0);
    expect(Number.isFinite(view.totalPages)).toBe(true);
  });
});
