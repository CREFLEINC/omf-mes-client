/**
 * 관리웹 주 메뉴의 **차례와 묶음** — 셸이 그대로 읽어 그린다.
 *
 * ⭐ **JSX 가 아니라 데이터다.** 사이드바 항목이 44개(탭을 펴면 화면 75개)·묶음이 8개인데 화면 검색과 섹션 접기는 이 목록을
 * **훑어야** 하고, 트리가 JSX 로만 있으면 훑을 대상이 없다(#1079). 그리는 일은 `layout.tsx`가,
 * 무엇을 어느 차례로 그릴지는 이 파일이 갖는다.
 *
 * ⭐ **항목마다 적힌 배치 근거가 이 파일의 본체다.** 차례는 업무 순서이거나 분류이고, 그 판단의
 * 이유가 사라지면 다음 사람이 「보기 좋은 순서」로 다시 섞는다. 항목을 더하거나 옮길 때는
 * **왜 그 자리인지**를 같은 자리에 적는다.
 *
 * ⛔ **여기에 조건을 들이지 않는다.** 권한·기능 토글로 항목을 감추는 일이 생기면 그 판단은 읽는
 * 쪽이 지고, 이 파일은 「있는 화면 전부」를 차례대로 적은 목록으로 남는다 — 조건이 섞이면
 * 「왜 안 보이나」를 두 파일에서 찾게 된다.
 *
 * ⛔ **라벨을 `@omf-mes/i18n` 으로 옮기지 않는다.** 이 문구들은 화면 **이름**이라, 옮기면 차례와
 * 이름이 두 파일로 갈려 배치 근거 주석이 이름에서 멀어진다. 셸이 `messages` 에서 가져오는 것은
 * 로그아웃 같은 **동작** 문구뿐이고 그 경계를 여기서 넘지 않는다.
 *
 * ⭐ **베트남어도 그래서 여기 있다**(`labelVi` · #1113). 이름을 옮기는 일과 이름을 번역하는 일은
 * 같은 자리에서 일어나야 한다 — 사전을 따로 두면 항목을 더한 사람이 번역을 빠뜨리고, 그 빠짐은
 * 이름을 읽는 쪽에서만 드러난다. 새 항목은 `label` 과 `labelVi` 를 **함께** 적는다.
 */

import { activeLocale } from '@omf-mes/i18n';

import { localizedLabel, type LocalizedLabel } from '../patterns/localized-label';

/**
 * 탭 묶음 안의 화면 하나 — 주소와 두 언어의 탭 이름. 아이콘은 묶음의 것을 쓴다.
 *
 * 탭 이름은 **그 화면의 원래 메뉴 이름**이다. 화면 제목·브레드크럼·검색이 같은 말을 해야
 * 사람이 「이 탭이 그 화면」임을 알아본다.
 */
export interface NavTab extends LocalizedLabel {
  readonly to: string;
  /** 이 탭이 품은 옛 화면의 주소 — 그중 하나라도 볼 수 있으면 탭을 세운다(`NavEntry.alsoFor` 와 같은 뜻 · 탭 묶음용). */
  readonly alsoFor?: readonly string[];
}

/** 메뉴 항목 하나 — 주소 · 아이콘(Material Symbols 리가처) · 두 언어의 보이는 이름. */
export interface NavEntry extends LocalizedLabel {
  /** 탭 묶음이면 **첫 탭의 주소**다(`nav-tree.test.ts` 가 그 짝을 잰다). 권한으로 탭이 걸러지면 셸이 볼 수 있는 첫 탭으로 바꿔 건다. */
  readonly to: string;
  readonly icon: string;
  /**
   * 있으면 **탭 묶음**이다 — 짝을 이루는 화면 여럿을 사이드바 한 줄로 세우고, 본문 위의 탭
   * 막대로 오간다(`hub-tabs.tsx`). 탭 하나가 기존 화면 하나라 주소·화면 코드·권한은 탭마다
   * 그대로다. 탭은 둘 이상이다 — 하나뿐이면 묶음이 아니다.
   */
  readonly tabs?: readonly NavTab[];
  /** 탭 묶음의 탭을 **화면이 직접 그린다** — 셸 탭 막대를 세우지 않는다(사이드바 선택·권한은 묶음 그대로). */
  readonly inlineTabs?: true;
  /**
   * 탭 없는 화면의 탐색 경로(크럼블)를 **화면이 직접 그린다** — 셸이 세우지 않는다. 경로 옆 같은 줄에 갱신 단추 같은
   * 화면 일을 두는 화면이다(작업계획 · W/O 진행현황 조회 등). 없으면 셸이 본문 맨 위에 「묶음 › 항목」을 세운다.
   */
  readonly ownCrumb?: true;
  /**
   * 화면 맨 위에 **화면이 직접 그린 탭**이 있다 — 탭이 어느 화면인지 말하므로 셸이 탐색 경로(크럼블)를 세우지 않는다
   * (사용자 지시 2026-12-05 「생산라인 관리는 탭이 있으니 크럼블 제거」 · 사용자 역할 권한 관리 · 공통코드·조직·작업자도).
   */
  readonly screenTabs?: true;
  /**
   * `screenTabs` 화면의 **화면 안 탭** — 사이드바 검색만 쓴다(omf-all-around#465). 탭 이름으로 걸리면 탭 묶음의 탭처럼
   * 화면 이름(「설비」)으로 서고, 누르면 그 탭이 열린 주소(`?view=` · `?tab=`)로 간다. 사이드바 줄 · 권한 ·
   * 크럼블은 이것을 보지 않는다 — 같은 화면이라 권한은 항목 것 그대로다. 값은 화면의 탭 정의(i18n)와 같게 둔다.
   */
  readonly screenTabLinks?: readonly NavTab[];
  /**
   * 이 화면이 **품은 옛 화면의 주소**(탭 없는 항목만). 그중 하나라도 볼 수 있으면 항목을 세운다 — 옛 화면 권한만 가진
   * 사람이 합친 뒤에 메뉴를 잃지 않게. 권한 코드가 아니라 주소다(코드는 `web-screen-catalog` 한 곳이 안다).
   */
  readonly alsoFor?: readonly string[];
  /**
   * **사이드바에서만** 쓰는 짧은 베트남어 이름(사용자 결정 2026-12-06 · omf-all-around#449).
   *
   * 사이드바 2단 이름 칸은 약 136px(배지가 서는 항목은 약 102px)이라 긴 `labelVi` 는 「…」로 잘린다.
   * 화면 제목·탭·탐색 경로·안내 문구는 계속 `labelVi`(긴 이름)를 쓴다 — 짧은 이름은 사이드바 글자뿐이고,
   * 전체 이름은 항목의 툴팁(`title`)과 메뉴 검색에 남는다. 없으면 `labelVi` 를 그린다. 한국어는 늘 `label`.
   */
  readonly sidebarLabelVi?: string;
}

/**
 * 사이드바 항목이 **그리는** 이름 — vi 이고 `sidebarLabelVi` 가 있으면 그것, 아니면 `localizedLabel`.
 *
 * ⛔ 화면 제목·탭·경로에는 쓰지 않는다. 거기는 `localizedLabel`(긴 이름)이다.
 */
