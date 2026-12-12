import { Badge, Button, Chip } from '@crefle/web-ui';
import { messages, named } from '@omf-mes/i18n';
import { useQueryClient, type Query, type QueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { useApiClient } from './api-context';
import { useAccessiblePopScreens } from './pop-access';
import { usePopIdentity } from './pop-identity';
import { usePopConnection } from './pop-online';
import {
  POP_ENTRY_SCREEN_PATH,
  POP_HOME_PATH,
  POP_SCREEN_GROUPS,
  POP_SETTINGS_PATH,
  POP_SETTINGS_TABS,
  POP_WORK_ENTRY_PATH,
  popSettingsPath,
  popSettingsTabOf,
  type PopScreen,
  type PopScreenGroupKey,
} from './pop-screen-catalog';
import { useTerminalWarehouse } from './pop-terminal-warehouse';
import { usePopTabCounts, usePopWorkCounts, type PopWorkCounts } from './pop-work-counts';
import { PRODUCTION_TAB_PATHS, isProductionTabPath } from './pop-production-tabs';
import { PopWorkSteps } from './pop-work-steps';
import { setWorkerSession, useWorkerSession } from './worker-session';

/*
 * [새로고침] 이 다시 받는 조회(성능 점검 하-4). 지금 화면에 걸린 조회만 받고, 화면이 스스로 「바뀌지 않는다」고 둔 기준 자료
 * (`staleTime: Infinity` · `'static'` — 단위 · 코드값 · 도면 같은 것)는 받지 않는다. 전에는 모든 조회를 무효로 해 다른 화면의
 * 캐시까지 버렸다.
 */
const isReferenceQuery = (query: Query): boolean =>
  query.observers.length > 0 &&
  query.observers.every((observer) => {
    const { staleTime } = observer.options;
    return staleTime === Infinity || staleTime === 'static';
  });

export const refreshScreen = (queryClient: QueryClient): Promise<void> =>
  queryClient.invalidateQueries({
    type: 'active',
    predicate: (query) => !isReferenceQuery(query),
  });

const nav = messages.popChrome.nav;
const remainingText = messages.popChrome.remaining;
const headerText = messages.popChrome.header;
const common = messages.common.connection;
const settingsText = messages.popChrome.settingsScreen;

/** 한 화면의 남은 수. 셀 수 없는 화면이거나 수를 모르면 0 — 0 은 어디에도 그리지 않는다. */
export const countOf = (screen: PopScreen, counts: PopWorkCounts['counts']): number =>
  screen.countKey === undefined ? 0 : (counts?.[screen.countKey] ?? 0);

/**
 * 남은 작업 배지 — 중립색(빨강 쓰지 않음). 수는 숨은 글이 읽어 준다. 남은 작업 창은 1~9, 10 이상 「9+」,
 * 묶음·화면 탭은 수 그대로(POP 통일 시안 #295 — 「창고 29」).
 */
const WorkBadge = ({ count, max = 9 }: { count: number; max?: number }) =>
  count > 0 ? (
    <Badge count={count} max={max} tone="neutral" className="pop-work-badge" aria-hidden="true" />
  ) : null;

/** 묶음·화면 탭 건수의 상한 — 사실상 수 그대로 보인다. */
const TAB_COUNT_MAX = 999;

/**
 * 갈 곳의 주소.
 *
 * ⭐ **작업지시 문맥은 주소 하나로만 흐른다**(사용자 승인 2026-09-15). 지금 보는 화면이
 *    작업지시를 달고 있고 갈 화면도 그 인자를 받는 화면이면, 그 값을 그대로 실어 준다. 싣지
 *    않으면 작업자가 자재 투입에서 생산 실적으로 갈 때 「작업지시를 받지 못했다」로 막혀
 *    작업 시작 화면까지 되돌아가야 했다(WIP-CHAIN-01 D10).
 *
 * ⛔ **받는다고 표기된 화면에만 싣는다.** 모르는 화면에 실으면 그 화면이 쓰지 않는 값이 주소에
 *    남고, 뒤에 같은 이름을 쓰게 되면 남이 남긴 값으로 조회가 선다. 표기는 `pop-screen-catalog`.
 */
export const destinationOf = (screen: PopScreen, search: string): string => {
  const workOrderId = new URLSearchParams(search).get('workOrderId');
  const hasWorkOrder = workOrderId !== null && workOrderId !== '';
  /*
   * 작업 단계·작업 중 화면(자재 투입·작업 중단 등)은 W/O 를 고른 뒤에만 연다 — 단계 줄이 잠그는 것과
   * 같다(#291). 홈 바로가기·남은 작업에서 W/O 없이 누르면 ① 작업지시 선택으로 보낸다.
   */
  if (screen.workFlow !== undefined && !hasWorkOrder) return POP_WORK_ENTRY_PATH;
  if (screen.acceptsWorkOrderId !== true || !hasWorkOrder) return screen.path;

  return `${screen.path}?workOrderId=${encodeURIComponent(workOrderId)}`;
};

/**
 * 이동 메뉴가 쓰는 값 한 묶음 — 이동 가능한 화면, 남은 작업 수, 화면으로 가는 길.
 * 공통 메뉴와 홈 화면이 같은 값을 쓴다(둘이 따로 세면 숫자가 어긋난다).
 */
export interface PopNavigation {
  pathname: string;
  search: string;
  access: ReturnType<typeof useAccessiblePopScreens>;
  workCounts: PopWorkCounts;
  /** 남은 작업이 있는 화면 — 많은 순. */
  pending: { screen: PopScreen; count: number }[];
  /**
   * 화면 탭에 붙는 건수 — 남은 작업 수(`countKey`)에 더해, 셀 수 있는 다른 화면의 대기 건수까지(#295 시안).
   * 묶음 건수는 그 묶음 화면 탭 건수의 합이다. 남은 작업 창(`pending`)에는 넣지 않는다.
   */
  tabCount: (screen: PopScreen) => number;
  total: number;
  go: (screen: PopScreen) => void;
}

export const usePopNavigation = (): PopNavigation => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const access = useAccessiblePopScreens();
  const { workerNo, plantId = null } = usePopIdentity();
  /* 피처 002 — 사번이 확인되고 갈 화면이 정해진 뒤에만 센다(60초 주기). */
  const canCount = workerNo !== null && access.state === 'ready';
  const workCounts = usePopWorkCounts(canCount);
  const tabCounts = usePopTabCounts(
    canCount,
    plantId,
    access.screens.map((screen) => screen.path),
  );
  /* 사번을 비우면(로그아웃) 앞 작업자의 수를 남기지 않는다 — 처음 켰을 때처럼 수 없이(#334 · 리뷰). */
  const pending = (canCount ? access.screens : [])
    .map((screen) => ({ screen, count: countOf(screen, workCounts.counts) }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  return {
    pathname,
    search,
    access,
    workCounts,
    pending,
    total: pending.reduce((sum, entry) => sum + entry.count, 0),
    tabCount: (screen: PopScreen) =>
      canCount ? countOf(screen, workCounts.counts) + (tabCounts[screen.path] ?? 0) : 0,
    go: (screen: PopScreen) => {
      /* ⛔ 저장하지 않은 입력을 묻지 않는다(G-34) — 확인 창은 정작 물어야 할 자리의 확인까지 넘기게 만든다. */
      if (screen.path === pathname) return;
      void navigate(destinationOf(screen, search));
    },
  };
};

/** 메뉴·홈이 함께 쓰는 선 아이콘(24 격자). */
export const navIcon = (path: ReactNode): ReactNode => (
  <svg
    className="pop-nav-icon"
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {path}
  </svg>
);

const HOME_ICON = navIcon(
  <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
);

export const GROUP_ICONS: Record<PopScreenGroupKey, ReactNode> = {
  warehouse: navIcon(
    <>
      <path d="M3 21V9l9-5 9 5v12" />
      <path d="M7 21v-8h10v8M7 17h10" />
    </>,
  ),
  production: navIcon(
    <>
      <path d="M3 21V10l5 3v-3l5 3V6l5-3v18z" />
      <path d="M3 21h18" />
    </>,
  ),
  quality: navIcon(
    <>
      <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />
      <path d="m9 12 2 2 4-4" />
    </>,
  ),
  shipping: navIcon(
    <>
      <path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>,
  ),
};

const CHEVRON = navIcon(<path d="m6 9 6 6 6-6" />);

/* 사용자 전환 — 두 사람(시안 2026-11-17). */
const USER_ICON = navIcon(
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <path d="M15.5 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
  </>,
);

const REFRESH_ICON = navIcon(
  <>
    <path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <path d="M20 4v5h-5" />
  </>,
);

/* 설정 — 톱니바퀴. 묶음 줄 오른쪽 [설정](사용자 지시 2026-12-04). */
const SETTINGS_ICON = navIcon(
  <>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </>,
);

const pad2 = (value: number): string => String(value).padStart(2, '0');

/** 갱신 시각 글 — 단말 시계 기준 「MM-DD HH:mm:ss」(#295 시안). */
export const formatRefreshedAt = (at: Date): string =>
  `${pad2(at.getMonth() + 1)}-${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(
    at.getMinutes(),
  )}:${pad2(at.getSeconds())}`;

/**
 * POP 화면 끄기(#295 시안 규칙 17). POP 앱(Electron)이면 셸에 앱 종료를 맡기고(`pop.app.quit`), 그 통로가
 * 없는 브라우저·옛 설치본이면 창 닫기를 시도한다 — 브라우저는 스크립트가 연 창이 아니면 닫지 않는다.
 */
export const quitPopScreen = (): void => {
  const shell = (globalThis as { pop?: { app?: { quit?: () => Promise<void> } } }).pop;

  if (typeof shell?.app?.quit === 'function') {
    void shell.app.quit();
    return;
  }

  window.close();
};

/**
 * 맨 위 줄 — 연결 · 제품 이름 · 단말 · 소속 창고 · 설비 | [사번(누르면 사용자 전환)] · 프린터(아이콘 · 점) · [새로고침] 갱신 시각.
 *
 * ⭐ 톱니 메뉴는 없앴다(사용자 지시 2026-12-04) — [라벨지 설정] · [단말 재등록] · [종료]는 묶음 줄 [설정] 화면으로
 *    옮겼다. 프린터와 새로고침은 아이콘만 남기고 이름은 접근 이름이 읽어 준다.
 */
/**
 * 머리줄 칩 글을 「이름 낱말 + 값」 두 조각으로 나눈다(#452). 한 줄일 때는 그대로 이어 읽히고, 폭이 모자라
 * 두 줄로 쌓이면 이름 낱말이 윗줄 · 값이 아랫줄에 선다. 값을 못 찾으면 글 전체를 한 조각으로 둔다.
 */
interface ChipTextProps {
  /** 칩 전체 글(예: 「단말 POP-01」). */
  text: string;
  /** 글 안의 값 조각(예: 「POP-01」). 없으면 나누지 않는다. */
  value: string | null;
}

const ChipText = ({ text, value }: ChipTextProps) => {
  const at = value === null || value === '' ? -1 : text.lastIndexOf(value);
  if (at <= 0) return <>{text}</>;
  return (
    <>
      <span className="pop-nav-top__chip-label">{text.slice(0, at).trim()}</span>{' '}
      <span className="pop-nav-top__chip-value">{text.slice(at)}</span>
    </>
  );
};

const TopBar = ({
  terminalCode,
  printer,
  statusRef,
  printerRef,
  onLogin,
}: {
  terminalCode: string | null;
  printer: ReactNode;
  statusRef?: (element: HTMLElement | null) => void;
  printerRef?: (element: HTMLElement | null) => void;
  onLogin?: () => void;
}) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { workerNo, equipment } = usePopIdentity();
  const warehouse = useTerminalWarehouse();
  const session = useWorkerSession();
  const { baseUrl } = useApiClient();
  const connection = usePopConnection(`${baseUrl}/health`);
  const queryClient = useQueryClient();
  /* 화면 자료를 마지막으로 받은 때 — 화면을 열 때와 [새로고침]이 끝날 때 적는다. */
  const [refreshedAt, setRefreshedAt] = useState(() => new Date());

  useEffect(() => {
    setRefreshedAt(new Date());
  }, [pathname]);

  /* 이름은 지금 사번과 같은 사람의 세션일 때만 붙인다 — 다른 사번의 이름을 빌려 오지 않는다. */
  const workerName =
    session !== null && session.worker.workerNo === workerNo ? session.worker.workerName : null;
  const terminalText =
    terminalCode === null ? headerText.terminalUnknown : headerText.terminalLabel(terminalCode);

  /*
   * 단말 · 창고 · 설비 칩이 한 줄에 다 안 들어가 「…」로 잘리면 세 칩을 함께 두 줄(이름 / 값)로 쌓는다 —
   * 칩 폭은 긴 줄에 맞춰 남는 빈칸이 없다(#452 · 사용자 지시 2026-12-07). 매 그림마다 한 줄로 먼저 재 보고
   * 정한다 — 작업자 이름 · 창 폭이 바뀌어도 맞게 따라간다.
   */
  const topRef = useRef<HTMLDivElement>(null);
  /* 의존성 배열을 일부러 두지 않는다 — 칩 글(단말 · 창고 · 설비 · 작업자)이 바뀐 매 그림 뒤에 다시 재야 한다. */
  useLayoutEffect(() => {
    const top = topRef.current;
    if (top === null) return undefined;
    /*
     * 칩 본래 폭(줄이지 않았을 때)과 실제 폭을 소수점까지 견준다 — scrollWidth 는 정수라 0.1px 모자라 「…」가
     * 붙는 경우를 놓친다.
     */
    const fit = () => {
      const chips = [...top.querySelectorAll<HTMLElement>('.pop-nav-top__chip')];
      top.classList.remove('is-stacked');
      top.classList.add('is-measuring');
      const natural = chips.map((chip) => chip.getBoundingClientRect().width);
      top.classList.remove('is-measuring');
      const cut = chips.some(
        (chip, index) => (natural[index] ?? 0) - chip.getBoundingClientRect().width > 0.05,
      );
      top.classList.toggle('is-stacked', cut);
    };
    fit();
    /* 글꼴이 늦게 들어와 글 폭이 바뀌는 때도 다시 잰다. */
    let alive = true;
    void document.fonts?.ready.then(() => {
      if (alive) fit();
    });
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        alive = false;
      };
    }
    /* 칩 말고 옆 항목(작업자 단추 등) 폭이 바뀌어도 다시 잰다 — 칩은 재는 동안 폭이 바뀌니 보지 않는다. */
    const observer = new ResizeObserver(fit);
    observer.observe(top);
    for (const item of top.children) {
      if (!item.classList.contains('pop-nav-top__chip')) observer.observe(item);
    }
    return () => {
      alive = false;
      observer.disconnect();
    };
  });

  return (
    <div className="pop-nav-top" ref={topRef}>
      {/* 연결 표시는 모든 화면에 같게 선다(사용자 지시 2026-11-17 · #291) — 줄 맨 앞, 제품 이름 왼쪽(사용자 지시 2026-11-20 · #334). */}
      {/* 망이 끊긴 것과 서버가 답하지 않는 것을 가른다 — 볼 곳이 다르다(PDA 와 같은 세 갈래). */}
      <Chip
        variant="status"
        size="md"
        status={
          connection === 'online' ? 'success' : connection === 'offline' ? 'warning' : 'error'
        }
      >
        {connection === 'online'
          ? common.online
          : connection === 'offline'
            ? common.offline
            : common.serverDown}
      </Chip>
      <span className="pop-nav-top__brand">{nav.brand}</span>
      {/* 단말은 제품 이름 바로 오른쪽(사용자 지시 2026-11-17). 나머지 상태·작업자는 오른쪽 끝에 모은다. */}
      {/* 칩은 폭이 모자라면 「…」로 줄 수 있다 — 눌러 대면 전체 문구가 보이게 title 을 단다(omf-all-around#435). */}
      <span className="pop-nav-top__chip pop-nav-top__terminal" title={terminalText}>
        <ChipText text={terminalText} value={terminalCode} />
      </span>
      {/*
       * 소속 창고는 단말 바로 오른쪽 — 「창고 이름 (코드)」(사용자 지시 2026-12-04). 목록을 받기 전에는 번호만 알아
       * 칩을 비워 둔다. 단말 확인 전에는 「미지정」이라 단정하지 않는다(G-9).
       */}
      {warehouse.kind === 'unset' && (
        <span className="pop-nav-top__chip pop-nav-top__warehouse">
          {/* 미지정도 쌓일 때 「창고 / 미지정」 두 줄로 선다 — 창고 칩 머리 낱말 뒤가 값(#452 · 사용자 지시 2026-12-07). */}
          <ChipText
            text={headerText.warehouseUnset}
            value={
              headerText.warehouseUnset.startsWith(headerText.warehouseLabel('', null))
                ? headerText.warehouseUnset.slice(headerText.warehouseLabel('', null).length)
                : null
            }
          />
        </span>
      )}
      {warehouse.kind === 'set' && warehouse.code !== null && (
        <span
          className="pop-nav-top__chip pop-nav-top__warehouse"
          title={headerText.warehouseLabel(warehouse.code, warehouse.name)}
        >
          <ChipText
            text={headerText.warehouseLabel(warehouse.code, warehouse.name)}
            value={named(warehouse.name, warehouse.code)}
          />
        </span>
      )}
      {/* 설비는 단말 옆에 늘 보인다 — 홈 포함(POP 통일 시안 #295 · 사용자 지시 2026-11-19). */}
      {equipment !== null && (
        <span
          className="pop-nav-top__chip pop-nav-top__equipment"
          title={headerText.equipmentTitle(
            equipment.equipmentCode ?? '',
            equipment.equipmentName ?? '',
          )}
        >
          <ChipText
            text={headerText.equipmentLabel(
              equipment.equipmentCode ?? `#${String(equipment.equipmentId)}`,
              equipment.equipmentName ?? '',
            )}
            value={
              (equipment.equipmentName ?? '').trim() === ''
                ? (equipment.equipmentCode ?? `#${String(equipment.equipmentId)}`)
                : (equipment.equipmentName ?? '')
            }
          />
        </span>
      )}
      {/* 화면이 보내는 미전송 표시(`PopTopStatus`) 자리 — 미전송이 있을 때만 선다. */}
      <span className="pop-nav-top__status" ref={statusRef} />
      {/*
       * 사번 — 있으면 「이름 (사번) | 전환」: 누르면 작업자 변경(교대 · 사용자 지시 2026-11-17 · #291). 현재 활성 사번만 지우고
       * 홈으로 간다. 저장 기록과 오프라인 큐의 사번은 바꾸지 않는다(G-34 · D-5).
       * 없으면 「사번 미입력 | 로그인」: 누르면 사번 입력 창을 연다(사용자 지시 2026-11-20 · #334). 사번 전 잠금을 받지 않는다.
       */}
      <Button
        /* 사번이 없으면 빨강 강조(남은 작업 단추와 같은 빨간 테두리 · 글자 — 사용자 지시 2026-11-20). */
        className={workerNo === null ? 'pop-logout pop-nav-top__login' : 'pop-logout'}
        variant="outlined"
        size="md"
        title={workerNo === null ? undefined : headerText.workerTitle(workerNo, workerName)}
        aria-label={`${workerNo === null ? messages.popChrome.login : messages.popChrome.userSwitch}: ${
          workerNo === null ? headerText.workerUnset : headerText.workerLabel(workerNo, workerName)
        }`}
        disabled={workerNo === null && onLogin === undefined}
        onClick={() => {
          if (workerNo === null) {
            onLogin?.();
            return;
          }
          /* [전환] — 지금 작업자를 지우고 바로 사번 입력 창을 연다(사용자 지시 2026-11-20). [취소]하면 사번 없는 채로 둔다. */
          setWorkerSession(null);
          void navigate(POP_ENTRY_SCREEN_PATH, { replace: true });
          onLogin?.();
        }}
      >
        {USER_ICON}
        {workerNo === null ? headerText.workerUnset : headerText.workerLabel(workerNo, workerName)}
        {/* 시안(사용자 지시 2026-11-17): 「이름 (사번) | 전환」 — 세로선 뒤 「전환」이 누르면 할 일을 알린다. */}
        <span className="pop-nav-top__switch" aria-hidden>
          {workerNo === null ? messages.popChrome.login : messages.popChrome.switchShort}
        </span>
      </Button>
      {/*
       * 프린터는 사번 단추 오른쪽(사용자 지시 2026-12-04). 화면이 보내는 프린터 칩(`PopTopPrinter`) 자리가 서면
       * 바로 뒤 기본 프린터 표시는 감춘다.
       */}
      <span className="pop-nav-top__screen-printer" ref={printerRef} />
      {printer !== null && <span className="pop-nav-top__printer">{printer}</span>}
      {/*
       * [새로고침] — 아이콘만(사용자 지시 2026-12-04). 지금 화면이 보이는 자료만 서버에서 다시 받는다.
       * ⛔ 페이지를 다시 읽지 않는다 — 그러면 입력 중이던 수량·스캔이 사라진다.
       */}
      <Button
        className="pop-logout pop-nav-top__icon-button"
        variant="outlined"
        size="md"
        aria-label={messages.popChrome.refresh}
        onClick={() => {
          void refreshScreen(queryClient).then(() => {
            setRefreshedAt(new Date());
          });
        }}
      >
        {REFRESH_ICON}
      </Button>
      {/* 날짜와 시각을 나눠 두어, 좁은 폭(1024)에서는 두 줄로 접어 단말·설비 칩 자리를 남긴다. */}
      <span className="pop-nav-top__refreshed">
        <span>{messages.popChrome.refreshedAt(formatRefreshedAt(refreshedAt).slice(0, 5))}</span>{' '}
        <span>{formatRefreshedAt(refreshedAt).slice(6)}</span>
      </span>
    </div>
  );
};

