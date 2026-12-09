import { setLocale } from '@omf-mes/i18n';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { POP_SCREENS, POP_SCREEN_GROUPS } from './pop-screen-catalog';

/**
 * 묶음 · 화면 이름이 **단말 언어를 따르는지**를 베트남어로 잰다.
 *
 * 한국어로만 재면 이름을 코드에 박아 두어도 초록이다 — 실제로 베트남어 단말에서 묶음 4개와 화면 이름 13개가
 * 한국어로 나왔다(작업자 관점 점검 2026-12-09). 이름은 읽을 때 고른 언어로 읽으므로 언어만 바꿔 다시 읽는다.
 */
const HANGUL = /[가-힣]/u;

describe('POP 화면 이름표 — 베트남어', () => {
  beforeAll(() => {
    setLocale('vi');
  });

  /* 고른 언어는 모듈 하나가 든 전역이다 — 두고 나가면 뒤에 도는 시험이 베트남어로 돈다. */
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
