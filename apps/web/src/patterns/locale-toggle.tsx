import { LOCALES, activeLocale, type Locale } from '@omf-mes/i18n';

import { LOCALE_CHOICE, LOCALE_NAMES, rememberLocale } from './locale-preference';
import { localizedLabel } from './localized-label';

const reloadPage = (): void => {
  globalThis.location.reload();
};

export const LocaleToggle = ({ reload = reloadPage }: { reload?: () => void }) => {
  const current = activeLocale();

  return (
    <div
      className="split-orientation-toggle topbar-locale"
      role="group"
      aria-label={localizedLabel(LOCALE_CHOICE)}
    >
      {(Object.keys(LOCALES) as Locale[]).map((locale) => (
        <button
          key={locale}
          type="button"
          className="split-orientation-option"
          aria-pressed={locale === current}
          onClick={() => {
            if (locale === current) return;
            rememberLocale(locale);
            reload();
          }}
        >
          {LOCALE_NAMES[locale]}
        </button>
      ))}
    </div>
  );
};