export const navSidebarLabel = (entry: NavEntry): string =>
  activeLocale() === 'vi' && entry.sidebarLabelVi !== undefined
    ? entry.sidebarLabelVi
    : localizedLabel(entry);

/**
 * 이름 붙은 업무 묶음. 섹션 라벨은 DS 가 `role="group"` 의 접근명으로도 쓴다.
 *
 * ⚠ **묶음의 신원은 `label`(한국어) 이다.** 펼침 상태의 키도 「지금 보고 있는 묶음」 판정도 그
 * 값으로 도는데, 보이는 이름으로 돌면 **언어를 바꾸는 순간 열어 둔 묶음이 사라진다.** 언어에
 * 따라 갈리는 것은 **그리는 글자**뿐이다(`layout.tsx`).
 */
export interface NavGroup extends LocalizedLabel {
  /**
   * 묶음 손잡이의 아이콘(Material Symbols 리가처).
   *
   * ⭐ **아이콘은 묶음이 갖고 항목은 그리지 않는다.** 묶음 아래 항목들은 아이콘 없이 들여 써서
   * 세로 안내선으로 묶는다 — 아이콘이 일흔 개 서 있으면 눈이 아이콘을 훑느라 이름을 놓친다.
   * 항목의 `icon` 은 레일(아이콘 전용 폭)에서만 그린다.
   */
  readonly icon: string;
  readonly items: readonly NavEntry[];
}

/**
 * 묶음에 속하지 않는 맨 위 한 항목.
 *
 * ⛔ **둘로 늘리지 않는다.** 섹션 밖 항목은 DS 에서 목록의 직계 flex 자식이 되어 배치 보정이
 * 따로 필요하고(`layout.tsx` 의 `.sidebar-lead` · #1077), 늘어나면 그 보정을 빠뜨린 항목이
 * 생긴다. 둘째가 필요해지는 날은 **그 둘이 묶음인지**를 먼저 묻는다. 배열이 아니라 항목 하나인
 * 것도 그래서다 — 배열이면 둘째가 조용히 들어온다.
 */

/*
 * W-CO-05 — **맨 위이고 섹션이 없다.** 이 화면은 어느 업무 묶음에도 속하지 않고
 * 모든 묶음의 숫자를 모아 보인다. 「기준정보」 아래에 넣으면 마스터 관리 화면들
 * 사이에 서서 분류가 무너지고, 자기 섹션을 하나 만들면 항목 하나짜리 섹션이 생겨
 * 제목이 항목보다 무거워진다.
 */
export const NAV_LEAD: NavEntry = {
  to: '/dashboard',
  icon: 'dashboard',
  label: '통합 대시보드',
  labelVi: 'Bảng điều khiển',
};

/**
 * 묶음들 — **배열 순서가 사이드바 순서다.**
 *
 * ⭐ **묶음의 뼈대는 「MES 메뉴 아키텍처」이고, 차례는 「매일 일하는 순서」다**(사용자 2026-10-20).
 * 매일 여는 업무 묶음(구매/자재 → 품질 → 생산 → 영업/출하)과 자기에게 온 것을 보는 업무함을
 * 앞에 두고, **정해 두고 가끔 여는 묶음**(기준정보 관리 → 시스템 관리)을 뒤에 둔다(설비 보전 관리는
 * 메뉴에서 감췄다 · 2026-11-20). 아키텍처는 기준정보를 맨 앞에 두었으나, 자주 열지 않는 마스터가 첫 줄을 차지하면 매일
 * 쓰는 묶음이 아래로 밀린다.
 *
 * ⭐ **짝을 이루는 화면은 탭 묶음 한 줄로 선다**(`tabs` · 사용자 2026-10-20). 같은 데이터를 나눠
 * 갖거나 한 흐름의 앞뒤인 화면들이고, 대부분 자주 열지 않는 설정·마스터라 한 줄씩 차지하면
 * 매일 쓰는 화면이 그 사이에 묻힌다. 탭 하나가 기존 화면 하나이므로 주소·화면 코드·권한은
 * 화면마다 그대로다.
 *
 * ⚠ **주소는 옮기지 않았다.** 항목이 묶음을 옮겨도 `to` 의 앞머리(`/equipment` · `/master-data`
 * …)는 그대로다 — 주소는 화면 코드·권한·북마크가 붙잡고 있는 열쇠이고 묶음은 보이는 자리일
 * 뿐이라, 묶음을 바꿀 때마다 주소를 바꾸면 그 셋이 함께 흔들린다.
 *
 * ⭐ **ERP 에서 받은 것을 보기만 하는 화면은 업무 묶음에 두지 않는다** — 「시스템 관리 > ERP
 * 연동 현황·이력」의 탭으로 모았다(사용자 2026-10-20). 업무 묶음에는 MES 가 일하는 화면만 선다.
 *
 * ⚠ **묶음의 `labelVi` 는 「Quản lý …」를 떼고 짧게 쓴다**(사용자 결정 2026-12-06). 사이드바 200px 에서 묶음 이름
 * 칸은 약 92px(한국어 「구매 / 자재 관리」가 딱 맞는 폭)이라, 「Quản lý mua hàng / vật tư」처럼 쓰면 모두
 * 「Quản lý …」로 잘려 묶음끼리 구별되지 않았다. 새 묶음도 이 칸에 들어가는 이름으로 짓는다. 화면들의 vi
 * 탐색 경로(`breadcrumbRoot` · `menuPath`)도 같은 짧은 이름을 쓴다 — 사이드바와 경로가 같은 말을 해야 한다.
 */
