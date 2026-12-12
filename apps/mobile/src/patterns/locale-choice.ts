import { LOCALES, type Locale } from '@omf-mes/i18n';

import { readLocal, removeLocal, writeLocal } from './local-store';

const KEY = 'locale';

export const loadLocaleChoice = async (): Promise<Locale | null> => {
  try {
    const saved = await readLocal(KEY);

    return saved !== null && Object.hasOwn(LOCALES, saved) ? (saved as Locale) : null;
  } catch {
    return null;
  }
};

export const saveLocaleChoice = (locale: Locale | null): Promise<void> =>
  locale === null ? removeLocal(KEY) : writeLocal(KEY, locale);
