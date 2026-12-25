import { describe, expect, it } from 'vitest';

import {
  canCloseScreen,
  closeOpenScreen,
  closeOtherScreens,
  parseOpenScreens,
  screenEntryOf,
  withOpenScreen,
  type OpenScreen,
} from './open-screens';

const PROGRESS = '/production/work-order-progress';
const CLOSE = '/production/work-order-close';
const ISSUE_HUB = '/production/material-issue-requests';

const screens: readonly OpenScreen[] = [
  { key: PROGRESS, href: `${PROGRESS}?workOrderId=50` },
  { key: ISSUE_HUB, href: '/logistics/supplier-return' },
  { key: CLOSE, href: CLOSE },
];

describe('screenEntryOf', () => {
  it('탭 묶음 화면의 어느 탭 주소든 메뉴 하나로 본다', () => {
    expect(screenEntryOf('/logistics/supplier-return')?.to).toBe(ISSUE_HUB);
    expect(screenEntryOf(ISSUE_HUB)?.to).toBe(ISSUE_HUB);
  });

  it('하위 주소는 그 메뉴로 보고 메뉴에 없는 주소는 탭을 만들지 않는다', () => {
    expect(screenEntryOf('/production/production-orders/PO-1')?.to).toBe(
      '/production/production-orders',
    );
    expect(screenEntryOf('/system/password-change')).toBeNull();
  });
});

describe('withOpenScreen', () => {
  it('처음 연 화면은 끝에 붙이고 이미 연 화면은 자리를 지킨 채 주소만 바꾼다', () => {
    expect(withOpenScreen(screens, '/dashboard', '/dashboard').map((screen) => screen.key)).toEqual(
      [PROGRESS, ISSUE_HUB, CLOSE, '/dashboard'],
    );
    expect(withOpenScreen(screens, PROGRESS, `${PROGRESS}?tab=close`)).toEqual([
      { key: PROGRESS, href: `${PROGRESS}?tab=close` },
      screens[1],
      screens[2],
    ]);
  });

  it('주소가 같으면 같은 목록을 돌려준다', () => {
    expect(withOpenScreen(screens, CLOSE, CLOSE)).toBe(screens);
  });
});

describe('closeOpenScreen', () => {
  it('보고 있지 않은 화면을 닫으면 이동하지 않는다', () => {
    expect(closeOpenScreen(screens, CLOSE, PROGRESS)).toEqual({
      screens: [screens[0], screens[1]],
      nextHref: null,
    });
  });

  it('보던 화면을 닫으면 오른쪽 화면으로, 오른쪽이 없으면 왼쪽 화면으로 이동한다', () => {
    expect(closeOpenScreen(screens, PROGRESS, PROGRESS).nextHref).toBe(
      '/logistics/supplier-return',
    );
    expect(closeOpenScreen(screens, CLOSE, CLOSE).nextHref).toBe('/logistics/supplier-return');
  });

  it('하나 남은 보던 화면은 닫지 않는다', () => {
    const only = [screens[0] as OpenScreen];

    expect(closeOpenScreen(only, PROGRESS, PROGRESS)).toEqual({ screens: only, nextHref: null });
    expect(canCloseScreen(only, PROGRESS, PROGRESS)).toBe(false);
    expect(canCloseScreen(only, PROGRESS, null)).toBe(true);
  });
});

describe('closeOtherScreens', () => {
  it('보던 화면만 남긴다', () => {
    expect(closeOtherScreens(screens, ISSUE_HUB)).toEqual([screens[1]]);
  });
});

describe('parseOpenScreens', () => {
  const stored = (userId: number, list: unknown): string =>
    JSON.stringify({ userId, screens: list });

  it('다른 사용자가 남긴 목록은 읽지 않는다', () => {
    expect(parseOpenScreens(stored(1, screens), 1)).toEqual(screens);
    expect(parseOpenScreens(stored(1, screens), 2)).toEqual([]);
  });

  it('메뉴와 맞지 않는 주소, 바깥 주소, 겹친 화면은 버린다', () => {
    expect(
      parseOpenScreens(
        stored(1, [
          screens[0],
          { key: PROGRESS, href: PROGRESS },
          { key: CLOSE, href: PROGRESS },
          { key: CLOSE, href: '//example.invalid/production/work-order-close' },
          { key: '/unknown', href: '/unknown' },
          'broken',
        ]),
        1,
      ),
    ).toEqual([screens[0]]);
    expect(parseOpenScreens('{', 1)).toEqual([]);
    expect(parseOpenScreens(null, 1)).toEqual([]);
  });
});
