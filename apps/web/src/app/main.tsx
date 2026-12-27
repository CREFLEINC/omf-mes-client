import '@crefle/web-ui/styles/index.css';
import '@crefle/web-ui/css';
import './app.css';

import { startClientEvents } from '@omf-mes/api-client';
import { activeLocale, loadLocale, setLocale } from '@omf-mes/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';

import { readAppVersion } from '../patterns/app-version';
import { startingLocale } from '../patterns/locale-preference';
import { AutoDialogWidthGrips } from '../patterns/auto-dialog-width-grips';
import { localizedLabel } from '../patterns/localized-label';
import { TableCutHint } from '../patterns/table-cut-hint';
import { apiClient } from './api';
import { AppProviders } from './providers';
import { importAgain, prefetchScreens } from './screen-loader';
import { SHELL_BRAND } from './shell-label';

const container = document.getElementById('root');
if (!container) {
  throw new Error('root 요소가 index.html에 없습니다');
}

const locale = startingLocale();

await importAgain(() => loadLocale(locale));
setLocale(locale);
document.documentElement.lang = activeLocale();
document.title = localizedLabel(SHELL_BRAND);

startClientEvents({
  client: apiClient.client,
  appCode: 'WEB',
  appVersion: () => {
    const version = readAppVersion();
    return Promise.resolve(version.kind === 'release' ? version.version : null);
  },
});

const { appRouter } = await import('../routes');

createRoot(container).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={appRouter} />
      <TableCutHint />
      <AutoDialogWidthGrips />
    </AppProviders>
  </StrictMode>,
);

prefetchScreens();