/** 설정 화면의 탭 줄 — [프린터] [단말](사용자 지시 2026-12-04). [프로그램 종료]는 단말 탭 안에 있다. */
const SettingsTabs = ({ search }: { search: string }) => {
  const navigate = useNavigate();
  const current = popSettingsTabOf(search);

  return (
    <nav className="pop-nav-tabs pop-nav-tabs--settings" aria-label={settingsText.tabsLabel}>
      {POP_SETTINGS_TABS.map((tab) => (
        <button
          key={tab}
          type="button"
          className="pop-nav-tab"
          aria-current={tab === current ? 'page' : undefined}
          data-on={tab === current ? 'true' : undefined}
          onClick={() => {
            if (tab !== current) void navigate(popSettingsPath(tab), { replace: true });
          }}
        >
          {settingsText.tabs[tab]}
        </button>
      ))}
    </nav>
  );
};

/**
 * **POP 공통 이동 메뉴**(#291) — 맨 위 줄, 업무 묶음 줄(+ [남은 작업]), 화면 탭 줄.
 *
 * ⭐ 단말에는 주소창도 뒤로가기도 없다. 화면을 옮기는 길이 화면마다 따로 있으면 작업자가
 *    「여기서는 어디로 갈 수 있나」를 화면마다 새로 배워야 하므로 셸(`app/pop-main`)에서 한 번만 그린다.
 *
 * ⭐ 묶음을 누르면 그 묶음의 첫 화면(지금 화면이 그 묶음이면 그대로)으로 옮기고 화면 탭 줄이 바뀐다
 *    (사용자 지시 2026-11-17 · #291).
 *
 * ⚠ 못 갈 때는 감추지 않고 사유를 보인다(G-2). 묶음이 통째로 사라지면 「원래 이동이 안 되는
 *    단말인가」와 「지금 확인이 안 되는가」를 구별할 수 없다.
 *
 * ⭐ 묶음 줄 오른쪽 [설정](사용자 지시 2026-12-04)은 사번이 없어도 열린다 — 서버 주소 · 프린터를 맞추는 자리라
 *    사번보다 먼저 쓴다. 설정 화면에서는 탭 줄이 [프린터] [단말]로 바뀐다.
 *
 * ⛔ 사번이 없으면(맨 위 줄 [로그인]으로 넣기 전) 묶음 · 홈 · [남은 작업]을 잠근다(감추지 않음 · G-2) — 사번 없이 다른 화면으로
 *    가는 길이 생기지 않게(omf-all-around#334). 주소로 직접 들어와도 셸(`app/pop-main`)이 홈으로 돌려보낸다.
 *
 * `terminalCode` 는 셸이 단말 등록에서 읽어 넘긴다(모르면 `null`). `printer` 는 셸이 넘기는 프린터
 * 연결 표시(`HeaderPrinter`)이고, 없으면 그리지 않는다.
 */
