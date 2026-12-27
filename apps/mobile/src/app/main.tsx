import '@omf-mes/i18n/locales';
import '@crefle/web-ui/styles/index.css';
import '@crefle/web-ui/css';
import './app.css';

import { startClientEvents } from '@omf-mes/api-client';
import { activeLocale, messages, resolveLocale, setLocale } from '@omf-mes/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';

import { createAppUpdater } from '../patterns/app-update/native';
import { loadLocaleChoice } from '../patterns/locale-choice';
import { LotHint } from '../patterns/lot-hint';
import { loadServerAddress } from '../patterns/server-address';
import { createAppApiClient } from './api';
import { AppProviders } from './providers';

const container = document.getElementById('root');
if (!container) {
  throw new Error('root 요소가 index.html에 없습니다');
}

setLocale((await loadLocaleChoice()) ?? resolveLocale(navigator.languages));
document.documentElement.lang = activeLocale();
document.title = messages.common.shell.brand;

const { appRouter } = await import('../routes');

const apiClient = createAppApiClient(await loadServerAddress());
startClientEvents({
  client: apiClient.client,
  appCode: 'PDA',
  appVersion: () => createAppUpdater().currentVersionName(),
});

createRoot(container).render(
  <StrictMode>
    <AppProviders apiClient={apiClient}>
      <LotHint />
      <RouterProvider router={appRouter} />
    </AppProviders>
  </StrictMode>,
);
