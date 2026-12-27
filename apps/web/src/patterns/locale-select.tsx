import { activeLocale, isLocale, LOCALE_CODES } from '@omf-mes/i18n';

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
      options={LOCALE_CODES.map((locale) => ({
        value: locale,
        label: LOCALE_NAMES[locale],
      }))}
      onChange={(value) => {
        if (value === current || !isLocale(value)) return;

        rememberLocale(value);
        reload();
      }}
    />
  );
};