export const PopScreenNav = ({
  terminalCode,
  printer = null,
  statusRef,
  printerRef,
  onLogin,
}: {
  terminalCode: string | null;
  printer?: ReactNode;
  /** 맨 위 줄 화면 상태 자리를 셸에 알린다(`PopTopStatusTarget`). */
  statusRef?: (element: HTMLElement | null) => void;
  printerRef?: (element: HTMLElement | null) => void;
  /** 「사번 미입력 | 로그인」 — 셸이 사번 입력 창을 연다. 없으면 사번 칩이 눌리지 않는다. */
  onLogin?: () => void;
}): ReactNode => {
  const navigate = useNavigate();
  const { pathname, search, access, workCounts, pending, total, go, tabCount } = usePopNavigation();
  const { workerNo } = usePopIdentity();
  const isLocked = workerNo === null;
  const current = access.screens.find((screen) => screen.path === pathname) ?? null;
  const [open, setOpen] = useState(false);
  const currentTab = useRef<HTMLButtonElement | null>(null);

  const tabsRow = useRef<HTMLElement | null>(null);
  /** 탭 줄이 넘쳐 왼쪽 · 오른쪽 밖에 탭이 더 있는가 — 그쪽 끝을 흐리게 해 밀 수 있다고 알린다(omf-all-around#435). */
  const [tabsMore, setTabsMore] = useState({ start: false, end: false });

  /* 탭이 줄 폭을 넘으면 지금 화면 탭이 오른쪽 밖에 숨는다 — 보이는 자리로 당긴다. */
  useEffect(() => {
    currentTab.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [pathname, access.state]);

  /* 화면을 옮기면 펼친 창을 닫는다. */
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const isHome = pathname === POP_HOME_PATH;
  const isSettings = pathname === POP_SETTINGS_PATH;
  /*
   * ⭐ 작업지시를 고른 뒤 거치는 화면(`workFlow`)은 탭에 두지 않는다(#291 · 사용자 승인 2026-11-17) —
   *    「작업지시 목록」 탭 아래 작업 단계 줄이 연다. 그 화면에 있을 때는 생산 묶음·작업지시 목록 탭이 켜진다.
   */
  const entryScreen = access.screens.find((screen) => screen.path === POP_WORK_ENTRY_PATH) ?? null;
  /* 비가동은 생산 작업 탭으로 열면(작업지시를 달고 오면) 작업 흐름 안이다(사용자 결정 2026-12-11). */
  const isTabOutsideCatalog =
    current !== null && current.workFlow === undefined && isProductionTabPath(pathname, search);
  const inWorkFlow =
    current !== null &&
    (current.workFlow !== undefined || current === entryScreen || isTabOutsideCatalog);
  const shownGroup =
    inWorkFlow && entryScreen !== null ? entryScreen.group : (current?.group ?? null);
  const tabPath =
    (current?.workFlow !== undefined || isTabOutsideCatalog) && entryScreen !== null
      ? entryScreen.path
      : pathname;
  const groups = POP_SCREEN_GROUPS.map((group) => {
    const all = access.screens.filter((screen) => screen.group === group.key);
    const screens = all.filter((screen) => screen.workFlow === undefined);
    const count = all.reduce((sum, screen) => sum + tabCount(screen), 0);
    return { ...group, screens, count };
  }).filter((group) => group.screens.length > 0);
  const tabs = groups.find((group) => group.key === shownGroup) ?? null;
  const tabsKey = tabs === null ? '' : tabs.screens.map((screen) => screen.path).join('|');

  /*
   * ⭐ 묶음마다 «하던 작업 화면»의 주소를 기억한다(사용자 결정 2026-12-09). 생산 작업 중에 다른 묶음(라벨 발행 등)에
   *    다녀오면 작업지시 목록부터 다시 골라 두세 번을 더 눌러야 했다.
   *
   * - 작업지시를 달고 있는 주소만 기억한다. 그 묶음에서 작업지시 없는 화면(목록 등)으로 가면 잊는다 — 작업자가 스스로
   *   그 작업에서 나온 것이다.
   * - 사번이 바뀌거나 비면 잊는다 — 앞 사람이 하던 작업으로 데려가지 않는다.
   * - 작업지시 문맥은 여전히 주소 하나로만 흐른다(사용자 승인 2026-09-15). 여기서 기억하는 것도 주소이고,
   *   화면은 주소에서만 작업지시를 읽는다.
   */
  const resume = useRef<{
    workerNo: string | null;
    byGroup: Partial<Record<PopScreenGroupKey, string>>;
  }>({ workerNo, byGroup: {} });
  const currentAcceptsWorkOrder = current?.acceptsWorkOrderId === true;
  useEffect(() => {
    if (resume.current.workerNo !== workerNo) resume.current = { workerNo, byGroup: {} };
    /* 홈 · 설정처럼 묶음 밖에 있을 때는 그대로 둔다 — 다녀오는 길이다. */
    if (shownGroup === null) return;
    const workOrderId = new URLSearchParams(search).get('workOrderId');
    if (currentAcceptsWorkOrder && workOrderId !== null && workOrderId !== '') {
      resume.current.byGroup[shownGroup] = `${pathname}${search}`;
    } else {
      delete resume.current.byGroup[shownGroup];
    }
  }, [pathname, search, workerNo, shownGroup, currentAcceptsWorkOrder]);
  /** 그 묶음에서 하던 작업 화면 — 없거나 이제 갈 수 없는 화면이면 `null`. */
  const resumeOf = (group: PopScreenGroupKey): string | null => {
    const address =
      resume.current.workerNo === workerNo ? resume.current.byGroup[group] : undefined;
    if (address === undefined) return null;
    const path = address.split('?')[0];
    return access.screens.some((screen) => screen.path === path) ? address : null;
  };

  /*
   * 탭 줄 넘침 — 밀 때 · 줄이나 탭 폭(건수 표시)이 바뀔 때 다시 잰다. 1px 은 반올림 오차로 본다.
   */
  useEffect(() => {
    const row = tabsRow.current;

    if (row === null) return;

    const measure = () => {
      const max = row.scrollWidth - row.clientWidth;
      const start = row.scrollLeft > 1;
      const end = row.scrollLeft < max - 1;
      setTabsMore((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };

    measure();
    row.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(row);
    for (const tab of Array.from(row.children)) observer?.observe(tab);

    return () => {
      row.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [tabsKey]);
  const reason =
    access.state === 'unknown' ? nav.unknown : access.state === 'empty' ? nav.empty : null;

  return (
    <div className="pop-nav">
      <TopBar
        terminalCode={terminalCode}
        printer={printer}
        statusRef={statusRef}
        printerRef={printerRef}
        onLogin={onLogin}
      />
      <div className="pop-nav-groups">
        <nav className="pop-nav-groups__list" aria-label={nav.groupsLabel}>
          <button
            type="button"
            className="pop-nav-group pop-nav-group--home"
            aria-current={isHome ? 'page' : undefined}
            data-on={isHome ? 'true' : undefined}
            onClick={() => {
              if (!isHome) void navigate(POP_HOME_PATH);
            }}
          >
            {HOME_ICON}
            {nav.home}
          </button>
          {groups.map((group) => (
            <button
              key={group.key}
              type="button"
              className="pop-nav-group"
              disabled={isLocked}
              aria-pressed={shownGroup === group.key}
              data-on={shownGroup === group.key ? 'true' : undefined}
              aria-label={group.count > 0 ? nav.groupCount(group.name, group.count) : undefined}
              onClick={() => {
                /*
                 * 묶음을 누르면 그 묶음의 첫 화면(첫 탭)으로 간다(사용자 지시 2026-11-17) — 탭만
                 * 바꾸면 화면은 홈에 남아 무엇이 열렸는지 헷갈린다. 이미 그 묶음 화면이면 그대로 둔다.
                 * 그 묶음에서 하던 작업 화면이 있으면 거기로 돌아간다(사용자 결정 2026-12-09).
                 */
                if (shownGroup === group.key) return;
                const back = resumeOf(group.key);
                if (back !== null) {
                  void navigate(back);
                  return;
                }
                const first = group.screens[0];
                if (first !== undefined) go(first);
              }}
            >
              {GROUP_ICONS[group.key]}
              {group.name}
              <WorkBadge count={group.count} max={TAB_COUNT_MAX} />
            </button>
          ))}
          {reason !== null && <span className="pop-nav-groups__reason">{reason}</span>}
        </nav>
        {/* [설정] — 묶음 줄 오른쪽, [남은 작업] 앞. 사번이 없어도 열린다(사용자 지시 2026-12-04). */}
        <button
          type="button"
          className="pop-nav-group pop-nav-group--settings"
          aria-current={isSettings ? 'page' : undefined}
          data-on={isSettings ? 'true' : undefined}
          onClick={() => {
            if (!isSettings) void navigate(POP_SETTINGS_PATH);
          }}
        >
          {SETTINGS_ICON}
          {settingsText.title}
        </button>
        <div className="pop-remaining">
          <button
            type="button"
            className="pop-remaining__button"
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label={remainingText.buttonLabel(total)}
            disabled={isLocked || access.state !== 'ready'}
            onClick={() => {
              /* 창을 열 때 다시 센다 — 마지막 주기 뒤에 생긴 일도 보인다. */
              if (!open) workCounts.refresh();
              setOpen(!open);
            }}
          >
            {remainingText.button}
            <span className="pop-remaining__total" aria-hidden="true">
              {total}
            </span>
            {CHEVRON}
          </button>
          {open && (
            <>
              <div
                className="pop-remaining__scrim"
                aria-hidden="true"
                onClick={() => {
                  setOpen(false);
                }}
              />
              <div
                className="pop-remaining__panel"
                role="dialog"
                aria-label={remainingText.title(total)}
              >
                <div className="pop-remaining__head">
                  <strong>{remainingText.title(total)}</strong>
                  <button
                    type="button"
                    className="pop-remaining__close"
                    aria-label={remainingText.close}
                    onClick={() => {
                      setOpen(false);
                    }}
                  >
                    ✕
                  </button>
                </div>
                {pending.length === 0 ? (
                  <p className="pop-remaining__none">{remainingText.none}</p>
                ) : (
                  <>
                    <p className="pop-remaining__hint">{remainingText.hint}</p>
                    {pending.map(({ screen, count }) => (
                      <button
                        key={screen.path}
                        type="button"
                        className="pop-remaining__item"
                        aria-label={remainingText.count(screen.name, count)}
                        aria-current={screen.path === pathname ? 'page' : undefined}
                        onClick={() => {
                          setOpen(false);
                          go(screen);
                        }}
                      >
                        <span className="pop-remaining__name">
                          <strong>{screen.name}</strong>
                          <small>
                            {POP_SCREEN_GROUPS.find((group) => group.key === screen.group)?.name}
                          </small>
                        </span>
                        <WorkBadge count={count} />
                        <span className="pop-remaining__move">{remainingText.move}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {isSettings && <SettingsTabs search={search} />}
      {tabs !== null && (
        <nav
          ref={tabsRow}
          className="pop-nav-tabs"
          aria-label={nav.screensLabel(tabs.name)}
          data-more-start={tabsMore.start ? 'true' : undefined}
          data-more-end={tabsMore.end ? 'true' : undefined}
        >
          {tabs.screens.map((screen) => {
            const count = tabCount(screen);
            const on = screen.path === tabPath;
            return (
              <button
                key={screen.path}
                ref={on ? currentTab : undefined}
                type="button"
                className="pop-nav-tab"
                aria-current={on ? 'page' : undefined}
                data-on={on ? 'true' : undefined}
                aria-label={count > 0 ? remainingText.count(screen.name, count) : undefined}
                onClick={() => {
                  go(screen);
                }}
              >
                {screen.name}
                <WorkBadge count={count} max={TAB_COUNT_MAX} />
              </button>
            );
          })}
        </nav>
      )}
      {inWorkFlow && (
        <PopWorkSteps
          entry={entryScreen}
          steps={access.screens.filter((screen) => screen.workFlow === 'step')}
          tabs={access.screens.filter(
            (screen) => screen.workFlow === 'tab' || screen.path === PRODUCTION_TAB_PATHS.downtime,
          )}
          during={access.screens.filter((screen) => screen.workFlow === 'during')}
          pathname={pathname}
          search={search}
          go={go}
        />
      )}
    </div>
  );
};
