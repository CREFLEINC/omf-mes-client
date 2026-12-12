import { activeLocale, LOCALES, type Locale } from '@omf-mes/i18n';

import { LOCALE_CHOICE, LOCALE_NAMES, rememberLocale } from './locale-preference';
import { localizedLabel } from './localized-label';
import { Select } from './select';

export { LOCALE_CHOICE } from './locale-preference';

interface LocaleSelectProps {
  reload?: () => void;
}

const reloadPage = (): void => {
  globalThis.location.reload();
};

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
