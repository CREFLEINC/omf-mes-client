import {
  AppShell,
  Badge,
  Breadcrumb,
  Button,
  Icon,
  SearchInput,
  Sidebar,
  SidebarItem,
  Topbar,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { useHref, useLinkClickHandler, useLocation } from 'react-router';

import { LocaleSelect } from '../patterns/locale-select';
import { AppVersionText } from '../patterns/app-version-text';
import { localizedLabel } from '../patterns/localized-label';
import { PASSWORD_CHANGE_PATH, useSession, useSignOut } from '../patterns/session';
import { OA_ONLY_PATHS, type PlantMode, useOaAccess, usePlantMode } from '../patterns/oa-access';
import { PageHubContext, type PageHub } from '../patterns/page-hub';
import { PopoverButton } from '../patterns/popover-button';
import { toWebAccess } from '../patterns/web-access';
import {
  filterNavGroups,
  filterNavGroupsByAccess,
  hasNoNavMatch,
  isNavEntryAllowed,
  matchesNavEntry,
} from './nav-filter';
import {
  APPROVAL_INBOX_PATH,
  NOTIFICATION_CENTER_PATH,
  useApprovalPendingCount,
  useNotificationUnreadCount,
} from './inbox-pending';
import { HubTabs } from './hub-tabs';
import {
  IQC_PATH,
  OQC_PATH,
  PQC_PATH,
  useInspectionPendingCount,
  useIqcPendingCount,
} from './iqc-pending';
import { NavGroup } from './nav-group';
import {
  NAV_GROUPS,
  NAV_LEAD,
  navEntryPaths,
  navSidebarLabel,
  type NavEntry,
  type NavTab,
} from './nav-tree';
import { SHELL_BRAND } from './shell-label';

/** 사이드바 **조작** 문구. 화면 이름은 `nav-tree.ts` 가 갖는다. */
const t = messages.shellNav;

/*
 * 셸 뼈대의 접근명. **디자인 시스템이 기본값을 한국어로 들고 있어, 넘기지 않으면 베트남어로
 * 열어도 이 자리만 한국어로 남는다**(#1131). 모바일 셸도 같은 자리를 같은 말로 채운다.
 */
const shell = messages.common.shell;

/**
 * 이 주소를 보고 있는가. **하위 경로도 그 항목의 것이다**(`/a/b` 는 `/a` 항목을 켠다).
 *
 * ⛔ **두 곳에서 같은 식을 적지 않는다.** 항목의 선택 표시와 「현재 묶음」 판정이 같은 뜻이어야
 * 하는데 식을 복사하면 한쪽만 고쳐지는 날이 온다 — 그러면 켜진 항목이 든 묶음이 닫힌 채 선다.
 */
const isPathActive = (pathname: string, to: string): boolean =>
  pathname === to || pathname.startsWith(`${to}/`);

/** 이 항목이 켜졌는가 — 탭 묶음이면 **어느 탭이든** 보고 있으면 켜진다. */
const isEntryActive = (pathname: string, entry: NavEntry): boolean =>
  navEntryPaths(entry).some((path) => isPathActive(pathname, path));

/**
 * 지금 보고 있는 화면이 든 **탭 묶음**과 그 안에서 켜진 탭. 묶음 밖 화면이면 `null`.
 *
 * ⚠ **권한으로 걸러진 묶음에서 찾는다**(`allowedGroups`). 탭 막대에 볼 수 없는 탭을 세우면
 * 누르는 순간 막힌 화면이 선다.
 */
const findActiveHub = (
  groups: readonly { items: readonly NavEntry[] }[],
  pathname: string,
): { hub: NavEntry & { tabs: readonly NavTab[] }; activePath: string } | null => {
  for (const group of groups) {
    for (const item of group.items) {
      const tabs = item.tabs;
      const activeTab = tabs?.find((tab) => isPathActive(pathname, tab.to));

      if (tabs !== undefined && activeTab !== undefined) {
        return { hub: { ...item, tabs }, activePath: activeTab.to };
      }
    }
  }

  return null;
};

/**
 * 볼 수 있는 탭이 하나도 없는 묶음의 화면을 주소로 열었을 때 — **지금 화면의 탭 하나만** 막대에 세운다
 * (omf-all-around#228). 권한에 따라 같은 화면이 탭 막대로도, 경로·제목으로도 보이면 모양이 갈린다.
 * 볼 수 없는 다른 탭은 세우지 않는다 — 누르는 순간 막힌 화면이 선다. 사이드바는 그대로 거른다.
 */
const currentTabOnly = (
  pathname: string,
): { hub: NavEntry & { tabs: readonly NavTab[] }; activePath: string } | null => {
  const found = findActiveHub(NAV_GROUPS, pathname);
  if (found === null) return null;

  return {
    hub: { ...found.hub, tabs: found.hub.tabs.filter((tab) => tab.to === found.activePath) },
    activePath: found.activePath,
  };
};

/**
 * 탭 없는 단일 화면의 탐색 경로 — 「묶음 › 항목」. 탭 묶음 화면 · 사이드바에 없는 주소 · 경로를 화면이 직접 그리는
 * 항목(`ownCrumb`) · 화면 맨 위에 자체 탭이 있는 항목(`screenTabs`)이면 `null`. 묶음 밖 통합 대시보드도 화면 안에 탭이
 * 있어 세우지 않는다. 이름은 `nav-tree.ts` 에서 읽는다.
 */
const findSingleCrumb = (pathname: string): string[] | null => {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (item.tabs !== undefined || item.ownCrumb === true || item.screenTabs === true) continue;
      const paths = [item.to, ...(item.alsoFor ?? [])];
      if (paths.some((path) => isPathActive(pathname, path))) {
        return [localizedLabel(group), localizedLabel(item)];
      }
    }
  }
  return null;
};

