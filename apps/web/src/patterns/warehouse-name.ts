import { activeLocale } from '@omf-mes/i18n';

const HANGUL = /[가-힣]/u;

export const warehouseLocalName = (name: string): string => {
  const [korean = '', vietnamese = '', ...rest] = name.split('_').map((part) => part.trim());
  if (rest.length > 0 || vietnamese === '') return name;
  if (!HANGUL.test(korean) || HANGUL.test(vietnamese)) return name;

  return activeLocale() === 'vi' ? vietnamese : korean;
};
