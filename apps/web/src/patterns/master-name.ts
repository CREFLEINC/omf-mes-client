import { activeLocale, type Locale, messages } from '@omf-mes/i18n';

interface LocalizedName {
  nameKo?: string | null;
  nameVi?: string | null;
}

const FIELD: Record<Locale, keyof LocalizedName> = {
  ko: 'nameKo',
  vi: 'nameVi',
};

export const masterName = (names: LocalizedName, original: string): string => {
  const localized = names[FIELD[activeLocale()]]?.trim() ?? '';

  return localized === '' ? original : localized;
};

export const localName = <T extends string | null | undefined>(
  name: T,
  nameVi: string | null | undefined,
): T | string => {
  const localized = masterName({ nameVi }, '');

  return localized === '' ? name : localized;
};

interface CodeValueLike extends LocalizedName {
  code: string;
  codeName: string;
}

export const codeValueName = (groupCode: string, value: CodeValueLike): string => {
  const serverVi = value.nameVi?.trim() ?? '';
  const nameVi = serverVi === '' ? messages.codeValueNames[groupCode]?.[value.code] : serverVi;

  return masterName({ nameKo: value.nameKo, nameVi }, value.codeName);
};