interface NavItemProps {
  to: string;
  /** 이 항목을 켜는 주소들. 생략하면 `to` 하나다 — 탭 묶음은 탭 주소 전부를 넘긴다. */
  paths?: readonly string[];
  icon: string;
  children: ReactNode;
  /**
   * DS 항목 요소에 그대로 실리는 앱 소유 클래스.
   *
   * ⭐ **갈래를 둘로 못 박는다.** 이 자리가 아무 서식이나 덮는 문으로 자라지 않게 하려는 것이다.
   * `sidebar-lead` 는 배치를 바로잡는 우회(#1077)이고, `nav-child` 는 **묶음 아래 항목**의 모양
   * (아이콘 없이 들여 쓰고 세로 안내선에 매단다)이다 — 그 모양은 DS 에 없어 앱이 갖는다.
   *
   * ⚠ 상류(design-system-v2-webui#103)가 반영돼 우회를 걷어내는 날, 이 타입이 남은
   * 사용처를 `typecheck` 에서 짚어 준다. 넓은 `string` 이면 조용히 남는다.
   */
  className?: 'sidebar-lead' | 'nav-child';
  /** 후행 배지(DS `SidebarItem.badge`) — 접힌 레일에서는 DS 가 코너 점으로 줄인다. */
  badge?: ReactNode;
  /**
   * 마우스를 올리면 보이는 **전체 이름**(omf-all-around#449). 칸(약 136px)을 넘는 이름은 「…」로 잘리고,
   * vi 사이드바는 짧은 이름(`navSidebarLabel`)을 그리므로 원래 이름을 여기서 보인다. 늘 단다 — 잘렸는지
   * 재서 다는 것보다 단순하고, 다 보이는 이름이면 같은 글자가 한 번 더 뜰 뿐이다.
   */
  title?: string;
}

/**
 * DS `SidebarItem`을 라우터에 잇는 어댑터.
 * `href`는 `useHref`로 만들고, 클릭은 `useLinkClickHandler`로 가로채 전체 새로고침 없이 이동한다.
 */
const NavItem = ({ to, paths = [to], icon, children, className, badge, title }: NavItemProps) => {
  const href = useHref(to);
  const handleClick = useLinkClickHandler(to);
  const location = useLocation();
  const isActive = paths.some((path) => isPathActive(location.pathname, path));

  return (
    <SidebarItem
      icon={icon}
      href={href}
      active={isActive}
      onClick={handleClick}
      className={className}
      badge={badge}
      title={title}
    >
      {children}
    </SidebarItem>
  );
};

/**
 * 지금 보고 있는 화면이 속한 묶음 이름. 어디에도 속하지 않으면 `null`(섹션 밖 항목·로그인 등).
 *
 * 항목과 **같은 함수**를 쓴다(`isPathActive`) — 하위 경로를 보고 있어도 그 묶음이 열려 있어야 한다.
 *
 * ⛔ **보이는 이름이 아니라 `label`(한국어)을 돌려준다**(#1113). 이 값은 펼침 상태의 **키**로
 * 쓰이므로 언어를 타면 안 된다 — 타면 언어를 바꾼 뒤 열어 둔 묶음이 다른 키가 되어 닫힌다.
 */
