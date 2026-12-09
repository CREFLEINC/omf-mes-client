import { activeLocale, LOCALES, type Locale } from '@omf-mes/i18n';

import { LOCALE_CHOICE, LOCALE_NAMES, rememberLocale } from './locale-preference';
import { localizedLabel } from './localized-label';
import { Select } from './select';

/* 접근명(`LOCALE_CHOICE`)과 언어 이름(`LOCALE_NAMES`)은 저장 장치 파일이 갖는다 — POP 설정 탭도 같은 것을 쓴다. */
export { LOCALE_CHOICE } from './locale-preference';

interface LocaleSelectProps {
  /**
   * 고른 뒤 화면을 다시 세우는 일. 기본은 새로고침이다.
   *
   * ⚠ **시험에서만 갈아 끼운다.** jsdom 은 `location.reload` 를 구현하지 않아, 진짜를 부르면
   * 시험 출력에 「Not implemented」가 섞여 **진짜 오류와 구별되지 않는다.**
   */
  reload?: () => void;
}

const reloadPage = (): void => {
  globalThis.location.reload();
};

/**
 * 화면 언어를 고르는 칸 — **상단 바의 로그아웃 옆**(#1113)과 **로그인 화면 오른쪽 위**(#1126).
 *
 * ⭐ **고르면 새로고침한다.** 세션 도중 전환을 만들지 않는 까닭은 `patterns/locale-preference.ts`
 * 에 적혀 있다 — 소비 형태가 모듈 최상위 붙잡기라, 다시 세우지 않으면 **이미 붙잡은 자리만
 * 옛 언어로 남아** 한 화면에 두 언어가 섞인다. 반쯤 바뀐 화면이 안 바뀐 화면보다 나쁘다.
 *
 * ⚠ **같은 언어를 다시 고르면 아무것도 하지 않는다.** 새로고침은 사람이 보고 있던 것을 버리는
 * 일이라, 바뀌는 것이 없는데 치르게 하지 않는다.
 *
 * ⭐ **로그인 화면도 이 칸을 쓴다 — 그래서 `app/` 이 아니라 `patterns/` 에 산다**(#1126).
 * 로그인은 셸을 쓰지 않는 유일한 화면이라(`ko/login.ts`) 상단 바가 없고, `screens/` 는 `app/`
 * 을 부를 수 없다(`dep:check` 의 `app-inner-direction`). 두 자리가 **같은 부품**을 써야 고를
 * 언어의 이름이 갈리지 않는다.
 *
 * ⚠ **그 화면에서는 카드보다 앞에 선다 — 칸을 치기 전에 만나는 자리다.** 고르면 새로고침하므로
 * 폼 아래에 두면 이미 친 값을 잃는다.
 */
export const LocaleSelect = ({ reload = reloadPage }: LocaleSelectProps) => {
  const current = activeLocale();

  return (
    <Select
      size="sm"
      aria-label={localizedLabel(LOCALE_CHOICE)}
      value={current}
      options={Object.keys(LOCALES).map((locale) => ({
        value: locale,
        label: LOCALE_NAMES[locale as Locale],
      }))}
      onChange={(value) => {
        if (value === current || !Object.hasOwn(LOCALES, value)) return;

        rememberLocale(value as Locale);
        reload();
      }}
    />
  );
};
