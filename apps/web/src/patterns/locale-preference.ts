import { LOCALES, resolveLocale, type Locale } from '@omf-mes/i18n';

import type { LocalizedLabel } from './localized-label';

export const LOCALE_STORAGE_KEY = 'omf-mes.shell.locale';

const isLocale = (value: string): value is Locale => Object.hasOwn(LOCALES, value);

export const LOCALE_CHOICE: LocalizedLabel = { label: '언어', labelVi: 'Ngôn ngữ' };

export const LOCALE_NAMES: Record<Locale, string> = {
  ko: '한국어',
  vi: 'Tiếng Việt',
};

export const storedLocale = (): Locale | null => {
  try {
    const raw = globalThis.localStorage.getItem(LOCALE_STORAGE_KEY);

    return raw !== null && isLocale(raw) ? raw : null;
  } catch {
    return null;
  }
};

export const rememberLocale = (locale: Locale): void => {
  try {
    globalThis.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
  }
};

export const startingLocale = (): Locale =>
  storedLocale() ?? resolveLocale(globalThis.navigator.languages);
