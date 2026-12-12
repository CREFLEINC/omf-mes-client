import { describe, expect, it } from 'vitest';

import {
  SCREEN_ROUTES,
  describeScreenOpenBlock,
  judgeScreenOpen,
  screenPathOf,
  type ScreenRouteTable,
} from './screen-routes';

const filled: ScreenRouteTable = { 'SYN-SCREEN-01': '/logistics/synthetic-screen' };

describe('SCREEN_ROUTES', () => {
  it('빈 표다', () => {
    expect(Object.keys(SCREEN_ROUTES)).toHaveLength(0);
  });
});

describe('screenPathOf', () => {
  it('표에 있으면 주소를 낸다', () => {
    expect(screenPathOf('SYN-SCREEN-01', filled)).toBe('/logistics/synthetic-screen');
  });

  it('표에 없으면 null이다', () => {
    expect(screenPathOf('SYN-SCREEN-99', filled)).toBeNull();
  });

  it('빈 화면 ID는 표를 뒤지지 않는다', () => {
    expect(screenPathOf('', { ...filled, '': '/logistics/synthetic-screen' })).toBeNull();
  });
});

describe('judgeScreenOpen', () => {
  it('빈 표에서는 열리지 않는다', () => {
    expect(judgeScreenOpen('SYN-SCREEN-01', SCREEN_ROUTES)).toEqual({ kind: 'unmapped' });
  });

  it('표를 채우면 열린다', () => {
    expect(judgeScreenOpen('SYN-SCREEN-01', filled)).toEqual({
      kind: 'open',
      path: '/logistics/synthetic-screen',
    });
  });

  it('화면 ID가 없으면 그 사실을 낸다', () => {
    expect(judgeScreenOpen('', filled)).toEqual({ kind: 'noScreenId' });
  });
});

describe('describeScreenOpenBlock', () => {
  const texts = { noScreenId: '화면 ID가 오지 않았습니다', unmapped: '이 앱에 그 화면이 없습니다' };

  it('두 갈래가 서로 다른 글자를 낸다', () => {
    expect(describeScreenOpenBlock({ kind: 'noScreenId' }, texts)).toBe(texts.noScreenId);
    expect(describeScreenOpenBlock({ kind: 'unmapped' }, texts)).toBe(texts.unmapped);
  });

  it('부르는 쪽이 준 문면을 그대로 쓴다', () => {
    const other = { noScreenId: '다른 주어의 문면', unmapped: '다른 주어의 문면 2' };

    expect(describeScreenOpenBlock({ kind: 'unmapped' }, other)).toBe(other.unmapped);
  });
});