export const NAV_GROUPS: readonly NavGroup[] = [
  /*
   * 구매 / 자재 관리 — **입고 → 재고 → 출고 3축이다**(사용자 2026-10-20 · 1단계). 상용 MES·WMS 가
   * 자재를 나누는 축이고, 사이드바 한 줄이 「대상」 하나다(동작 이름은 탭으로 내렸다). 흐름이 남긴
   * 전표를 가로질러 보는 물류 전표 조회가 끝에 선다.
   *
   * ⚠ **입하와 입고를 가른다.** 입하는 «도착»이고 입고는 «창고로 받아들임»이다 — 아키텍처가
   * 둘을 따로 세웠다. 입고 처리(W-01-10)는 입고 관리 화면의 창이다. IQC 수입검사는 「품질 관리」에 있다 —
   * 입고 관리는 검사 단계를 보이기만 한다.
   *
   * ⭐ 2단계(입고 작업대 — 상태 탭 하나로 예정·입하·검사 대기·입고 대기를 오가는 한 화면)는 사용자가
   * 1단계를 써 본 뒤 정한다.
   */
  {
    label: '구매 / 자재 관리',
    labelVi: 'Mua / vật tư',
    icon: 'inventory_2',
    items: [
      /*
       * 입고 관리 — 들어올 것(아직 다 들어오지 않은 P/O 라인)을 보고 → 도착한 것을 등록하고 → 창고로 받아들인다.
       * 입하 등록(W-01-03) · 입고 처리(W-01-10)는 입고 관리 화면(W-01-09) 안에서 한다(사용자 지시 2026-10-21 「분리된 화면을
       * 그 화면으로 차츰 모은다」 · 2026-10-23 탭 합치기). 옛 「자재 입고 처리」 탭(입하 전표 기준)은 뺐다 — 발주 없이
       * 들어오는 입하가 없어(사용자 확인 2026-10-23) 발주 기준 화면이 입하를 다 품는다.
       * 「초과분 발주 연결」은 오른쪽 창이던 것을 둘째 탭으로 뗐다(사용자 지시 2026-10-28). 설계 화면 코드가 없어 입고 관리의
       * 코드를 따른다(web-screen-catalog.ts `WEB_SCREEN_TABS`).
       */
      {
        to: '/logistics/inbound-schedule',
        icon: 'local_shipping',
        label: '입고 관리',
        labelVi: 'Quản lý nhập kho',
        tabs: [
          {
            to: '/logistics/inbound-schedule',
            label: '입고 관리',
            labelVi: 'Quản lý nhập kho',
            /*
             * 입하 등록(W-01-03)만 가진 사람도 이 화면에서 그 일을 한다. 입고 처리(W-01-10)는 이 화면에서 없어졌다 —
             * 구매 입고는 PDA 적치로 한다(피처 009 · omf-all-around#294).
             */
            alsoFor: ['/logistics/over-receipt-split'],
          },
          {
            to: '/logistics/inbound-excess',
            label: '초과분 발주 연결',
            labelVi: 'Liên kết phần vượt với P/O',
          },
          /*
           * W-01-14 — 공급사·품목으로 자재 관리 LOT 을 미리 만들고 대기 LOT 을 보고 폐기한다(005 · omf-all-around#254).
           * 라벨은 POP P-01-01 에서만 찍는다.
           */
          {
            to: '/logistics/material-lot-issue',
            label: '자재 관리 LOT 발행',
            labelVi: 'Phát hành LOT quản lý vật tư',
          },
          /*
           * W-01-16 — 새 흐름 입하 LOT 의 P/O 매칭을 고치고 최종 마감한다(005 · omf-all-around#254). 탭 묶음의 마지막이다
           * (screens/W-01-16.md 「진입·이동」).
           */
          {
            to: '/logistics/inbound-work-record',
            label: '입하/입고 작업 기록',
            labelVi: 'Nhật ký công việc nhập hàng / nhập kho',
          },
        ],
      },
      /*
       * 자재 재고 관리 — 원자재 · 부자재 · 반제품을 다룬다(반제품은 사용자 결정 2026-12-10). 제품은 영업/출하의
       * 「제품 재고 관리」가 같은 화면을 범위만 바꿔 쓴다(omf-all-around#375 · `patterns/stock-scope.ts`). 재고실사는 현황 관리 정보 탭 · [실사 이력] 창으로
       * (omf-all-around#393), 재고 직접 등록(W-01-17)은 현황 관리 「재고 작업」 › [재고 직접 등록]으로 합쳤다
       * (omf-all-around#400 — 옛 주소는 현황 관리를 열고 등록 창을 띄운다). 남은 탭이 현황 관리 하나라 탭 묶음이
       * 아닌 메뉴 한 줄로 둔다(탭 하나짜리 묶음은 두지 않는다 — `nav-tree.test.ts`).
       */
      {
        to: '/logistics/stock-status',
        icon: 'inventory',
        label: '자재 재고 관리',
        labelVi: 'Quản lý tồn kho vật tư',
        sidebarLabelVi: 'Tồn kho vật tư',
      },
      /*
       * 출고 관리 — 셋 다 **출고 전표를 만든다**: 생산으로 내보내고(자재 불출) · 공급사로 되돌려
       * 보내고(반품) · 장부에서 덜어낸다(폐기·기타출고).
       *
       * ⚠ **자재 불출 요청(W-02-10)은 생산 관리에서 옮겨 왔다**(사용자 2026-10-20). 요청하는 사람은
       * 생산 담당이지만 결과는 자재 출고이고, 아키텍처의 「자재 불출 / 재고 관리」 자리도 여기다.
       * 상용 제품도 불출을 자재 쪽에 둔다. 화면 이름도 「추가 자재 출고 요청」에서 「자재 불출 요청」
       * 으로 바꿨다 — 출고 관리 안에서 「출고」를 되풀이하지 않고, 생산으로 내보내는 출고임을 말한다.
       */
      {
        to: '/production/material-issue-requests',
        icon: 'outbox',
        label: '출고 관리',
        labelVi: 'Quản lý xuất kho',
        tabs: [
          /*
           * 탭 이름은 자재가 나가는 창고다(사용자 결정 2026-12-09) — W/O 자재는 생산 창고에서 라인으로, 보충은 자재 창고에서
           * 생산 창고로 나간다. 둘 다 서버의 같은 출고 요청 문서이고 유형(WORK_ORDER · REPLENISHMENT)만 다르다.
           * PDA 메뉴 「생산창고 출고」 · 「자재 출고·피킹」과 짝이다.
           *
           * 「생산 창고 출고」 — 「추가 출고 요청」(W-02-10)과 「출고 요청 현황」(W-02-11)을 한 탭으로 합쳤다(사용자 결정 2026-12-09).
           * 같은 문서를 만들고 보는 두 탭이었다. 요청 목록 · 상세 · 부족 옆 오른쪽 칸에서 새 요청을 만든다.
           */
          {
            to: '/production/material-issue-requests',
            label: '생산 창고 출고',
            labelVi: 'Xuất kho sản xuất',
          },
          /* 「자재 창고 출고」 W-02-12 생산 창고 보충 — 생산 창고가 자재 창고에 W/O 없이 자재를 요청한다(피처 004, 시안 검토 1). */
          {
            to: '/production/warehouse-replenishment',
            label: '자재 창고 출고',
            labelVi: 'Xuất kho vật tư',
          },
          /* 생산 창고 보충의 자동 보충 실행 시각 — 관리 품목 보기 위에서 탭으로 뗐다(사용자 지시 2026-12-09). */
          {
            to: '/production/warehouse-replenishment-settings',
            label: '자동 보충 설정',
            labelVi: 'Cài đặt bổ sung tự động',
          },
          {
            to: '/logistics/supplier-return',
            label: '공급사 반품',
            labelVi: 'Trả hàng nhà cung cấp',
          },
          {
            to: '/logistics/disposal-issue',
            /* 두 이름은 가운뎃점 대신 「및」(사용자 지시 2026-11-27). */
            label: '폐기 및 기타출고',
            labelVi: 'Xuất hủy và xuất khác',
          },
        ],
      },
      /*
       * W-01-13 — **섹션 맨 뒤다.** 입하·입고·출고·이동 전표를 가로질러 찾고 되돌리는 자리라 세 축
       * 어디에도 들지 않는다. 이름을 「물류 전표 조회·취소」로 바꿨다 — 「진행현황」보다 무엇을
       * 하는 곳인지(전표를 찾는다)가 먼저 읽힌다. 취소가 승인을 타지만 하는 일은 결재가 아니라
       * 상신과 실행이라 결재함이 아니다.
       */
      {
        to: '/logistics/document-progress',
        icon: 'manage_search',
        label: '물류 전표 조회·취소',
        labelVi: 'Tra cứu · hủy chứng từ logistics',
        sidebarLabelVi: 'Chứng từ logistics',
      },
    ],
  },
  /*
   * 품질 관리 — **독립 영역이다.** 검사를 IQC(입하) → PQC(공정) → OQC(출하) 흐름 차례로 세우고,
   * 검사기준·코드, 이력, 그리고 LOT 상태·보류·승인·처분의 판정 갈래가 뒤따른다.
   *
   * ⚠ IQC 는 자재 쪽에서, OQC 는 출하 쪽에서 옮겨 왔다 — 아키텍처가 검사를 업무 흐름이 아니라
   * 품질 한 곳에 모았다. 검사기준·불량코드·판정코드도 같은 이유로 기준정보에서 옮겼다.
   */
  {
    label: '품질 관리',
    labelVi: 'Chất lượng',
    icon: 'verified',
    items: [
      /*
       * 검사 조회·판정 — IQC · PQC · OQC 판정 화면을 사이드바 한 줄 · 본문 맨 위 탭으로 묶는다(사용자 2026-10-26 · 입하 예정 조회와 같은 모양).
       * 탭 하나가 기존 화면 하나라 주소·권한·다른 화면에서 거는 연결은 그대로다.
       */
      {
        to: '/logistics/iqc-inspection',
        icon: 'troubleshoot',
        label: '검사 조회·판정',
        labelVi: 'Tra cứu · đánh giá kiểm tra',
        sidebarLabelVi: 'Kiểm tra',
        tabs: [
          {
            to: '/logistics/iqc-inspection',
            label: 'IQC (수입검사)',
            labelVi: 'IQC (kiểm tra đầu vào)',
          },
          {
            to: '/quality/pqc-inspections',
            label: 'PQC (공정검사)',
            labelVi: 'PQC (kiểm tra công đoạn)',
          },
          {
            to: '/shipment/oqc-inspection',
            label: 'OQC (출하검사)',
            labelVi: 'OQC (kiểm tra xuất hàng)',
          },
        ],
      },
      /*
       * 검사 기준 관리 — 예전 「품질 기준 정보」 탭 묶음(검사 기준 · 검사 수준 설정)이었다(사용자 2026-10-26).
       * 검사 수준 설정(W-03-12)은 검사 기준 화면의 IQC 기준 상세로 합쳐 탭이 하나만 남아 묶음을 풀었다(omf-all-around#357).
       * 검사표 기준(W-06-24 · OA 전용)은 검사 기준 탭에 합쳤다 — OA 공장 계정은 검사 유형 PQC 가 검사표 기준을 연다(omf-all-around#255).
       */
      {
        to: '/master-data/inspection-standard',
        icon: 'rule_settings',
        label: '검사 기준 관리',
        labelVi: 'Quản lý tiêu chuẩn kiểm tra',
        sidebarLabelVi: 'Tiêu chuẩn kiểm tra',
      },
      /*
       * 품질 코드 관리 — 검사 판정 때 고르는 코드 목록(불량·원인코드 · 판정 유형 코드)을 한 묶음으로(사용자 지시 2026-10-29 · omf-all-around#208).
       * 묶음 이름은 「불량·판정 코드」에서 「품질 코드 관리」로 바꿨다(사용자 지시 2026-10-29 · #209).
       * 「품질 기준 정보」는 검사를 어떻게 할지 정하는 기준만 남긴다.
       */
      {
        to: '/master-data/defect-cause-code',
        icon: 'report',
        label: '품질 코드 관리',
        labelVi: 'Quản lý mã chất lượng',
        sidebarLabelVi: 'Mã chất lượng',
        tabs: [
          /*
           * 불량·원인코드 화면 안 하위 탭(불량코드 · 원인코드 · 공정 매핑)을 탭 막대 한 줄로 폈다(사용자 지시 · #208).
           * 원인코드 탭은 없앴다(omf-all-around#239). 공정 매핑 주소는 W-06-03 의 화면 코드·권한을 따른다(web-screen-catalog.ts `WEB_SCREEN_TABS`).
           */
          { to: '/master-data/defect-cause-code', label: '불량코드', labelVi: 'Mã lỗi' },
          {
            to: '/master-data/defect-process-mapping',
            // 탭 이름 「공정 매핑」 → 「불량코드 공정 연결」(사용자 지시 2026-10-29 · #209) — 무엇을 잇는지 드러낸다.
            label: '불량코드 공정 연결',
            labelVi: 'Liên kết mã lỗi - công đoạn',
          },
        ],
      },
      /*
       * 검사 실적·결과 — 검사실적·검사결과 조회와 제품 검사표 조회(W-03-13 · OA 전용 · omf-all-around#89)를 사이드바 한 줄 ·
       * 본문 위 탭으로 묶는다(omf-all-around#210 · #217). 둘 다 검사가 끝난 결과를 보는 「조회」 갈래다.
       * 제품 검사표 탭은 OA 공장이 없는 계정에서 셸이 거른다(`OA_ONLY_PATHS`).
       */
      {
        to: '/quality/inspection-results',
        icon: 'analytics',
        // 「검사 결과 조회」 → 「검사 실적·결과」(사용자 지시 2026-11-02 · #217)
        label: '검사 실적·결과',
        labelVi: 'Tra cứu kết quả kiểm tra',
        sidebarLabelVi: 'Kết quả kiểm tra',
        tabs: [
          /*
           * 「검사 실적·결과」 한 탭 안의 보기 단추(검사 결과 | 불량 분석)를 탭 둘로 나눴다(사용자 지시 2026-12-09).
           * 불량 분석은 화면 코드가 따로 없어 권한은 검사 실적·결과(W-03-05)를 따른다(`web-screen-catalog.ts`).
           */
          {
            to: '/quality/inspection-results',
            label: '검사 결과',
            labelVi: 'Kết quả kiểm tra',
          },
          {
            to: '/quality/defect-analysis',
            label: '불량 분석',
            labelVi: 'Phân tích lỗi',
          },
          {
            to: '/quality/inspection-sheets',
            label: '제품 검사표',
            labelVi: 'Phiếu kiểm tra sản phẩm',
          },
        ],
      },
      /*
       * LOT 상태 — LOT 을 찾아 이력을 보고 상태를 바꾸고, 의심 자재 LOT 을 보류한다(omf-all-around#210). 종전 「LOT 상태
       * 이력」 · 「LOT 상태 변경」 탭은 「LOT 현황」에 합쳤다(사용자 결정 2026-12-08) — 이력은 LOT 상세의 「LOT 변경 이력」 탭,
       * 상태 변경은 상세 표 아래 「상태 변경」 줄이다.
       */
      {
        to: '/quality/lot-status',
        icon: 'history',
        label: 'LOT 상태',
        labelVi: 'Trạng thái LOT',
        tabs: [
          { to: '/quality/lot-status', label: 'LOT 현황', labelVi: 'Tình hình LOT' },
          {
            to: '/quality/suspicious-material-hold',
            label: '의심자재 보류',
            labelVi: 'Tạm giữ vật tư nghi ngờ',
          },
        ],
      },
      /* W-03-10 「부적합 처분 관리」는 메뉴에서 뺐다 — 처분은 검사 조회·판정 IQC · OQC 탭의 처분 상자가 한다(omf-all-around#354). */
    ],
  },
  /*
   * 생산 관리 — ERP W/O 를 받아 보고 → MES W/O 로 확정·배포하고 → 진행을 보고 → 마감한다. 바뀐 ERP W/O 를
   * 확인하는 탭과 예외 갈래인 긴급 발행은 메뉴에서 감췄다(아래 W-02-06 · W-02-07 자리).
   */
  {
    label: '생산 관리',
    labelVi: 'Sản xuất',
    icon: 'factory',
    items: [
      /*
       * 작업지시 목록 — 받은 ERP W/O 를 보고, 그것이 «바뀌었을 때» 판정한다(W-02-06). 옛 이름의
       * 「P/O」는 서버 용어 정리로 구매오더만 뜻하게 되었다(서버 `CONTEXT.md` 「오더」 · #731 —
       * P/O = 구매오더 · ERP W/O = ERP 에서 받은 생산 오더 · 맨 「W/O」 = MES W/O). 처리하는 대상은
       * 화면 안에서 계속 「ERP W/O」, 「W/O」로 부른다.
       *
       * 이름은 화면 제목(`erpWorkOrderFlow.title`)과 같아야 하고, 안내용 메뉴 경로 시험(`nav-menu-path.test.ts`)이
       * 그 짝을 잰다.
       *
       * 「작업지시 목록」(W-02-01)은 작업함과 처리 화면이다. 옛 W-02-02(W/O 전개와 편성)와 W-02-03(4M 자원배정)은
       * 처리 화면의 단계로 합쳐 메뉴에도 탭에도 두지 않는다. 옛 주소는 `?productionOrderId=`, `?productionPlanId=`로
       * 대상을 찾아 처리 화면으로 넘긴다(`production-order/process/legacy-redirects.tsx`, omf-all-around#129).
       */
      {
        to: '/production/production-orders',
        ownCrumb: true,
        icon: 'account_tree',
        label: '작업계획',
        labelVi: 'Kế hoạch sản xuất',
      },
      /*
       * W-02-06 ERP W/O 변경 확인은 **메뉴에서 감춘다**(사용자 지시 2026-11-27) — 주소·화면·서버는 남긴다.
       * 노트북 DB 의 ERP W/O 3,015건 중 변경 수신이 0건이고, 확인 기록은 다른 업무를 막지 않는다.
       * 다시 세우면 자리는 「작업계획」의 둘째 탭이다(`tabs: [작업계획, ERP W/O 변경 확인]`).
       */
      /*
       * W-02-04(W/O 확정, 배포)는 메뉴에서 뺐다. 배포는 「작업지시 목록」 작업함의 일괄 배포와 처리 화면 마지막 단계가
       * 맡는다(화면 구성 규범 C-17, T-W-C). 옛 주소는 작업함의 「배포 대기」 조건으로 넘어간다.
       */
      /*
       * W-02-07 긴급 W/O 발행은 **메뉴에서 감춘다**(사용자 지시 2026-11-20) — 주소·화면은 남긴다. 다시 세우면
       * 자리는 여기다(계획을 거치지 않는 갈래라 정규 흐름 뒤).
       */
      {
        to: '/production/work-order-progress',
        ownCrumb: true,
        icon: 'monitoring',
        label: 'W/O 진행현황 조회',
        labelVi: 'Tra cứu tiến độ W/O',
      },
      /*
       * W-02-13 · W-02-14(피처 015) — 「W/O 진행현황 조회」 바로 아래 나란히(W-02-09 「LOT 생산 이력 조회」 자리).
       * 정방향과 역방향 모두 「투입 → W/O → 생산 LOT」을 지나 생산이 가진 자료다. 권한이 따로라 두 항목이다.
       */
      {
        to: '/production/material-trace',
        ownCrumb: true,
        icon: 'timeline',
        label: '자재 기준 생산 추적',
        labelVi: 'Truy vết sản xuất theo vật tư',
        sidebarLabelVi: 'Truy vết theo vật tư',
      },
      {
        to: '/production/product-trace',
        ownCrumb: true,
        icon: 'manage_search',
        label: '제품 기준 역추적',
        labelVi: 'Truy vết ngược theo sản phẩm',
        sidebarLabelVi: 'Truy ngược theo SP',
      },
      /* W-02-05 — 진행을 본 뒤 닫는다. 생산 흐름의 끝이다. */
      {
        to: '/production/work-order-close',
        ownCrumb: true,
        icon: 'archive',
        /* 사이드바 폭을 줄이려 「W/O 마감·ERP 실적 송신」에서 줄였다(사용자 지시 2026-12-05). */
        label: 'W/O 마감',
        labelVi: 'Đóng W/O',
      },
    ],
  },
  /*
   * 영업 / 출하 관리 — 출하지시 편성 → 예정(피처 012: 긴급 직행 · 출하 내역은 메뉴에서 뺐다),
   * 그리고 확정된 출하가 되돌아오는 반품·클레임 갈래가 뒤따른다. OQC 판정은 「품질 관리」로 옮겼다.
   */
  {
    label: '영업 / 출하 관리',
    labelVi: 'Xuất hàng',
    icon: 'local_shipping',
    items: [
      {
        to: '/shipment/shipment-request-create',
        icon: 'assignment',
        label: '출하작업지시 생성',
        labelVi: 'Import lệnh xuất hàng · tạo lệnh sản xuất',
        sidebarLabelVi: 'Tạo lệnh xuất hàng',
      },
      {
        to: '/shipment/shipment-schedule',
        icon: 'event_note',
        label: '출하 예정 목록',
        labelVi: 'Danh sách kế hoạch xuất hàng',
        sidebarLabelVi: 'Kế hoạch xuất hàng',
        /*
         * 피처 012 T064 · FR-024 — 「출하 취소(송신 전)」(W-04-12)만 가진 역할도 이 화면에서 취소 · 확정을 한다.
         * 역할 저장값을 바꾸지 않고 메뉴를 세운다.
         */
        alsoFor: ['/shipment/shipment-confirm'],
      },
      /*
       * 피처 012 — 긴급 직행 출하 처리(W-04-05)는 쓰지 않는다: 메뉴에서 감춘다(FR-022a · D-13). 주소 · 화면 · 서버는
       * 그대로 둔다 — 다시 세우려면 이 자리에 아래 항목을 되살린다.
       *   { to: '/shipment/expedited-shipment', icon: 'outbound', label: '긴급 직행 출하 처리', labelVi: 'Xử lý xuất hàng thẳng khẩn' }
       * 출하 내역(W-04-12)은 없어졌다(FR-023) — 그 일은 출하 예정 목록 「출하」 칸이 맡는다.
       */
      /*
       * 제품 재고 관리 — 제품 · 상품만 다루는 재고 관리다(omf-all-around#375). 화면은 구매/자재의 「자재 재고 관리」
       * 넷을 범위만 바꿔 다시 쓴다. 반품 LOT 의 재등록 · 폐기 요청도 여기서 한다 — 반품·클레임에 있던 두 탭을 옮겼다.
       * 폐기 처리 탭은 없앴다 — 현황 관리의 [일괄 폐기] 팝업 · 「폐기」 탭이 맡는다(omf-all-around#395). 옛 「재고 재등록」 권한(W-04-11)만
       * 가진 역할도 현황 관리 탭을 본다 — 재등록 단추가 그 탭으로 옮겼다. 재고실사도 현황 관리 안으로 합쳐 탭이 없다
       * (omf-all-around#393 — 옛 주소는 현황 관리의 위치별 보기로 넘긴다). 남은 탭이 현황 관리 하나라 탭 묶음이 아닌
       * 메뉴 한 줄로 둔다(탭 하나짜리 묶음은 두지 않는다 — `nav-tree.test.ts`).
       */
      {
        to: '/shipment/product-stock-status',
        icon: 'inventory',
        label: '제품 재고 관리',
        labelVi: 'Quản lý tồn kho thành phẩm',
        sidebarLabelVi: 'Tồn kho thành phẩm',
        alsoFor: ['/shipment/stock-reinstatements'],
      },
      /*
       * 반품·클레임 — 확정된 출하가 되돌아오는 한 흐름이다: 입고 등록 → 판정 의뢰(판정은 품질의
       * 처분 판정 처리 W-03-10 몫). 판정 뒤 재등록 · 폐기 요청은 「제품 재고 관리」에서 한다 — 탭 막대 오른쪽의
       * 바로가기가 그 현황 관리를 「처리 대기만」으로 연다(omf-all-around#375).
       */
      {
        to: '/shipment/return-receipts',
        icon: 'keyboard_return',
        label: '반품·클레임',
        labelVi: 'Hàng trả · khiếu nại',
        tabs: [
          {
            to: '/shipment/return-receipts',
            label: '반품·클레임 입고 등록',
            labelVi: 'Đăng ký nhập kho hàng trả · khiếu nại',
          },
          {
            to: '/shipment/disposition-requests',
            label: '재작업/폐기 판정 의뢰',
            labelVi: 'Yêu cầu quyết định làm lại / hủy',
          },
        ],
      },
    ],
  },
  /*
   * 업무함 — **누구나 자기에게 온 것을 보는 자리**다(W-CO-09 결재함 · W-CO-03 알림센터 ·
   * W-CO-04 공지). 「승인」(결재함 하나)과 「알림」을 따로 두었다가 합쳤다 — 항목 하나짜리 묶음은
   * 제목이 항목보다 무겁다. 관리자가 남을 설정하는 알림 수신자 설정은 「시스템 관리」로 옮겼다.
   *
   * ⛔ **상단 바에 종 배지를 만들지 않는다**(결정 ②). 배지는 셸의 책임이고 갱신 주기가
   * 아직 정해지지 않았다 — 요청이 하나도 없는 이 파일에 조회를 들이면 **모든 화면이**
   * 라우트 전환마다 그 요청을 지고, 미인증 실패가 전 화면의 상단 바에 나타난다.
   */
  {
    label: '업무함',
    labelVi: 'Công việc',
    icon: 'inbox',
    items: [
      { to: '/approval/inbox', icon: 'inbox', label: '결재함', labelVi: 'Hộp phê duyệt' },
      {
        to: '/notification/center',
        icon: 'notifications',
        label: '알림센터',
        labelVi: 'Trung tâm thông báo',
        sidebarLabelVi: 'Hộp thông báo',
      },
      /* W-CO-04 — 알림센터가 받는 자리이고 이쪽이 보내는 자리다. */
      {
        to: '/notification/notices',
        icon: 'campaign',
        label: '공지·전달',
        labelVi: 'Thông cáo · truyền đạt',
        sidebarLabelVi: 'Thông cáo',
      },
    ],
  },
  /*
   * 기준정보 관리 — 품목·BOM(ERP 원본 위에 MES 확장속성)을 앞에 두고, MES 가 직접 세우는
   * 마스터(공정 → 설비 → 툴·금형 → 계측기 → 창고)를 뒤에 둔다. 계측기 검교정 이력 · 공급사·품목 기본 정보 · 마스터 변경관리는
   * 메뉴에서 감췄다(각 자리의 주석). ERP 에서 받은 원본만 보는 표는 「시스템 관리 > ERP 연동 현황·이력」에 있다.
   */
  {
    label: '기준정보 관리',
    labelVi: 'Dữ liệu gốc',
    icon: 'database',
    items: [
      /*
       * W-06-05 — **품목·BOM 의 ERP 조회와 확장속성 편집이 한 화면이다**(사용자 2026-10-20).
       * 아키텍처의 「품목정보 조회 (ERP)」·「BOM 조회 (ERP)」를 따로 세웠다가, 이 화면이 이미
       * ERP 원본 정보와 BOM 구역을 갖고 있어 합쳤다 — 같은 품목을 두 화면에서 고르게 하지 않는다.
       * 이름에 「(ERP)」를 붙이지 않은 것은 확장속성을 MES 가 고치기 때문이다.
       * 품목 · BOM 은 탭이다 — 「ERP 연동 현황·이력」의 품목 · BOM 탭과 같은 짜임(사용자 지시 2026-10-28). BOM 탭은
       * 설계 화면 코드가 따로 없어 W-06-05 를 따른다(web-screen-catalog.ts `WEB_SCREEN_TABS`).
       */
      {
        to: '/master-data/item-extended-attrs',
        icon: 'category',
        label: '품목·BOM 정보',
        labelVi: 'Thông tin mặt hàng · BOM',
        sidebarLabelVi: 'Mặt hàng · BOM',
        tabs: [
          { to: '/master-data/item-extended-attrs', label: '품목', labelVi: 'Mặt hàng' },
          { to: '/master-data/item-boms', label: 'BOM', labelVi: 'BOM' },
        ],
      },
      /*
       * 라우팅 관리 — 라우팅(Routing) · 공정 관리(공정 마스터)를 사이드바 한 줄 · 본문 맨 위 탭으로 묶는다
       * (사용자 지시 · omf-all-around#231). 두 탭 모두 W-06-01 이다.
       */
      {
        to: '/master-data/routing',
        icon: 'account_tree',
        label: '라우팅 관리',
        labelVi: 'Quản lý lộ trình công đoạn',
        sidebarLabelVi: 'Lộ trình công đoạn',
        tabs: [
          { to: '/master-data/routing', label: '라우팅', labelVi: 'Lộ trình công đoạn' },
          { to: '/master-data/processes', label: '공정 관리', labelVi: 'Quản lý công đoạn' },
        ],
      },
      /*
       * 생산라인 관리(W-05-12) — 라인(작업구역)을 세우고 그 아래 설비를 둔다. 서버의 「설비 그룹」은 생산라인 표와 같은
       * 자료라(`EquipmentGroup.groupTypeCode` = `ProductionLine.lineTypeCode`) 화면도 「라인」이라 부른다(사용자 결정
       * 2026-11-30, 옛 이름 「설비」). 탭 막대 없이 한 화면이다.
       *
       * 옛 형제 탭 둘은 이 자리를 떠났다(사용자 결정 2026-11-30):
       * - 작업 캘린더 설정 — 공장 · 라인의 일정이라 아래 「교대 관리」 앞으로 옮겼다.
       * - 수집 채널 매핑 관리(W-05-07) — **메뉴에서 감춘다.** 설비 자동 수집이 돌기 전에는 연결할 신호가 없고, 다른 화면이
       *   쓰지 않는다. 주소 · 화면은 남긴다(`/equipment/collection-channels`). 다시 세우면 자리는 이 줄의 탭이다.
       */
      {
        to: '/equipment/master',
        screenTabs: true,
        icon: 'precision_manufacturing',
        label: '생산라인 관리',
        labelVi: 'Quản lý dây chuyền sản xuất',
        sidebarLabelVi: 'Dây chuyền sản xuất',
        screenTabLinks: [
          { to: '/equipment/master', label: '생산라인', labelVi: 'Dây chuyền' },
          { to: '/equipment/master?view=equipment', label: '설비', labelVi: 'Thiết bị' },
          {
            to: '/equipment/master?view=inspection-items',
            label: '점검 항목',
            labelVi: 'Hạng mục kiểm tra định kỳ',
          },
        ],
      },
      /* ⭐ 툴·금형 — 캐비티 수는 툴 마스터가, 환산 비율은 타발수 환산이 갖는 **한 계산의 두 입력**이다. */
      {
        to: '/equipment/tool-master',
        icon: 'handyman',
        label: '툴·금형',
        labelVi: 'Công cụ · khuôn',
        tabs: [
          {
            to: '/equipment/tool-master',
            label: '툴/금형/지그 마스터',
            labelVi: 'Dữ liệu gốc công cụ / khuôn / đồ gá',
          },
          {
            to: '/equipment/shot-conversion',
            label: '타발수 환산 파라미터 설정',
            labelVi: 'Thiết lập tham số quy đổi số nhát dập',
          },
        ],
      },
      /*
       * 계측기 마스터 — 검사 기준의 「검사 도구」가 여기 등록한 계측기에서 고른다(사용자 지시 2026-11-30 감춤 해제).
       * 검교정 이력은 계속 감춘다(주소 · 화면은 남김) — 설비 창의 검교정 칸도 감춰져 있다. 자리는 툴·금형 다음 · 창고·위치 앞.
       */
      {
        to: '/equipment/gauge-master',
        icon: 'straighten',
        label: '계측기 마스터',
        labelVi: 'Dữ liệu gốc thiết bị đo',
        sidebarLabelVi: 'Thiết bị đo',
      },
      /*
       * 창고·위치 — 창고·Location → 창고 배치도(위치를 도면에 얹음).
       * 물건이 오가는 「구매 / 자재 관리」가 아니라 어디에 둘지 **정해 두는** 일이라 기준정보다.
       */
      {
        to: '/master-data/warehouse-location',
        icon: 'warehouse',
        label: '창고·위치',
        labelVi: 'Kho · vị trí',
        tabs: [
          {
            to: '/master-data/warehouse-location',
            label: '창고·Location',
            labelVi: 'Kho · Vị trí',
          },
          {
            to: '/master-data/warehouse-layout',
            label: '창고 배치도',
            labelVi: 'Sơ đồ bố trí kho',
          },
        ],
      },
      /*
       * W-05-09 작업 캘린더 설정 — 날짜별 휴무 · 근무를 공장이나 라인에 적용한다(작업계획 자동 분배의 근무일 판정이 쓴다).
       * 설비가 아니라 공장 · 라인의 일정이라 「생산라인 관리」 탭에서 교대 관리 앞으로 옮겼다(사용자 결정 2026-11-30).
       */
      {
        to: '/equipment/work-calendar',
        icon: 'calendar_month',
        label: '작업 캘린더 설정',
        labelVi: 'Thiết lập lịch làm việc',
        sidebarLabelVi: 'Lịch làm việc',
      },
      /* W-06-26 교대 관리(omf-all-around#318) — 공장별 주간·야간 교대 시간. 생산계획·작업 시간 판정이 쓰는 기준이다. */
      {
        to: '/master-data/shifts',
        icon: 'schedule',
        label: '교대 관리',
        labelVi: 'Quản lý ca làm việc',
      },
      /*
       * W-06-11 마스터 변경관리는 **메뉴에서 감춘다**(사용자 지시 2026-11-20) — 주소·화면은 남긴다. 다시 세우면
       * 자리는 마스터 항목들 뒤다(특정 마스터에 속하지 않는 횡단 조회).
       */
    ],
  },
  /*
   * 설비 보전 관리 묶음(설비 보전 · 툴 보전 · 비가동 집계 조회)은 **통째로 메뉴에서 감춘다**(사용자 지시 2026-11-20)
   * — 주소·화면은 남긴다. 다시 세우면 자리는 기준정보 관리 뒤·시스템 관리 앞이다(사용자 2026-10-20).
   */
  /*
   * 시스템 관리 — **관리자가 남을 설정하고 연동을 지켜보는 자리**다. ERP 연동 현황(받은 데이터 조회 포함) → 사용자·권한 → 결재·알림
   * 설정 → 공통 설정 차례다(아키텍처).
   *
   * ⚠ **비밀번호 변경은 여기 없다** — 상단 바의 사용자 자리로 옮겼다(`layout.tsx`
   * `SessionActions`). 누구나 자기 것을 바꾸는 자리라 관리자 묶음에 둘 이유가 없고, 상단 바는
   * 권한 판정 없이 늘 서므로 「관리자가 아닌 사용자도 바꿀 길이 있어야 한다」(W-CO-10)가
   * 그대로 지켜진다.
   */
  {
    label: '시스템 관리',
    labelVi: 'Hệ thống',
    icon: 'settings',
    items: [
      /*
       * ERP 연동 현황·이력 — **ERP 에서 받은 것을 보기만 하는 자리를 한 묶음에 모았다**(사용자
       * 2026-10-20). 첫 탭은 연동 실행 로그와 실패 재처리(W-06-10 · 옛 「연계 동기화 현황」)이고,
       * 나머지는 받은 데이터를 **종류별 표**로 본다(W-06-16~23) — 기준 데이터(공통코드·사원·품목·
       * 거래처·BOM) 다음 전표(구매발주·수주·ERP W/O) 차례다.
       *
       * ⛔ **MES 가 고치거나 이어서 일하는 화면은 여기 두지 않는다.** 품목 확장속성(「품목·BOM
       * 정보」 W-06-05)과 ERP W/O 전개(「작업지시 목록」 W-02-01 → 전개·편성)는 같은 데이터를 다루지만
       * MES 의 일이라 업무 묶음에 남는다. 이 묶음은 「ERP 가 무엇을 보냈는가」만 답한다.
       */
      {
        to: '/master-data/integration-sync',
        icon: 'sync_alt',
        label: 'ERP 연동 현황·이력',
        labelVi: 'Tình trạng · lịch sử liên kết ERP',
        sidebarLabelVi: 'Liên kết ERP',
        tabs: [
          {
            to: '/master-data/integration-sync',
            label: '연동 현황·이력',
            labelVi: 'Tình trạng · lịch sử liên kết',
          },
          /*
           * ERP 받기 표의 상태와 「지금 읽기」 — 연동 현황·이력 위에 접혀 있던 것을 탭으로 뗐다(사용자 지시 2026-10-27).
           * 설계 화면 코드가 따로 없어 묶음 화면(연동 현황·이력 W-06-10)의 코드를 따른다(web-screen-catalog.ts `WEB_SCREEN_TABS`).
           */
          { to: '/master-data/erp-inbound', label: 'ERP 수신', labelVi: 'Nhận ERP' },
          /* 송신 항목과 그 송신 예정 목록(W-06-12) — 받기(아래 ERP 데이터 탭)와 갈라 연동 현황 바로 뒤. */
          { to: '/master-data/erp-outbound', label: 'ERP 송신', labelVi: 'Gửi ERP' },
          { to: '/system/erp-data/common-codes', label: '공통코드', labelVi: 'Mã chung' },
          { to: '/system/erp-data/employees', label: '사원', labelVi: 'Nhân viên' },
          { to: '/system/erp-data/items', label: '품목', labelVi: 'Mặt hàng' },
          { to: '/system/erp-data/partners', label: '거래처', labelVi: 'Đối tác' },
          { to: '/system/erp-data/boms', label: 'BOM', labelVi: 'BOM' },
          { to: '/system/erp-data/purchase-orders', label: '구매발주', labelVi: 'Đơn mua hàng' },
          { to: '/system/erp-data/sales-orders', label: '수주', labelVi: 'Đơn bán hàng' },
          { to: '/system/erp-data/production-orders', label: 'ERP W/O', labelVi: 'ERP W/O' },
        ],
      },
      {
        to: '/system/users-roles',
        screenTabs: true,
        icon: 'manage_accounts',
        label: '사용자 역할 권한 관리',
        labelVi: 'Quản lý người dùng · vai trò · quyền',
        sidebarLabelVi: 'Người dùng · quyền',
        screenTabLinks: [
          { to: '/system/users-roles', label: '사용자 관리', labelVi: 'Người dùng' },
          {
            to: '/system/users-roles?tab=roles',
            label: '역할·권한 관리',
            labelVi: 'Vai trò · quyền',
          },
        ],
      },
      /* W-06-15 — 승인자를 정할 수 있게 된 다음에 결재선을 세운다. */
      {
        to: '/system/approval-route',
        icon: 'approval',
        label: '결재선 정의',
        labelVi: 'Định nghĩa luồng phê duyệt',
        sidebarLabelVi: 'Luồng phê duyệt',
      },
      /* W-CO-11 — 결재선처럼 **누가 받을지**를 관리자가 정한다. 그래서 결재선 바로 뒤다. */
      {
        to: '/notification/recipient-settings',
        icon: 'notifications_active',
        label: '알림 수신자 설정',
        labelVi: 'Thiết lập người nhận thông báo',
        sidebarLabelVi: 'Nơi nhận thông báo',
      },
      /* W-CO-14 — 인계 작업(피처 002)의 담당자. 「알림」 묶음이 없어 W-CO-11 바로 다음 줄이다(확정 2026-10-27). */
      {
        to: '/notification/handover-settings',
        icon: 'assignment_ind',
        label: '인계작업 알림 설정',
        labelVi: 'Thiết lập thông báo công việc bàn giao',
        sidebarLabelVi: 'Thông báo bàn giao',
      },
      /* W-CO-12 — 알림이 «어디로» 나가는지. 받을 사람을 정한 다음이다(001). */
      {
        to: '/notification/zalo-connection',
        icon: 'link',
        label: '알림 연결 설정',
        labelVi: 'Thiết lập kết nối thông báo',
        sidebarLabelVi: 'Kết nối thông báo',
      },
      /* W-CO-13 — 나간 결과를 본다. 연결 설정 다음이다(001). */
      {
        to: '/notification/dispatch-history',
        icon: 'history',
        label: '알림 발송 이력',
        labelVi: 'Lịch sử gửi thông báo',
        sidebarLabelVi: 'Lịch sử thông báo',
      },
      {
        to: '/master-data/common-code',
        screenTabs: true,
        icon: 'list_alt',
        label: '공통코드·조직·작업자',
        labelVi: 'Mã chung · tổ chức · nhân viên',
        sidebarLabelVi: 'Mã · tổ chức · NV',
        screenTabLinks: [
          { to: '/master-data/common-code', label: '공통코드', labelVi: 'Mã chung' },
          {
            to: '/master-data/common-code?tab=org',
            label: '조직(부서)',
            labelVi: 'Tổ chức (phòng ban)',
          },
          { to: '/master-data/common-code?tab=worker', label: '작업자', labelVi: 'Công nhân' },
          {
            to: '/master-data/common-code?tab=partner',
            label: '거래처 역할',
            labelVi: 'Vai trò đối tác',
          },
        ],
      },
      /* W-CO-15 — 출고 작업일을 셀 공장별 주간 근무일(피처 003). 공통코드·조직·작업자 다음 줄이다(검토 7 확정 2026-11-03). */
      {
        to: '/system/plant-working-days',
        icon: 'event_available',
        label: '공장 근무일 설정',
        labelVi: 'Thiết lập ngày làm việc nhà máy',
        sidebarLabelVi: 'Ngày làm việc xưởng',
      },
      /* W-CO-06 — 단말은 시스템 관리의 자원이다. */
      {
        to: '/system/terminal-process-map',
        icon: 'tablet_android',
        label: '단말 관리',
        labelVi: 'Quản lý thiết bị đầu cuối',
        sidebarLabelVi: 'Thiết bị đầu cuối',
      },
    ],
  },
];

