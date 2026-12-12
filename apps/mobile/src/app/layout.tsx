import { AppShell, Icon, IconButton, Topbar } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { exitApp, listenBackButton, runBackStep, useHasBackStep } from '../patterns/back-step';
import { ConfirmDialog } from '../patterns/confirm-dialog';
import { hasUnsavedWork, leaveWith } from '../patterns/unsaved-guard';
import { keepListboxesInSafeArea } from '../patterns/listbox-safe-area';
import { useConnection } from '../patterns/online-status';
import { ScanFlashHost } from '../patterns/scan-feedback';
import { ScreenNoticeSlotProvider } from '../patterns/screen-notice';
import {
  ScreenTitleProvider,
  useCompactTopbar,
  useCurrentScreenTitle,
} from '../patterns/screen-title';
import { useOutbox } from '../patterns/outbox';
import { useWorkerSession } from '../patterns/worker-session';
import { areaOfScreen, parentScreenOf } from './home-menu';
import { useTerminalWarehouse } from './work-counts';

interface AppLayoutProps {
  children: ReactNode;
}

const t = messages.common.connection;
const shell = messages.common.shell;
const settings = messages.shellHome.settings;
const basis = messages.shellHome.workCount;

const HOME_PATH = '/screens';

const useGuardLink = () => {
  const navigate = useNavigate();

  return (to: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!hasUnsavedWork()) {
      return;
    }

    event.preventDefault();
    leaveWith(() => {
      void navigate(to);
    });
  };
};

const ShellTopbar = () => {
  const connection = useConnection();
  const title = useCurrentScreenTitle();
  const compact = useCompactTopbar();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const guardLink = useGuardLink();
  const showHome = !compact && pathname !== HOME_PATH && pathname !== '/';
  const hasBackStep = useHasBackStep();
  const parentArea = areaOfScreen(pathname);
  const parentScreen = parentScreenOf(pathname);
  const showBack =
    !compact && (hasBackStep || parentArea !== undefined || parentScreen !== undefined);
  const { worker } = useWorkerSession();
  const { pending, rejected } = useOutbox();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async (): Promise<void> => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({ refetchType: 'active' });
    } finally {
      setRefreshing(false);
    }
  };
  const showSettings = pathname === HOME_PATH;
  const warehouse = useTerminalWarehouse();

  return (
    <Topbar
      className={
        compact ? 'mobile-shell__topbar mobile-shell__topbar--compact' : 'mobile-shell__topbar'
      }
      data-theme="dark"
      brand={
        <div className="mobile-shell__titlebar">
          {showBack ? (
            <IconButton
              className="mobile-shell__back"
              icon="arrow_back"
              size="lg"
              aria-label={
                hasBackStep
                  ? shell.back
                  : parentScreen !== undefined
                    ? shell.backToScreen(parentScreen.label)
                    : parentArea !== undefined
                      ? shell.backToArea(parentArea.label)
                      : shell.back
              }
              onClick={() => {
                if (runBackStep()) {
                  return;
                }

                leaveWith(() => {
                  if (parentScreen !== undefined) {
                    void navigate(parentScreen.to);
                  } else if (parentArea !== undefined) {
                    void navigate(`/screens/${parentArea.id}`);
                  }
                });
              }}
            />
          ) : null}
          {showHome ? (
            <IconButton
              className="mobile-shell__home"
              icon="home"
              size="lg"
              aria-label={shell.home}
              onClick={() => {
                leaveWith(() => {
                  void navigate(HOME_PATH);
                });
              }}
            />
          ) : null}
          {title === null ? (
            <strong>{shell.brand}</strong>
          ) : (
            <h1 className="mobile-shell__title">{title}</h1>
          )}
          {compact ? null : (
            <IconButton
              className={
                refreshing
                  ? 'mobile-shell__refresh mobile-shell__refresh--busy'
                  : 'mobile-shell__refresh'
              }
              icon="refresh"
              size="lg"
              aria-label={shell.refresh}
              aria-busy={refreshing || undefined}
              onClick={() => void refresh()}
            />
          )}
          <span
            className={
              connection === 'online'
                ? 'mobile-shell__net'
                : 'mobile-shell__net mobile-shell__net--offline'
            }
            data-connection={connection}
          >
            <span className="mobile-shell__net-dot" aria-hidden="true" />
            {connection === 'online'
              ? t.online
              : connection === 'offline'
                ? t.offline
                : t.serverDown}
          </span>
          {compact ? <QueueLinks pending={pending} rejected={rejected.length} /> : null}
        </div>
      }
      actions={
        compact ? null : (
          <div className="mobile-shell__statusbar">
            <WarehouseCode warehouse={warehouse} />
            <QueueLinks pending={pending} rejected={rejected.length} />
            <span className="mobile-shell__who">
              {worker === null ? null : (
                <Link
                  to="/"
                  className="mobile-shell__worker"
                  aria-label={shell.changeWorker}
                  onClick={guardLink('/')}
                >
                  <Icon name="person" size={16} />
                  <b>{worker.workerName}</b>
                  {` · ${worker.workerNo}`}
                </Link>
              )}
              {showSettings ? (
                <IconButton
                  className="mobile-shell__settings"
                  icon="settings"
                  size="md"
                  aria-label={settings.label}
                  onClick={() => {
                    void navigate('/settings');
                  }}
                />
              ) : null}
            </span>
          </div>
        )
      }
    />
  );
};