const findActiveGroupLabel = (pathname: string): string | null =>
  NAV_GROUPS.find((group) => group.items.some((item) => isEntryActive(pathname, item)))?.label ??
  null;

/**
 * 시스템 이름 옆의 **버전 뱃지**. 글자와 읽어 주는 이름은 `patterns/app-version-text.tsx` 가 갖는다.
 *
 * ⭐ **사이드바 맨 아래에서 여기로 옮겼다**(#1320 · 본디 #1240). 그 자리는 「찾으면 보이고 일에는
 *    끼어들지 않는」 자리였는데 **사이드바를 접으면 사라졌다**(레일 72px). 문의·장애 보고 때
 *    「지금 어느 릴리스인가」를 확인하는 값이라, 접은 사람이 펼쳐야 보이는 것은 목적에 어긋난다.
 *    탑바는 접힘과 무관하게 늘 선다.
 *
 * ⛔ **DS `Chip` 을 쓰지 않는다.** 칩은 **상태**의 어휘다(연결·프린터·판정) — 버전은 상태가
 *    아니라 맥락 값이라, 칩으로 두면 색이 무슨 뜻인지 묻게 된다. `patterns/pop-worker-tag.tsx`
 *    가 사번을 두고 같은 판단을 했다.
 */
const AppVersionBadge = () => <AppVersionText className="topbar-version" />;

interface AppLayoutProps {
  children: ReactNode;
}

/**
 * 상단 바 오른쪽 — **누구로 있는가와 나가는 길, 그리고 어느 언어로 볼 것인가**.
 *
 * ⭐ **이름 없이 로그아웃만 두지 않는다.** 사무실에서 여럿이 번갈아 쓰는 화면이라, 나가기 전에
 * **지금 누구로 있는지**를 같은 자리에서 확인할 수 있어야 한다.
 *
 * ⭐ **언어 선택이 로그아웃 옆인 것도 같은 사정이다**(#1113). 같은 자리를 한국인 관리자와
 * 베트남인 관리자가 번갈아 쓰므로, 자리에 앉은 사람이 **먼저 하는 일**이 「내 언어로 바꾸고
 * 내 계정으로 들어가기」다 — 그 둘을 한 자리에 둔다.
 *
 * ⚠ **나가는 중에는 잠근다.** 연타가 그대로 요청 두 벌이 되고, 계약이 쓰기마다 새 멱등 키를
 * 요구하므로 서버에는 서로 다른 요청으로 보인다.
 */
/**
 * OA·부품 동작 단추 둘 — OA·부품 공장을 모두 가진 계정에만 선다(omf-all-around#336 · 사용자 결정 2026-11-23).
 * 메뉴(제품 검사표)까지 바뀌어 화면 하나가 아니라 상단 바에 둔다. 늘 보이는 단추 둘이다(「⋯」에 접지 않는다).
 */
