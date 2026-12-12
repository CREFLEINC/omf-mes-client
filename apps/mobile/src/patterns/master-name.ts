import { activeLocale, type Locale } from '@omf-mes/i18n';

interface LocalizedName {
  nameKo?: string | null;
  nameVi?: string | null;
}

const FIELD: Record<Locale, keyof LocalizedName> = {
  ko: 'nameKo',
  vi: 'nameVi',
};

export const masterName = (names: LocalizedName, original: string): string =>
  names[FIELD[activeLocale()]] ?? original;