/** 항목이 닿는 주소 전부 — 탭 묶음이면 탭들의 주소, 아니면 자기 주소 하나. */
export const navEntryPaths = (entry: NavEntry): readonly string[] =>
  entry.tabs === undefined ? [entry.to] : entry.tabs.map((tab) => tab.to);

/**
 * 사이드바로 닿는 **화면 전부** — `NAV_LEAD` 와, 탭 묶음은 탭 하나하나를 한 화면으로 편다.
 *
 * ⭐ **훑는 쪽이 합치기를 잊지 않게 여기서 합친다.** `NAV_GROUPS` 만 훑으면 섹션 밖 항목이
 * 조용히 빠진다 — 검색창에 「대시보드」를 쳤을 때 결과가 0건이 되는 식이다.
 *
 * ⚠ **탭 묶음 자신은 담지 않는다.** 묶음 이름(「툴·금형」)은 화면이 아니라 화면 코드가 없다 —
 * 화면 목록 대조(`routes/web-screen-catalog.test.ts`)가 재는 것은 탭 하나하나다. 펼친 탭은
 * 묶음의 아이콘을 물려받는다(레일·검색 결과에서 같은 아이콘으로 선다).
 */
export const NAV_ENTRIES: readonly NavEntry[] = [
  NAV_LEAD,
  ...NAV_GROUPS.flatMap((group) =>
    group.items.flatMap((item) =>
      item.tabs === undefined ? [item] : item.tabs.map((tab) => ({ ...tab, icon: item.icon })),
    ),
  ),
];

/** 메뉴 경로 사이의 표시. 화면 문구가 「시스템 관리 › 사용자·역할·권한」처럼 사이드바를 따라가게 쓴다. */
const MENU_PATH_SEPARATOR = ' › ';

/**
 * 주소에 닿는 메뉴의 경로(묶음 이름 › 항목 이름), 활성 언어로. 사이드바에 없는 주소면 `null`.
 * 화면 문구가 메뉴 이름을 손으로 옮겨 적지 않게 한다. 메뉴 이름이 바뀌면 안내도 함께 바뀐다.
 */
export const navMenuPath = (path: string): string | null => {
  for (const group of NAV_GROUPS) {
    const item = group.items.find((entry) => navEntryPaths(entry).includes(path));
    if (item !== undefined) {
      return [localizedLabel(group), localizedLabel(item)].join(MENU_PATH_SEPARATOR);
    }
  }
  return null;
};
