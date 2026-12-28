import '@crefle/web-ui/styles/index.css';
import '@crefle/web-ui/css';
import './app.css';

// 문구를 읽는 모듈은 여기서 가져오지 않는다. 문구를 받은 뒤에 읽히도록 start-app 에 둔다
import { loadLocale, setLocale } from '@omf-mes/i18n';

import { startingLocale } from '../patterns/locale-preference';
import { importAgain } from './screen-loader';

const locale = startingLocale();

await importAgain(() => loadLocale(locale));
setLocale(locale);
document.documentElement.lang = locale;

await importAgain(() => import('./start-app'));