const PlantModeToggle = () => {
  const { mixed, mode, setMode } = usePlantMode();
  if (!mixed) return null;
  const options: readonly { value: PlantMode; label: string }[] = [
    { value: 'oa', label: messages.common.plantMode.oa },
    { value: 'parts', label: messages.common.plantMode.parts },
  ];
  return (
    <div
      className="split-orientation-toggle topbar-plant-mode"
      role="group"
      aria-label={messages.common.plantMode.label}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="split-orientation-option"
          aria-pressed={mode === option.value}
          onClick={() => {
            setMode(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
};

const SessionActions = ({ userName }: { userName: string }) => {
  const { signOut, isSigningOut } = useSignOut();
  const passwordHref = useHref(PASSWORD_CHANGE_PATH);
  const handlePasswordClick = useLinkClickHandler(PASSWORD_CHANGE_PATH);

  /*
   * 상단 바에는 이름 하나만 보인다 — 비밀번호 변경 · 언어 · 로그아웃은 하루에 한 번 쓸까 말까 한 일이라
   * 이름을 누르면 펼치는 판에 접어 둔다(관리웹 화면 정리 시안 A · 2026-11-20). 「지금 누구로 있는가」 바로 아래라
   * 이름과 나가는 길이 여전히 한 자리다.
   */
  return (
    <div className="topbar-session">
      <PlantModeToggle />
      <PopoverButton
        className="session-menu"
        trigger={
          <>
            <span>{userName}</span>
            <Icon name="expand_more" size={18} />
          </>
        }
      >
        {(close) => (
          <>
            {/*
             * W-CO-10 — **사이드바가 아니라 여기다**(사용자 2026-10-20 · `docs/decisions.md` #9).
             * 누구나 자기 것을 바꾸는 자리라 「지금 누구로 있는가」 바로 옆이 맞고, 상단 바는 권한
             * 판정 없이 늘 서므로 관리자가 아닌 사용자도 바꿀 길이 남는다.
             */}
            <a
              className="topbar-link"
              href={passwordHref}
              onClick={(event) => {
                handlePasswordClick(event);
                close();
              }}
            >
              {messages.session.actions.changePassword}
            </a>
            <LocaleSelect />
            <Button variant="text" size="sm" onClick={signOut} disabled={isSigningOut}>
              {messages.session.actions.signOut}
            </Button>
          </>
        )}
      </PopoverButton>
    </div>
  );
};

/**
 * 관리웹 셸.
 *
 * **상단 바 오른쪽에 로그인 사용자의 이름과 로그아웃을 보인다.** 세션이 없으면 그 자리를
 * **비운다** — 「알 수 없음」류의 글자를 두지 않는다(공유계약 G-9: 모르는 값과 없는 값을 같은
 * 모양으로 그리지 않는다).
 *
 * ⚠ **이 셸은 `RequireSession` 안에서만 선다**(`routes/index.tsx`). 그래도 세션 없는 갈래를
 * 지우지 않는 것은, 이 파일이 그 사실을 강제할 수 없어서다 — 가드 밖에서 쓰이는 날
 * 「알 수 없음」이 그려지는 것보다 **비는 편**이 낫다.
 *
 * ⛔ 귀속(사업부·공장)은 그리지 않는다 — 계약이 정수 ID만 주고 이름을 주지 않아, 사람이 읽을
 * 값을 만들려면 셸이 기준정보 조회를 지게 된다. 값 자체는 세션에 그대로 실려 있다.
 *
 * **메뉴의 차례와 묶음은 `nav-tree.ts` 가 갖는다**(#1079). 이 파일은 그것을 그리는 일만 한다 —
 * 화면 검색과 섹션 접기가 같은 목록을 훑어야 해서, 트리를 JSX 로 두면 훑을 대상이 없다.
 * 항목을 더하거나 옮기는 일은 저기서 하고, **배치 근거도 저기에 적는다.**
 */
export const AppLayout = ({ children }: AppLayoutProps) => {
  const { session } = useSession();

  /**
   * 사이드바 접힘 — **한 곳에서 정해 양쪽에 내린다**(#1078).
   *
   * ⛔ **어느 한쪽에만 맡기지 않는다.** 접힌 폭은 셸 격자의 사이드바 칸과 사이드바 자신의
   * `width` 두 곳에서 정해진다. DS 는 둘이 **각자 비제어 상태**를 들고 있어, 배선하지 않으면
   * 접기 버튼이 사이드바만 72px 로 줄이고 칸은 256px 로 남아 **184px 죽은 띠**가 생긴다(실측).
   *
   * ⚠ **결정 지점이 하나 더 있고 이 배선 밖이다.** DS 에 `@media (width <= 768px)` 규칙이
   * 있어 그 폭에서는 칸이 `data-collapsed` 와 **무관하게** 72px 로 고정된다 — 펼친 상태의
   * 사이드바 256px 가 칸을 184px 넘어 잘린다(768px 실측 · 이 배선과 별개의 결함 #1085).
   * 여기서 고치지 않은 것은 그 구간의 의도(좁은 화면에서는 레일로 쓴다)가 DS 쪽에 있고,
   * 제품이 브레이크포인트를 제 손으로 읽기 시작하면 접힘의 주인이 둘로 갈리기 때문이다.
   */
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  /**
   * 화면 검색어 — **사이드바의 것이고 주소에 싣지 않는다.** 주소에 실으면 뒤로 가기가 검색을
   * 되돌리고, 링크를 공유할 때 남의 검색어가 따라간다. 화면을 고르면 그 자리에서 쓸모가 끝난다.
   */
  const [query, setQuery] = useState('');

  const { pathname } = useLocation();
  const activeGroupLabel = findActiveGroupLabel(pathname);

  /**
   * 펼쳐 둔 묶음 — **처음에는 지금 보고 있는 화면의 묶음 하나뿐이다**(#1079).
   *
   * ⭐ **전부 펼쳐 두지 않는다.** 묶음 9개에 화면 67개라 전부 펼치면 목록이 4000px 을 넘어 한
   * 화면에 18% 만 보인다(실측). 처음 보이는 것을 9줄로 줄이는 것이 이 작업의 목적이다.
   *
   * ⚠ **기억하지 않는다.** 접힘 상태를 브라우저에 남기는 전례가 이 저장소 운영 코드에 하나도
   * 없어(`localStorage` 사용처 0) 이번에는 들이지 않는다 — 새로 고치면 「현재 묶음만」으로 돌아간다.
   */
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(
    () => new Set(activeGroupLabel === null ? [] : [activeGroupLabel]),
  );

  /**
   * 다른 묶음의 화면으로 **밖에서** 들어오면 그 묶음을 열어 준다 — 주소를 직접 치거나, 가드가
   * 돌려보내거나, 본문 안의 링크를 눌렀을 때다.
   *
   * ⛔ **「현재 묶음은 늘 열림」으로 계산하지 않는다.** 그러면 지금 보고 있는 묶음을 **접을 수
   * 없다** — 접어도 다음 렌더에 다시 열린다. 들어올 때 한 번 더해 주고, 그 뒤로는 사람이 정한다.
   */
  useEffect(() => {
    if (activeGroupLabel === null) return;

    setOpenGroups((previous) =>
      previous.has(activeGroupLabel) ? previous : new Set(previous).add(activeGroupLabel),
    );
  }, [activeGroupLabel]);

  /**
   * 화면을 고르면 **검색어를 버린다.**
   *
   * 남겨 두면 들어간 화면에서 사이드바가 걸린 한 줄로 줄어든 채 서서, 형제 화면도 대시보드도
   * 보이지 않는다 — 찾는 일은 끝났고 이제 필요한 것은 **평소의 사이드바**다.
   */
  useEffect(() => {
    setQuery('');
  }, [pathname]);

  /** 레일의 묶음 아이콘을 눌렀을 때 — 사이드바를 펼치고 그 묶음을 연다(이미 열려 있으면 그대로). */
  const openGroupFromRail = (label: string): void => {
    setIsSidebarCollapsed(false);
    setOpenGroups((previous) => (previous.has(label) ? previous : new Set(previous).add(label)));
  };

  const toggleGroup = (label: string): void => {
    setOpenGroups((previous) => {
      const next = new Set(previous);

      if (!next.delete(label)) next.add(label);

      return next;
    });
  };

  /**
   * 걸러는 데 실제로 쓰는 검색어 — **레일에서는 없는 것과 같다**(#1079 검토).
   *
   * ⛔ **판정을 여러 곳에서 각자 하지 않는다.** 레일에는 검색창이 없어(아래 `header`) **지울
   * 수단이 없는데**, 남은 검색어를 어떤 판정은 보고 어떤 판정은 안 보면 **절반만 걸린 사이드바**가
   * 된다 — 실제로 그랬다: 항목은 68개가 다 서는데 섹션 밖 항목만 사라지고, 맞는 것이 없으면
   * 72px 레일에 안내 문단이 아이콘들과 나란히 섰다. 끊는 자리를 하나로 둔다.
   *
   * ⭐ **접을 때 검색어를 지우지는 않는다.** 레일이 그것을 보지 않으므로 남아 있어도 해가 없고,
   * 다시 펼치면 찾던 것이 그대로 있다 — 폭을 잠깐 벌렸다고 사람의 일을 버리지 않는다.
   */
  const activeQuery = isSidebarCollapsed ? '' : query;

  const isSearching = activeQuery.trim() !== '';

  /*
   * **권한으로 먼저 거르고, 그 결과에서 검색한다.** 순서를 바꾸면 검색 0건이 「못 찾았다」인지
   * 「볼 수 없다」인지 갈리지 않는다. 판정할 근거가 없으면(세션이 권한 목록을 주지 않으면)
   * 거르지 않는다 — 계약이 「모른다」와 「없다」를 갈라 두었다.
   */
  const oaAccess = useOaAccess();
  const permissionAccess = toWebAccess(session?.permissions);
  /* OA 공장 전용 화면은 계정 범위에 OA 공장이 «없다고 확인됐을 때만» 감춘다(omf-all-around#89). */
  const access = {
    ...permissionAccess,
    allows: (path: string) =>
      !(oaAccess === 'not-oa' && OA_ONLY_PATHS.has(path)) && permissionAccess.allows(path),
  };
  const allowedGroups = filterNavGroupsByAccess(NAV_GROUPS, access);

  /*
   * 피처 002 — IQC 대기 수. 「검사 조회·판정」 줄과 IQC 탭에 수, 닫힌 「품질 관리」 묶음에 점(확정 항목 2).
   * IQC 화면을 볼 수 없으면 묻지도 보이지도 않는다(US4-3). 1~9, 10 이상 「9+」, 0·실패면 없음.
   */
  const iqcCount = useIqcPendingCount(access.allows(IQC_PATH));
  const iqcBadge: ReactNode =
    iqcCount !== undefined && iqcCount > 0 ? (
      <Badge count={iqcCount} max={9} aria-label={t.iqcPending(iqcCount)} />
    ) : null;
  /*
   * PQC · OQC 탭에도 대기 수(사용자 지시 2026-10-29 · #197). 「검사 조회·판정」 줄 · 묶음 점은 세 탭의 합이다
   * (사용자 지시 2026-10-30 — IQC 1 · PQC 1 이면 메뉴에 2).
   */
  const pqcCount = useInspectionPendingCount('PQC', access.allows(PQC_PATH));
  const oqcCount = useInspectionPendingCount('OQC', access.allows(OQC_PATH));
  const pendingBadge = (count: number | undefined, label: (count: number) => string): ReactNode =>
    count !== undefined && count > 0 ? (
      <Badge count={count} max={9} aria-label={label(count)} />
    ) : null;
  const tabBadgeOf = (path: string): ReactNode =>
    path === IQC_PATH
      ? iqcBadge
      : path === PQC_PATH
        ? pendingBadge(pqcCount, t.pqcPending)
        : path === OQC_PATH
          ? pendingBadge(oqcCount, t.oqcPending)
          : null;
  /* 볼 수 없는 탭은 세지 않는다(위 훅이 묻지 않아 `undefined`). 못 센 탭은 0 으로 더한다 — 아는 수만 보인다. */
  const hubCount = (iqcCount ?? 0) + (pqcCount ?? 0) + (oqcCount ?? 0);
  const hubBadge = pendingBadge(hubCount, t.inspectionPending);
  /* 「결재함」 줄에 내 결재 대기 + 내가 올린 요청(결재 대기) 수, 닫힌 「업무함」 묶음에 점(#361 사용자 지시). */
  const approvalCount = useApprovalPendingCount(access.allows(APPROVAL_INBOX_PATH));
  const approvalBadge = pendingBadge(approvalCount, t.approvalPending);
  /* 「알림센터」 줄에 미확인 알림 수(#361 사용자 지시). */
  const unreadCount = useNotificationUnreadCount(access.allows(NOTIFICATION_CENTER_PATH));
  const unreadBadge = pendingBadge(unreadCount, t.notificationUnread);
  const badgeOf = (paths: readonly string[]): ReactNode =>
    paths.includes(IQC_PATH) || paths.includes(PQC_PATH) || paths.includes(OQC_PATH)
      ? hubBadge
      : paths.includes(APPROVAL_INBOX_PATH)
        ? approvalBadge
        : paths.includes(NOTIFICATION_CENTER_PATH)
          ? unreadBadge
          : null;
  const isLeadAllowed = isNavEntryAllowed(NAV_LEAD, access);

  /* 「검색 결과 없음」의 기준도 **볼 수 있는 것**이다 — 못 보는 항목이 걸렸다고 말할 수 없다. */
  const allowedEntries = [
    ...(isLeadAllowed ? [NAV_LEAD] : []),
    ...allowedGroups.flatMap((group) => group.items),
  ];

  const visibleGroups = filterNavGroups(allowedGroups, activeQuery);

  /*
   * 탭 막대는 **볼 수 있는 탭이 하나뿐이어도** 선다 — 권한에 따라 같은 화면이 탭 막대로도, 경로·제목으로도
   * 보이면 모양이 갈린다(omf-all-around#228). 볼 수 없는 탭은 종전처럼 막대에 세우지 않는다.
   */
  const activeHub = findActiveHub(allowedGroups, pathname) ?? currentTabOnly(pathname);
  const hubTabs =
    activeHub !== null && activeHub.hub.tabs.length > 0 && activeHub.hub.inlineTabs !== true ? (
      <HubTabs hub={activeHub.hub} activePath={activeHub.activePath} badgeOf={tabBadgeOf} />
    ) : null;
  /*
   * 탭이 없는 단일 화면은 탭 막대 자리에 탐색 경로(크럼블)를 세운다(사용자 지시 2026-12-05) — 어느 메뉴의 화면인지
   * 탭 화면과 같은 자리에서 읽힌다. 화면에는 알리지 않는다(`pageHub` 는 탭 막대일 때만) — 화면 머리는 그대로다.
   */
  const singleCrumb = hubTabs === null ? findSingleCrumb(pathname) : null;
  const pageCrumb =
    singleCrumb === null ? null : (
      <div className="page-crumb-bar">
        <Breadcrumb
          aria-label={messages.common.shell.breadcrumb}
          items={singleCrumb.map((label) => ({ label }))}
        />
      </div>
    );
  /* 탭 막대가 섰으면 화면에 알린다 — 그 화면은 경로·제목을 따로 세우지 않는다(`patterns/page-hub.tsx`). */
  const pageHub: PageHub | null =
    hubTabs !== null && activeHub !== null ? { title: localizedLabel(activeHub.hub) } : null;
  const isLeadVisible = isLeadAllowed && matchesNavEntry(NAV_LEAD, activeQuery);

  return (
    <AppShell
      /* 사이드바 폭은 app.css `.app-shell` 이 줄인다(사용자 지시 2026-12-04 · 12-05 · DS 256px → 200px). */
      className="app-shell"
      /* 지금 화면의 메뉴 묶음 — 묶음 단위 화면 규칙(예: 구매 / 자재 관리 표 정렬, `app.css`)이 이 표식으로 고른다. */
      data-nav-group={activeGroupLabel ?? undefined}
      mainLabel={shell.main}
      skipLinkLabel={shell.skipToMain}
      collapsed={isSidebarCollapsed}
      onCollapsedChange={setIsSidebarCollapsed}
      topbar={
        <Topbar
          /* 높이는 app.css `.app-topbar` 가 줄인다(사용자 지시 2026-12-04 · DS 64px → 48px). */
          className="app-topbar"
          brand={
            <span className="topbar-brand">
              <strong>{localizedLabel(SHELL_BRAND)}</strong>
              <AppVersionBadge />
            </span>
          }
          actions={session === null ? undefined : <SessionActions userName={session.userName} />}
        />
      }
      sidebar={
        <Sidebar
          aria-label={shell.mainMenu}
          collapsed={isSidebarCollapsed}
          onCollapsedChange={setIsSidebarCollapsed}
          header={
            /*
             * ⛔ **레일(아이콘 전용)에서는 검색창을 세우지 않는다.** 72px 에 입력칸이 들어가지
             * 않고, 들어간다 해도 결과가 아이콘만 남아 **무엇이 걸렸는지 읽을 수 없다.**
             * 접힌 상태에서 찾으려는 사람은 먼저 펼친다.
             */
            isSidebarCollapsed ? undefined : (
              <SearchInput
                size="sm"
                fullWidth
                aria-label={t.search.label}
                placeholder={t.search.placeholder}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onClear={() => setQuery('')}
                clearLabel={messages.common.clear}
              />
            )
          }
          /*
           * ⛔ **버전은 여기 두지 않는다**(#1320 — 본디 #1240 이 이 자리에 두었다). 탑바의 시스템
           * 이름 옆으로 옮겼다 — 이 자리는 **접으면 사라져서**(레일 72px) 확인하려는 사람이 펼쳐야
           * 했다. 같은 값을 두 자리에 두지도 않는다: 둘이면 어느 쪽을 믿는지 묻게 된다.
           */
        >
          {/*
           * ⚠ **`.sidebar-lead` 는 서식이 아니라 배치를 지키는 자리다.** 섹션 밖 직계 항목은
           * 목록이 넘칠 때 DS 가 48px → 24px 로 줄여 버리고(design-system-v2-webui#103),
           * 선택 배경과 표시선이 절반 높이로 그려진다. 상류가 고쳐지면 이 클래스를 지운다.
           *
           * 이 항목이 **왜 섹션 밖 맨 위인지**는 `nav-tree.ts` 의 `NAV_LEAD` 에 적혀 있다.
           */}
          {isLeadVisible ? (
            <NavItem
              to={NAV_LEAD.to}
              icon={NAV_LEAD.icon}
              className="sidebar-lead"
              title={localizedLabel(NAV_LEAD)}
            >
              {localizedLabel(NAV_LEAD)}
            </NavItem>
          ) : null}
          {/*
           * ⭐ **레일(접힌 사이드바)에는 묶음 아이콘만 둔다**(사용자 지시 2026-11-29). 화면마다 아이콘을 세우면
           * 72px 폭에 아이콘 수십 개가 늘어서 무엇이 어느 묶음인지 읽히지 않는다 — 펼친 사이드바가 묶음 이름으로
           * 시작하듯, 레일도 묶음 일곱 개로 시작한다.
           *
           * 묶음 아이콘을 누르면 **사이드바를 펼치고 그 묶음을 연다.** 레일에는 화면 이름을 적을 폭이 없어
           * 고를 것은 펼친 뒤에 보인다. 지금 보고 있는 화면의 묶음은 고른 모양으로 그리고, 안에 대기 작업이
           * 있으면 점을 단다(DS 가 레일에서 배지를 모서리 점으로 줄인다).
           */}
          {isSidebarCollapsed
            ? /* 레일에서 `activeQuery` 가 비므로 이 목록은 `NAV_GROUPS` 와 같다 — 자료는 한 길이다. */
              visibleGroups.map((group) => (
                <SidebarItem
                  key={group.label}
                  icon={group.icon}
                  active={group.label === activeGroupLabel}
                  badge={
                    group.items.some((item) => badgeOf(navEntryPaths(item)) !== null) ? (
                      <Badge dot aria-label={t.group.hasWork} role="img" />
                    ) : undefined
                  }
                  onClick={() => openGroupFromRail(group.label)}
                >
                  {localizedLabel(group)}
                </SidebarItem>
              ))
            : visibleGroups.map((group) => {
                /*
                 * ⭐ **검색 중에는 맞는 묶음을 강제로 펼친다.** 접혀 있으면 맞는 항목을 찾아
                 * 놓고도 보이지 않아 「결과 없음」과 구별되지 않는다. 접힘 상태 자체는 건드리지
                 * 않아, 검색어를 지우면 **사람이 정해 둔 모양으로 그대로 돌아온다.**
                 */
                const isOpen = isSearching || openGroups.has(group.label);

                return (
                  <NavGroup
                    key={group.label}
                    label={localizedLabel(group)}
                    icon={group.icon}
                    /*
                     * 손잡이는 「화면 N개」라고 읽어 준다 — 탭 묶음은 한 줄이지만 **화면은 탭 수만큼**이다.
                     * 권한으로 걸러진 뒤의 묶음이라 볼 수 없는 탭은 세지 않는다.
                     */
                    count={group.items.reduce((sum, item) => sum + navEntryPaths(item).length, 0)}
                    isOpen={isOpen}
                    /*
                     * ⛔ **검색 중에는 잠근다.** 강제로 펼쳐 둔 상태라 눌러도 화면이 바뀌지 않는데,
                     * 누름이 접힘 상태를 조용히 뒤집으면 그 결과가 **검색어를 지운 뒤에** 드러난다 —
                     * 「접기」를 눌렀는데 열려 있거나, 열어 둔 것이 닫혀 있다. 상태를 거짓으로
                     * 알리는 컨트롤을 두지 않는다.
                     */
                    isLocked={isSearching}
                    onToggle={() => toggleGroup(group.label)}
                    hasWork={group.items.some((item) => badgeOf(navEntryPaths(item)) !== null)}
                  >
                    {group.items.map((item) => (
                      <NavItem
                        /* 검색 중에는 묶음 줄과 그 첫 탭 줄이 같은 주소라 이름까지 열쇠에 넣는다(omf-all-around#387). */
                        key={`${item.to} ${item.label}`}
                        to={item.to}
                        paths={navEntryPaths(item)}
                        icon={item.icon}
                        className="nav-child"
                        badge={badgeOf(navEntryPaths(item))}
                        title={localizedLabel(item)}
                      >
                        {/* vi 는 사이드바 전용 짧은 이름이 있으면 그것을 그린다(#449) — 화면 제목·탭·경로는 긴 이름 그대로. */}
                        {navSidebarLabel(item)}
                      </NavItem>
                    ))}
                  </NavGroup>
                );
              })}
          {/*
           * 맞는 것이 하나도 없을 때. ⛔ **빈 목록을 그대로 두지 않는다** — 사이드바가 통째로
           * 비면 사람은 화면이 깨진 것으로 읽는다.
           */}
          {hasNoNavMatch(allowedEntries, activeQuery) ? (
            <p className="nav-search-empty">{t.search.empty}</p>
          ) : null}
        </Sidebar>
      }
    >
      {hubTabs ?? pageCrumb}
      <PageHubContext.Provider value={pageHub}>{children}</PageHubContext.Provider>
    </AppShell>
  );
};
