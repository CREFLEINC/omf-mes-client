import '@omf-mes/i18n/locales';
import { activeLocale, setLocale } from '@omf-mes/i18n';

import { startingLocale } from '../patterns/locale-preference';

setLocale(startingLocale());
document.documentElement.lang = activeLocale();
