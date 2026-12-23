import '@crefle/web-ui/styles/index.css';
import '@crefle/web-ui/css';
import './app.css';

import { activeLocale, setLocale } from '@omf-mes/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';

import { startingLocale } from '../patterns/locale-preference';
import { localizedLabel } from '../patterns/localized-label';
import { isPopShell, startPopDiagWatch } from '../patterns/pop-request-diag';
import { TableCutHint } from '../patterns/table-cut-hint';
import { AppProviders } from './providers';
import { SHELL_BRAND } from './shell-label';

const container = document.getElementById('root');
if (!container) {
  throw new Error('root 요소가 index.html에 없습니다');
}

// 와이파이 끊김 · PC 멈칫을 flow.log 에 남긴다(#2673).
if (isPopShell()) startPopDiagWatch();

setLocale(startingLocale());
document.documentElement.lang = activeLocale();
document.title = localizedLabel(SHELL_BRAND);

const { appRouter } = await import('../routes');

createRoot(container).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={appRouter} />
      <TableCutHint />
    </AppProviders>
  </StrictMode>,
);
