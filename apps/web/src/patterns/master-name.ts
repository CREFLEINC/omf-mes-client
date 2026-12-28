import { masterName, messages, type LocalizedName } from '@omf-mes/i18n';

export { masterName };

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
