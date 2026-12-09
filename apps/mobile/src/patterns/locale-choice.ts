import { LOCALES, type Locale } from '@omf-mes/i18n';

import { readLocal, removeLocal, writeLocal } from './local-store';

const KEY = 'locale';

/**
 * 앱 설정에서 고른 언어. 고른 적이 없으면 null - 그때는 기기 언어를 따른다.
 *
 * 전에는 기기의 시스템 언어만 따랐다(PDA 사용성 점검 2-8). 기기 언어가 영어 등 우리가 내지 않는 언어면 한국어로
 * 뜨는데, 그 기기를 쓰는 사람이 앱 안에서 바꿀 길이 없었다.
 */
export const loadLocaleChoice = async (): Promise<Locale | null> => {
  try {
    const saved = await readLocal(KEY);

    /* in 은 프로토타입까지 본다. 적힌 값이 우리가 내는 묶음일 때만 받는다. */
    return saved !== null && Object.hasOwn(LOCALES, saved) ? (saved as Locale) : null;
  } catch {
    /* 못 읽으면 기기 언어로 뜬다 - 언어 때문에 앱이 안 뜨면 안 된다. */
    return null;
  }
};

/** null 이면 고른 것을 지운다 - 다시 기기 언어를 따른다. */
export const saveLocaleChoice = (locale: Locale | null): Promise<void> =>
  locale === null ? removeLocal(KEY) : writeLocal(KEY, locale);
