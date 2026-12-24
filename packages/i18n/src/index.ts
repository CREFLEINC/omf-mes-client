import { ko, type Messages } from './ko';
import { vi } from './vi';

export { ko, type Messages } from './ko';
export { vi } from './vi';
export type { ReasonDetail } from './ko/erp-work-order-flow';

export const LOCALES = { ko, vi } as const;

export type Locale = keyof typeof LOCALES;

export const LOCALE_NAMES: Record<Locale, string> = { ko: '한국어', vi: 'Tiếng Việt' };
export const LOCALE_WORD: Record<Locale, string> = { ko: '언어', vi: 'Ngôn ngữ' };

const FALLBACK: Locale = 'ko';

let active: Locale = FALLBACK;

export const resolveLocale = (preferred: readonly string[]): Locale => {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];

    if (base !== undefined && Object.hasOwn(LOCALES, base)) {
      return base as Locale;
    }
  }

  return FALLBACK;
};

export const activeLocale = (): Locale => active;

export const setLocale = (locale: Locale): void => {
  active = locale;
};

export const packageUnitLabel = (unit: { uomCode: string; uomName?: string | null }): string => {
  const code = unit.uomCode.trim();
  const name = unit.uomName?.trim() ?? '';

  return active === 'vi' ? code || name : name || code;
};

export const messages: Messages = new Proxy({} as Messages, {
  get: (_target, key) => LOCALES[active][key as keyof Messages],
  has: (_target, key) => key in LOCALES[active],
  ownKeys: () => Reflect.ownKeys(LOCALES[active]),
  getOwnPropertyDescriptor: (_target, key) =>
    Reflect.getOwnPropertyDescriptor(LOCALES[active], key),
});
export { named } from './named';
