import type { Messages } from './ko';

export type { Messages } from './ko';
export type { ReasonDetail } from './ko/erp-work-order-flow';

export const LOCALE_NAMES = { ko: '한국어', vi: 'Tiếng Việt' } as const;

export type Locale = keyof typeof LOCALE_NAMES;

export const LOCALE_CODES = Object.keys(LOCALE_NAMES) as Locale[];
export const LOCALE_WORD: Record<Locale, string> = { ko: '언어', vi: 'Ngôn ngữ' };

export const isLocale = (value: string): value is Locale => Object.hasOwn(LOCALE_NAMES, value);

const FALLBACK: Locale = 'ko';

let active: Locale = FALLBACK;

const loaded: Partial<Record<Locale, object>> = {};

const LOADERS: Record<Locale, () => Promise<object>> = {
  ko: async () => (await import('./ko')).ko,
  vi: async () => (await import('./vi')).vi,
};

export const registerLocale = (locale: Locale, texts: object): void => {
  loaded[locale] = texts;
};

export const loadLocale = async (locale: Locale): Promise<void> => {
  if (loaded[locale] === undefined) registerLocale(locale, await LOADERS[locale]());
};

const activeTexts = (): Messages => {
  const texts = loaded[active];

  if (texts === undefined) throw new Error(`${active} 문구를 받기 전에 문구를 읽었습니다`);

  return texts as Messages;
};

export const resolveLocale = (preferred: readonly string[]): Locale => {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];

    if (base !== undefined && isLocale(base)) {
      return base;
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

  return code === '' ? (unit.uomName?.trim() ?? '') : code;
};

export interface LocalizedName {
  nameKo?: string | null;
  nameVi?: string | null;
}

const NAME_FIELD: Record<Locale, keyof LocalizedName> = { ko: 'nameKo', vi: 'nameVi' };

export const masterName = (names: LocalizedName, original: string): string => {
  const localized = names[NAME_FIELD[active]]?.trim() ?? '';

  return localized === '' ? original : localized;
};

export const messages: Messages = new Proxy({} as Messages, {
  get: (_target, key) => activeTexts()[key as keyof Messages],
  has: (_target, key) => key in activeTexts(),
  ownKeys: () => Reflect.ownKeys(activeTexts()),
  getOwnPropertyDescriptor: (_target, key) => Reflect.getOwnPropertyDescriptor(activeTexts(), key),
});
export { named } from './named';