const WarehouseCode = ({ warehouse }: { warehouse: ReturnType<typeof useTerminalWarehouse> }) => {
  if (warehouse === undefined) return null;

  const text = warehouse === null ? basis.basisPlant : (warehouse.code ?? warehouse.name);

  return (
    <span className="mobile-shell__warehouse" aria-label={shell.terminalWarehouse(text)}>
      <Icon name="warehouse" size={16} />
      <span>{text}</span>
    </span>
  );
};

const QueueLinks = ({ pending, rejected }: { pending: number; rejected: number }) => {
  const guardLink = useGuardLink();

  return pending === 0 && rejected === 0 ? null : (
    <span className="mobile-shell__queue">
      {pending === 0 ? null : (
        <Link to="/outbox" className="mobile-shell__queue-link" onClick={guardLink('/outbox')}>
          <Icon name="cloud_upload" size={16} />
          <span>{t.unsent(pending)}</span>
        </Link>
      )}
      {rejected === 0 ? null : (
        <Link
          to="/rejections"
          className="mobile-shell__queue-link mobile-shell__queue-link--failed"
          onClick={guardLink('/rejections')}
        >
          <Icon name="error" size={16} />
          <span>{t.returned(rejected)}</span>
        </Link>
      )}
    </span>
  );
};

export const AppLayout = ({ children }: AppLayoutProps) => {
  const [askExit, setAskExit] = useState(false);
  useEffect(
    () =>
      listenBackButton(() => {
        setAskExit((open) => !open);
      }),
    [],
  );

  const { pathname } = useLocation();
  useEffect(() => keepListboxesInSafeArea(), []);
  const [noticeSlot, setNoticeSlot] = useState<HTMLDivElement | null>(null);
  const { worker } = useWorkerSession();
  const needsWorker = worker === null && pathname !== '/';

  return (
    <ScreenTitleProvider>
      <AppShell
        className="mobile-shell"
        mainLabel={shell.main}
        skipLinkLabel={shell.skipToMain}
        topbar={<ShellTopbar />}
      >
        <div ref={setNoticeSlot} className="screen-notices">
          {needsWorker ? (
            <div className="shell-notice" role="alert">
              <Icon name="warning" size={20} />
              <span className="shell-notice__text">{shell.noWorker}</span>
              <Link to="/" className="screen-notice__action">
                {shell.signIn}
              </Link>
            </div>
          ) : null}
        </div>
        <ScreenNoticeSlotProvider value={noticeSlot}>{children}</ScreenNoticeSlotProvider>
        <ConfirmDialog
          open={askExit}
          title={shell.exit.title}
          cancelLabel={shell.exit.cancel}
          proceedLabel={shell.exit.proceed}
          onCancel={() => {
            setAskExit(false);
          }}
          onProceed={exitApp}
        />
      </AppShell>
      <ScanFlashHost />
    </ScreenTitleProvider>
  );
};
