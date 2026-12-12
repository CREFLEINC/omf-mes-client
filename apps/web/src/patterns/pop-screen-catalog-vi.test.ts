import { setLocale } from '@omf-mes/i18n';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { POP_SCREENS, POP_SCREEN_GROUPS } from './pop-screen-catalog';

const HANGUL = /[가-힣]/u;

describe('POP 화면 이름표 — 베트남어', () => {
  beforeAll(() => {
    setLocale('vi');
  });

  afterAll(() => {
    setLocale('ko');
  });

  it('묶음 이름에 한국어가 남지 않는다', () => {
    const left = POP_SCREEN_GROUPS.map((group) => group.name).filter((name) => HANGUL.test(name));

    expect(left).toEqual([]);
  });

  it('화면 이름에 한국어가 남지 않는다', () => {
    const left = POP_SCREENS.map((screen) => screen.name).filter((name) => HANGUL.test(name));

    expect(left).toEqual([]);
  });

  it('언어를 되돌리면 같은 목록이 한국어 이름으로 읽힌다', () => {
    setLocale('ko');
    const groups = POP_SCREEN_GROUPS.map((group) => group.name);
    setLocale('vi');

    expect(groups).toEqual(['창고', '생산', '품질', '출하']);
  });
});
