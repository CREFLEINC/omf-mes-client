import '@crefle/web-ui/styles/index.css';
import '@crefle/web-ui/css';
import './app.css';
import './pop.css';
import './pop-uniform.css';
import './pop-locale';

import { startClientEvents } from '@omf-mes/api-client';
import { StrictMode, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Navigate, RouterProvider, createBrowserRouter } from 'react-router';

import { popRoutes } from '../routes/pop';
import { applyPopFit } from '../patterns/pop-fit';
import { installPopScanCapture } from '../patterns/pop-scan-capture';
import { startPopDiagWatch } from '../patterns/pop-request-diag';
import { readPopVersionName } from '../patterns/pop-update';
import { PopRegistrationProvider, usePopRegistration } from '../patterns/pop-registration';
import { RegistrationPanel } from '../screens/pop-home/login/registration-panel';
import { currentTerminalToken, readTerminalToken } from '../patterns/pop-terminal-token';
import { clearTerminalRevocation, useTerminalRevocation } from '../patterns/pop-terminal-revoked';
import { apiClient } from './api';
import { AppProviders } from './providers';
import { POP_ENTRY_PATH, PopChrome } from './pop-chrome';
import { PopCrash, PopScreenError, PopTerminalRevoked } from './pop-screen-error';
import { applyVirtualLabelMedia, createVirtualLabelMedia } from './pop-virtual-label-media';

const PopRegistrationGate = ({ children }: { children: ReactNode }) => {
  const registration = usePopRegistration();
  const { phase, verify, restart } = registration;
  const attempted = useRef<string | null>(null);
  const revocation = useTerminalRevocation();

  useEffect(() => {
    if (phase !== 'unregistered') return;

    const stored = currentTerminalToken();

    if (stored === null || attempted.current === stored) return;

    attempted.current = stored;

    void verify(stored, 'stored');
  }, [phase, verify]);

  if (revocation !== null) {
    return (
      <PopTerminalRevoked
        message={revocation.message}
        onRegister={() => {
          clearTerminalRevocation();
          restart();
        }}
      />
    );
  }

  if (phase !== 'ready') return <RegistrationPanel />;

  return <>{children}</>;
};

if (import.meta.env.DEV && window.pop === undefined) {
  const devShell = {
    ...(import.meta.env.VITE_POP_VIRTUAL_PRINTERS === '1'
      ? virtualPrinterShell()
      : {
          rendition: {
            save: async () => {
              throw new Error('브라우저 실행 — 프린터로 보내지 않았습니다.');
            },
          },
        }),
    deviceToken: devDeviceToken(),
  };
  window.pop = devShell;
}

function devDeviceToken() {
  const KEY = 'omf.pop.dev.deviceToken';
  return {
    get: async (): Promise<string | undefined> => {
      try {
        return window.localStorage.getItem(KEY) ?? undefined;
      } catch {
        return undefined;
      }
    },
    set: async (value: string): Promise<void> => {
      try {
        if (value === '') window.localStorage.removeItem(KEY);
        else window.localStorage.setItem(KEY, value);
      } catch {}
    },
  };
}

function virtualPrinterShell() {
  const OK = 'VIRTUAL-1';
  const OFF = 'VIRTUAL-2';
  const labelMedia = createVirtualLabelMedia({
    okName: OK,
    offName: OFF,
    driver: { widthMm: 100, heightMm: 50 },
    storage: () => window.localStorage,
  });
  return {
    printers: {
      list: async () => ({
        printers: [
          { name: OK, displayName: '가상 프린터 1 (출력됨)' },
          { name: OFF, displayName: '가상 프린터 2 (꺼짐 — 인쇄 실패)' },
        ],
        target: OK,
      }),
      capabilities: async () => ({ raw: false, selectable: true }),
    },
    rendition: {
      save: async (
        bytes: Uint8Array,
        label: string,
        _now: string,
        format: string,
        printerName?: string,
      ) => {
        const to = printerName ?? OK;
        if (to === OFF) throw new Error('가상 프린터 2가 꺼져 있어 인쇄하지 못했습니다.');
        if (to !== OK) throw new Error(`가상 프린터 「${to}」를 찾을 수 없습니다.`);
        const sent =
          format === 'tspl'
            ? new TextEncoder().encode(
                applyVirtualLabelMedia(
                  new TextDecoder().decode(bytes),
                  (await labelMedia.read(to)).media,
                ),
              )
            : bytes;
        const type =
          format === 'png'
            ? 'image/png'
            : format === 'pdf'
              ? 'application/pdf'
              : format === 'tspl'
                ? 'text/plain;charset=utf-8'
                : null;
        if (type !== null) {
          window.open(URL.createObjectURL(new Blob([sent as BlobPart], { type })), '_blank');
        }
        return `virtual://${to}/${label}.${format}`;
      },
    },
    labelMedia,
  };
}

const popRouter = createBrowserRouter([
  {
    element: <PopChrome />,
    errorElement: <PopCrash />,
    children: [
      {
        errorElement: <PopScreenError />,
        children: [
          { path: '/', element: <Navigate to={POP_ENTRY_PATH} replace /> },
          ...popRoutes,
          { path: '*', element: <Navigate to={POP_ENTRY_PATH} replace /> },
        ],
      },
    ],
  },
]);

applyPopFit();

installPopScanCapture();
// 와이파이 끊김 · PC 멈칫을 flow.log 에 남긴다(#2673). POP 셸이 아니면 아무것도 쓰지 않는다.
startPopDiagWatch();
startClientEvents({ client: apiClient.client, appCode: 'POP', appVersion: readPopVersionName });

const container = document.getElementById('root');
if (!container) {
  throw new Error('root 요소가 pop.html에 없습니다');
}

const mount = () => {
  createRoot(container).render(
    <StrictMode>
      <AppProviders defaultTheme="light">
        <PopRegistrationProvider>
          <PopRegistrationGate>
            <RouterProvider router={popRouter} />
          </PopRegistrationGate>
        </PopRegistrationProvider>
      </AppProviders>
    </StrictMode>,
  );
};

void readTerminalToken().then(mount);
