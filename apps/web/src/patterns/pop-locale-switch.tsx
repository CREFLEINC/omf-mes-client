import { Button } from '@crefle/web-ui';
import { LOCALES, activeLocale, type Locale } from '@omf-mes/i18n';

import { LOCALE_CHOICE, LOCALE_NAMES, rememberLocale } from './locale-preference';
import { localizedLabel } from './localized-label';

const reloadPage = (): void => {
  globalThis.location.reload();
};

export const PopLocaleSwitch = ({ reload = reloadPage }: { reload?: () => void }) => {
  const current = activeLocale();

  return (
    <div className="pop-nav-top__locale" role="group" aria-label={localizedLabel(LOCALE_CHOICE)}>
      {(Object.keys(LOCALES) as Locale[]).map((locale) => (
        <Button
          key={locale}
          className="pop-logout pop-nav-top__locale-option"
          variant="outlined"
          size="md"
          aria-pressed={locale === current}
          onClick={() => {
            if (locale === activeLocale()) return;
            rememberLocale(locale);
            reload();
          }}
        >
          {LOCALE_NAMES[locale]}
        </Button>
      ))}
    </div>
  );
};
