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

/** 작업 목록. 사번 확인(`/`) 다음에 서는 첫 화면이다. */
const HOME_PATH = '/screens';

/**
 * 화면을 떠나는 링크에 건다. 저장하지 않은 스캔 · 입력이 있으면 이동을 멈추고 먼저 묻는다.
 */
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
  /*
   * 작업 화면에서 작업 목록으로 돌아가는 길. 전에는 단말의 뒤로가기 키뿐이라, 단계가 깊은 화면은
   * 그 키를 여러 번 눌러야 했다. 작업 목록 자신과 사번 확인(한 줄 앱바)에는 갈 곳이 없어 두지 않는다.
   */
  const showHome = !compact && pathname !== HOME_PATH && pathname !== '/';
  /*
   * 한 층 위로 돌아가는 길. 화면 안에 지나온 단계가 있으면 그 단계로 하나 돌아간다 - 단말의
   * 뒤로가기 키와 같은 일이지만, 키는 눈에 보이지 않아 수량 단계에서 라인을 다시 고르려는 사람이
   * 찾지 못했다(사용자 지시 2026-10-21). 되돌릴 단계가 없는 작업 화면에서는 그 작업이 걸린 업무의
   * 작업 목록으로 간다 - 홈 단추만 있으면 입하 등록에서 입고 목록으로 못 돌아가고 홈을 거쳐야
   * 했다(사용자 지적 2026-10-21). 목록에 없이 다른 화면에서만 들어오는 화면(임시 위치 적재)은 그 앞 화면으로 간다.
   */
  const hasBackStep = useHasBackStep();
  const parentArea = areaOfScreen(pathname);
  const parentScreen = parentScreenOf(pathname);
  const showBack =
    !compact && (hasBackStep || parentArea !== undefined || parentScreen !== undefined);
  // 귀속 정보는 상시 표시다 - 누구로 기록되는지 안 보이면 남의 사번으로 쌓인다(D-5).
  const { worker } = useWorkerSession();
  /*
   * 담긴 순간 성공으로 보이는 것이 이 앱의 저장 방식이라, 아직 서버에 닿지 않은 건수를
   * 보이지 않으면 도달하지 못한 사실을 알 방법이 사라진다. 0 이면 감춘다.
   */
  const { pending, rejected } = useOutbox();
  /*
   * 새로고침(사용자 지시 2026-12-02) — 지금 화면이 보고 있는 목록을 서버에서 다시 받는다. 다른 기기가 바꾼 것을 보려고
   * 화면을 나갔다 들어오던 일을 아이콘 하나로. 받는 동안 아이콘이 돈다. 적던 것(전송 대기 · 입력 칸)은 건드리지 않는다.
   */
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
  /*
   * 설정은 작업 목록에서만 연다 - 사번 칩 오른쪽 아이콘이다(사용자 지시 2026-11-23, 홈 맨 아래
   * 단추에서 옮김). 작업 화면에 두면 적던 것을 두고 기기 설정으로 빠지는 길이 생긴다.
   */
  const showSettings = pathname === HOME_PATH;
  /*
   * 이 기기의 창고 코드는 아래 줄 왼쪽 끝에 늘 둔다(사용자 지시 2026-12-09) — 어느 창고 단말로 기록되는지를 홈에 가지
   * 않고도 본다. 창고가 없는 단말은 「공장 전체」, 단말 응답을 못 받았으면 비운다.
   */
  const warehouse = useTerminalWarehouse();

  return (
    <Topbar
      className={
        compact ? 'mobile-shell__topbar mobile-shell__topbar--compact' : 'mobile-shell__topbar'
      }
      /*
       * 앱바는 어두운 계기판이다(사용자 결정 2026-10-21, 개편 제안 v2 ①). 지금 무엇을 처리 중인가
       * 와 입력 칸이 같은 밝은 평면에 놓이면 어디까지가 맥락이고 어디부터가 할 일인지 갈리지 않는다.
       * 디자인 시스템의 다크 토큰을 이 상자에만 건다 - 본문은 밝은 그대로다.
       */
      data-theme="dark"
      brand={
        /*
         * 첫 줄은 화면 이름과 지금 서버에 닿는가. 둘은 함께 읽는 값이다(사용자 지시 2026-09-21).
         */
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
                /* 스캔해 둔 것이 있으면 묻고 나서 나간다 - 화면 안 상태는 나가는 순간 사라진다. */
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
          {/* 글자만으로는 멀리서 안 읽힌다. 점의 색이 먼저, 글자가 확인이다. */}
          {/* 기기 망이 끊긴 것과 서버가 답하지 않는 것을 가른다 - 볼 곳이 다르다(사용자 지시 2026-12-04). */}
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
          {/* 한 줄 앱바에는 아래 줄이 없다. 보내지 못한 건수는 제목 줄 끝에 붙인다. */}
          {compact ? <QueueLinks pending={pending} rejected={rejected.length} /> : null}
        </div>
      }
      actions={
        /*
         * ⭐ 앱바는 두 줄이다(사용자 지시 2026-09-14 · 2026-09-21). 아래 줄은 「누구로, 무엇이
         * 아직 안 갔나」 - 사번과 보내지 못한 건수다(사용자 결정 2026-10-21, 개편 제안 v2 ③).
         * 둘 다 이 단말에 쌓이는 기록의 귀속과 도달이라 한 줄에서 함께 읽는다. 왼쪽 끝은 이 기기의 창고 코드다 -
         * 사번이 없어도 줄은 늘 선다(사용자 지시 2026-12-09).
         *
         * ⭐ 사번 확인 화면은 사번을 싣지 않는다 - 확인한 사번은 본문이 보여 준다(사용자 지시
         * 2026-09-14). 그 화면을 떠나면 다시 싣는다.
         */
        compact ? null : (
          <div className="mobile-shell__statusbar">
            <WarehouseCode warehouse={warehouse} />
            <QueueLinks pending={pending} rejected={rejected.length} />
            {/* 사번은 오른쪽 끝, 설정은 그 오른쪽이다(사용자 지시 2026-11-23). */}
            <span className="mobile-shell__who">
              {worker === null ? null : (
                /*
                 * 사번 칩을 누르면 사번 확인 화면으로 간다 - 사용자 전환이 거기 있다. 전에는 그
                 * 화면으로 가는 길이 없었다(사용자 지적 2026-10-21).
                 */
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

/** 이 기기의 창고 코드. 코드를 못 읽었으면 이름으로, 창고 없는 단말은 「공장 전체」. */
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

/**
 * 보내지 못한 건수. 0 이면 감춘다.
 *
 * 건수만으로는 무엇이 묶여 있는지 모른다. 눌러서 목록과 「지금 보내기」로 간다. 되돌아온 건은
 * 화면을 떠난 뒤에 생긴다 - 셸이 이고 다니지 않으면 그것을 적은 사람은 되돌아왔다는 사실 자체를
 * 만날 자리가 없다.
 */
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
  /*
   * 단말의 뒤로가기를 화면 안 단계가 먼저 받는다. 없으면 이력으로 넘어간다. 첫 화면에서는 앱을
   * 닫기 전에 묻는다(사용자 지시 2026-11-23) - 묻는 창이 떠 있을 때 한 번 더 누르면 창을 닫는다.
   */
  const [askExit, setAskExit] = useState(false);
  useEffect(
    () =>
      listenBackButton(() => {
        setAskExit((open) => !open);
      }),
    [],
  );

  const { pathname } = useLocation();
  /* 드롭다운 목록은 셸 밖에 그려져 시스템 바 여백을 못 받는다. 바 안쪽으로 다시 놓는다. */
  useEffect(() => keepListboxesInSafeArea(), []);
  /* 앱바 바로 아래 알림 자리. 화면이 띄운 알림(`ScreenNotice`)이 여기로 온다. */
  const [noticeSlot, setNoticeSlot] = useState<HTMLDivElement | null>(null);
  /*
   * 사번이 없으면 들어서자마자 알린다(사용자 지시 2026-10-21) - 화면마다 등록 직전에 띄우던 것을 셸이 한 번에
   * 한다. 사번 확인 화면으로 가는 단추를 함께 둔다. 작업 화면만이 아니라 작업 목록 · 설정 · 전송 현황 어디서든
   * 띄운다(사용자 지시 2026-12-09). 사번을 넣는 화면(`/`) 자신만 뺀다.
   */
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
            /* 한 줄 알림 - 아이콘 · 말 · 사번 확인 단추. 본문을 밀어내지 않게 낮게 둔다. */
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
        {/* 셸 안에 둔다 - 가운데 작은 창 모양(`confirm-dialog.css`)이 `.mobile-shell` 아래에만 걸린다. */}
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
      {/* 스캔·저장 결과를 화면 가장자리로 알린다. 화면들이 부르는 `signal` 이 여기로 온다. */}
      <ScanFlashHost />
    </ScreenTitleProvider>
  );
};
