import { describe, expect, it } from 'vitest';

import { ALWAYS_VISIBLE_SCREEN_CODES, toWebAccess } from './web-access';
import { WEB_SCREENS } from './web-screen-catalog';

const pathOf = (code: string): string => {
  const screen = WEB_SCREENS.find((entry) => entry.code === code);

  if (screen === undefined) throw new Error(`대응표에 ${code} 가 없습니다.`);

  return screen.path;
};

const USERS_ROLES = pathOf('W-CO-02');
const WAREHOUSE_LOCATION = pathOf('W-06-07');
const DASHBOARD = pathOf('W-CO-05');
const PASSWORD_CHANGE = pathOf('W-CO-10');

describe('toWebAccess', () => {
  describe('권한 목록을 받지 못했을 때', () => {
    it('판정하지 않는다 — 무엇이든 보인다', () => {
      const access = toWebAccess(undefined);

      expect(access.state).toBe('unknown');
      expect(access.allows(USERS_ROLES)).toBe(true);
      expect(access.allows(WAREHOUSE_LOCATION)).toBe(true);
    });
  });

  describe('권한 목록을 받았을 때', () => {
    it('가진 코드의 화면만 보인다', () => {
      const access = toWebAccess(['W-CO-02']);

      expect(access.state).toBe('ready');
      expect(access.allows(USERS_ROLES)).toBe(true);
      expect(access.allows(WAREHOUSE_LOCATION)).toBe(false);
    });

    it('빈 배열이면 예외 말고는 아무것도 보이지 않는다', () => {
      const access = toWebAccess([]);

      expect(access.state).toBe('ready');
      expect(access.allows(USERS_ROLES)).toBe(false);
      expect(access.allows(WAREHOUSE_LOCATION)).toBe(false);
    });

    it('늘 보이는 화면 둘은 권한이 없어도 보인다', () => {
      const access = toWebAccess([]);

      expect(access.allows(DASHBOARD)).toBe(true);
      expect(access.allows(PASSWORD_CHANGE)).toBe(true);
    });

    it('대응표에 없는 주소는 막지 않는다', () => {
      expect(toWebAccess([]).allows('/syn/not-in-catalog')).toBe(true);
    });

    it('뗀 탭은 묶음 화면의 코드로 판정한다', () => {
      expect(toWebAccess(['W-06-10']).allows('/master-data/erp-inbound')).toBe(true);
      expect(toWebAccess(['W-06-12']).allows('/master-data/erp-inbound')).toBe(false);
    });
  });

  it('합친 탭은 두 화면 코드 중 하나만 있어도 보이고, 둘 다 없으면 막는다', () => {
    const merged = '/production/material-issue-requests';

    expect(toWebAccess(['W-02-10']).allows(merged)).toBe(true);
    expect(toWebAccess(['W-02-11']).allows(merged)).toBe(true);
    expect(toWebAccess(['W-02-12']).allows(merged)).toBe(false);
  });

  it('늘 보이는 화면은 둘뿐이고 둘 다 대응표에 있다', () => {
    expect(ALWAYS_VISIBLE_SCREEN_CODES).toEqual(['W-CO-05', 'W-CO-10']);

    for (const code of ALWAYS_VISIBLE_SCREEN_CODES) {
      expect(WEB_SCREENS.some((screen) => screen.code === code)).toBe(true);
    }
  });
});
