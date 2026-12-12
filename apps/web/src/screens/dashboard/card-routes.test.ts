import { describe, expect, it } from 'vitest';

import { CARD_ROUTES, cardPathOf, type CardRouteTable } from './card-routes';

const axes = (search: string): URLSearchParams => new URLSearchParams(search);

describe('CARD_ROUTES', () => {
  it('지표 코드가 확정되기 전까지 비어 있다', () => {
    expect(Object.keys(CARD_ROUTES)).toEqual([]);
  });
});

describe('cardPathOf', () => {
  const routes: CardRouteTable = { SAMPLE_METRIC: '/equipment/sample' };

  it('표에 없는 코드는 null이다 — 없음을 값으로 낸다', () => {
    expect(cardPathOf('SAMPLE_UNKNOWN', axes(''), routes)).toBeNull();
  });

  it('빈 코드는 표를 뒤지지 않는다', () => {
    expect(cardPathOf('', axes(''), { '': '/somewhere' })).toBeNull();
  });

  it('줄이 생기면 그것만으로 열기가 산다', () => {
    expect(cardPathOf('SAMPLE_METRIC', axes(''), routes)).toBe('/equipment/sample');
  });

  it('기준 축을 주소에 실어 넘긴다', () => {
    expect(cardPathOf('SAMPLE_METRIC', axes('baseDate=2026-08-24'), routes)).toBe(
      '/equipment/sample?baseDate=2026-08-24',
    );
  });
});
