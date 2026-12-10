import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type TerminalWorkCountKey = keyof components['schemas']['TerminalWorkCounts'];

/**
 * POP 화면의 **이름표** — 주소 · 화면 코드 · 화면명.
 *
 * ⭐ **왜 따로 두는가.** [화면 이동](공유계약 G-34)은 「어디로 갈 수 있는가」를 두 가지로
 * 판정한다 — ① 이 설치본에 그 화면이 서 있는가(라우트 표) ② 이 단말이 그 화면을 볼 권한이
 * 있는가(세션 권한 코드). ②의 열쇠가 **화면 코드**인데 라우트 표에는 주소만 있다. 그 둘을
 * 잇는 자리가 여기다.
 *
 * ⛔ **라우트 표에서 뽑지 않는다.** 앱 내부 의존은 `routes → screens → patterns` 한 방향이라
 * `patterns` 가 `routes` 를 부를 수 없다(`.dependency-cruiser.cjs` 「app-inner-direction」).
 * 대신 **`routes/pop-screen-catalog.test.ts` 가 이 목록과 `popRoutes` 를 대조한다** — 라우트를
 * 부르는 것이 허용되는 자리에 감지기를 두어 방향을 지켰다. 새 POP 화면을 붙이거나 화면을
 * 폐지하면 그 시험이 먼저 걸리므로 목록이 조용히 낡지 않는다.
 *
 * ⚠ **화면 코드는 서버가 권한 코드로 쓰는 값과 같은 문자열이어야 한다.** 계약이
 * 「`permission_code` 는 화면 코드와 1:1」이라고 밝혔고(`Permission.code` · 사용자 결정
 * 2026-09-01), 그 값이 실제로 어떤 대소문자·구분자로 오는지는 아직 실물 응답으로 보지 못했다
 * (목 서버에 `/app/sessions/current` 가 없다). **틀어졌을 때 고칠 자리는 이 파일 하나다.**
 */

export interface PopScreen {
  /** 라우트 표에 있는 주소 그대로. 감지기가 이 값으로 대조한다. */
  path: string;
  /** 설계가 부르는 화면 코드. 세션 권한 코드와 대조하는 열쇠다. */
  code: string;
  /**
   * 목록에 보일 이름. **들어간 화면의 머리줄 타이틀과 같은 말이다**(사용자 지시 2026-09-15) —
   * 목록에서 누른 이름과 열린 화면의 이름이 다르면 작업자가 제대로 왔는지 의심한다.
   * ⚠ 화면 타이틀을 바꾸면 여기도 함께 고친다.
   */
  name: string;
  /**
   * **작업지시를 주소로 받는 화면인가.** [화면 이동]은 이 표기가 있는 화면으로 갈 때만 지금
   * 주소의 `workOrderId` 를 실어 준다(사용자 승인 2026-09-15 · WIP-CHAIN-01 D10).
   *
   * ⛔ **추측으로 넓히지 않는다.** 받지 않는 화면에 인자를 실으면 그 화면이 모르는 값이 주소에
   *    남고, 뒤에 그 이름을 쓰게 되면 «남이 남긴 값»으로 조회가 선다. 받는 화면이 늘면 그 화면의
   *    주소 읽기(`screen-params`)와 함께 여기에 적는다.
   */
  acceptsWorkOrderId?: true;
  /**
   * 남은 작업 수의 키(`/app/terminal-work-counts`, 피처 002). 인계 작업을 처리하는 화면만 갖는다 —
   * 화면 이동 창이 이 화면 항목 뒤에 수를 붙인다.
   */
  countKey?: TerminalWorkCountKey;
  /** 묶음 줄(자재·생산·품질·출하·설비·창고)에서 이 화면이 속한 묶음(#291). */
  group: PopScreenGroupKey;
  /**
   * 작업지시를 고른 뒤 거치는 화면인가(#291 · 사용자 승인 2026-11-17). 이런 화면은 탭에 두지 않고
   * 「작업지시 목록」 탭 아래 작업 단계 줄에서 연다.
   * - `step`: 차례대로 거치는 단계(이 목록 순서가 단계 순서다 — ② 자재 투입 · ③ 생산 작업 · ④ 생산 포장).
   * - `tab`: ② 생산 작업 안의 탭으로 여는 화면(자재 투입 · 사용자 결정 2026-12-11). 따로 된 단계가 아니다.
   * - `during`: 작업 중 언제든 여는 화면(작업 중단 · 러닝체인지 · 툴 사용실적) — 단계 줄 오른쪽 버튼.
   */
  workFlow?: 'step' | 'tab' | 'during';
  /**
   * 설비가 지정된 단말에서만 보이는가(사용자 지시 2026-11-17 · #291). 서버가 단말 «자기 설비»로만 기록을
   * 받으므로(비가동) 설비가 없는 단말에서는 메뉴·바로가기·남은 작업 어디에도 세우지 않는다.
   */
  needsEquipment?: true;
}

/** 작업 단계 ①(작업지시 고르기) 화면. */
export const POP_WORK_ENTRY_PATH = '/pop/work-start';

export type PopScreenGroupKey = 'warehouse' | 'production' | 'quality' | 'shipping';

/**
 * 묶음 줄의 순서와 이름(#291). 화면 코드 앞자리로 나누되, 품질 검사 화면(P-02-13·P-04-06)은
 * 생산·출하가 아니라 품질에 둔다.
 */
export const POP_SCREEN_GROUPS: readonly { key: PopScreenGroupKey; name: string }[] = (
  ['warehouse', 'production', 'quality', 'shipping'] as const
).map((key) => ({
  key,
  /* 단말 언어를 따른다 — 읽을 때 고른 언어로 읽는다(모듈이 실릴 때 붙잡지 않는다). */
  get name(): string {
    return messages.popChrome.nav.groups[key];
  },
}));

/**
 * 갈 수 있는 POP 화면.
 *
 * ⛔ **진입 화면(홈 · `/pop/home`)은 담지 않는다.** 홈은 공통 메뉴의 [홈] 단추로 가고, 사번 입력은
 * [사용자 전환]이 사번을 지운 뒤 홈에서 선다.
 *
 * ⛔ **통합·폐지된 화면을 남겨 두지 않는다**(G-34). 라우트가 걷힌 화면이 목록에 남으면 눌러도
 * 진입 화면으로 되돌아가, 작업자에게는 「눌리지 않는 버튼」으로 보인다.
 */
export const POP_SCREENS: readonly PopScreen[] = [
  {
    path: '/pop/material-lot-label',
    code: 'P-01-01',
    group: 'warehouse',
    get name(): string {
      return messages.popMaterialLotLabel.title;
    },
  },
  {
    path: '/pop/goods-issue-qr',
    code: 'P-01-02',
    group: 'warehouse',
    get name(): string {
      return messages.goodsIssueQr.title;
    },
  },
  /*
   * 피처 019(omf-all-around#367) — 반납 입고. 분할 LOT 라벨 바로 뒤(반납 직후 라벨을 이어 찍는 일과 묶음 · plan 결정 2).
   * 창고를 지정한 단말(자재창고 포함)에만 서버가 이 화면 코드를 준다(서버 #1363). 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/material-return',
    code: 'P-01-03',
    group: 'warehouse',
    get name(): string {
      return messages.materialReturn.title;
    },
  },
  /*
   * ⭐ **설계보다 앞선 화면이다**(`docs/decisions.md` 결정 16) — 화면 코드도 클라이언트가
   *    부여했다. 도메인 06(기준정보연계)에 POP 화면이 없어 번호 체계를 그대로 이었다.
   */
  /*
   * 피처 013(omf-all-around#303) — 제품 창고 생산 LOT 을 나누고 라벨 두 장을 찍는다. 남은 작업 수(`countKey`)는 두지
   * 않는다 — 확인 대기 수는 화면 안 목록 머리에만 보인다(설계 검토 2026-11-20). 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/product-lot-split',
    code: 'P-04-08',
    group: 'warehouse',
    get name(): string {
      return messages.productLotSplit.title;
    },
  },
  {
    path: '/pop/location-label',
    code: 'P-06-01',
    group: 'warehouse',
    get name(): string {
      return messages.popChrome.nav.screens.locationLabel;
    },
  },
  /*
   * 재고 조회(사용자 결정 2026-12-02) — 창고가 지정된 POP 단말에만 서버가 이 화면 코드를 준다. 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/stock',
    code: 'P-06-02',
    group: 'warehouse',
    get name(): string {
      return messages.popStockInquiry.title;
    },
  },
  /*
   * omf-all-around#376 — 재고 직접 등록으로 만든 LOT 의 라벨 발행·재인쇄. 재고 조회 바로 뒤. 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/direct-lot-label',
    code: 'P-06-03',
    group: 'warehouse',
    get name(): string {
      return messages.popDirectLotLabel.title;
    },
  },
  /*
   * 라벨 발행 이력(사용자 결정 2026-12-09) — 이 단말 공장에서 찍은 라벨을 기간 · 종류 · 결과로 찾아본다.
   * 서버가 모든 POP 단말에 준다(P-01-01 과 같은 기준). 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/label-history',
    code: 'P-06-04',
    group: 'warehouse',
    get name(): string {
      return messages.popLabelHistory.title;
    },
  },
  {
    path: '/pop/work-start',
    code: 'P-02-01',
    group: 'production',
    get name(): string {
      return messages.workStart.title;
    },
    countKey: 'workStart',
  },
  {
    path: '/pop/material-input',
    code: 'P-02-03',
    group: 'production',
    get name(): string {
      return messages.materialInputScan.title;
    },
    acceptsWorkOrderId: true,
    /* ② 생산 작업의 「투입」 탭(사용자 결정 2026-12-11) — 작업 시작 뒤 거치는 단계에서 뺐다. */
    workFlow: 'tab',
  },
  {
    path: '/pop/production-result',
    code: 'P-02-04',
    group: 'production',
    get name(): string {
      return messages.productionResult.title;
    },
    acceptsWorkOrderId: true,
    workFlow: 'step',
  },
  {
    path: '/pop/work-hold',
    code: 'P-02-10',
    group: 'production',
    get name(): string {
      return messages.workHoldRegister.title;
    },
    acceptsWorkOrderId: true,
    workFlow: 'during',
  },
  {
    path: '/pop/running-change',
    code: 'P-02-11',
    group: 'production',
    get name(): string {
      return messages.runningChange.title;
    },
    acceptsWorkOrderId: true,
    workFlow: 'during',
  },
  /*
   * P-02-12 긴급 작업지시는 「작업지시 목록」의 「긴급」 보기로 합쳤다(#295) — 탭·바로가기·남은 작업에서 뺐다.
   * 남은 작업 수도 따로 세지 않는다: `workStart` 수가 이미 이 단말 설비·설비 미정의 긴급을 센다(두 번 세지 않게).
   */
  /*
   * 재작업 실적 등록은 생산 묶음이다(사용자 승인 2026-11-19 · #295) — 작업지시 목록의 「재작업」 W/O 가 이 화면으로
   * 간다. 화면 코드(P-04-03)·주소는 그대로다. 남은 작업 수(`reworkResult`)도 생산 묶음으로 센다.
   */
  {
    path: '/pop/rework-results',
    code: 'P-04-03',
    group: 'production',
    get name(): string {
      return messages.reworkResultRegister.title;
    },
    countKey: 'reworkResult',
  },
  /* ⭐ 설계보다 앞선 화면이다(omf-all-around#108) — 화면 코드는 사용자 결정으로 부여했다. */
  {
    path: '/pop/material-defect',
    code: 'P-02-14',
    group: 'production',
    get name(): string {
      return messages.materialDefect.title;
    },
  },
  /*
   * 피처 020(omf-all-around#370) — 반납 처리(현장 반납). 생산 묶음 하위 탭(재작업 실적 등록 · 자재 불량 등록 옆).
   * 「반납 가능」(`can_return_material`) 단말에만 서버가 이 화면 코드를 준다. P-02-15 는 서버의 「제품 검사표 입력」이라
   * P-02-16 을 쓴다(총괄 지시 2026-12-01). 작업 단계 줄·[화면 이동]에서 W/O 를 넘겨받는다. 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/field-return',
    code: 'P-02-16',
    group: 'production',
    get name(): string {
      return messages.fieldReturn.title;
    },
    acceptsWorkOrderId: true,
  },
  /*
   * 작업 이력(사용자 결정 2026-12-09) — 마감된 작업지시를 다시 찾아 LOT 라벨을 재출력하고 실적 · 자재 투입 · 작업 기록을 본다.
   * 생산 묶음 하위 탭. 작업지시 목록(P-02-01)이 보이는 단말에 서버가 함께 준다. 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/work-history',
    code: 'P-02-17',
    group: 'production',
    get name(): string {
      return messages.popWorkHistory.title;
    },
  },
  /* 작업지시를 주소로 받는다(`tool-usage/entry-context`) — 작업 단계 줄에서 고른 W/O 를 싣는다(#291). */
  {
    path: '/pop/tool-usage',
    code: 'P-05-01',
    group: 'production',
    get name(): string {
      return messages.toolUsage.title;
    },
    acceptsWorkOrderId: true,
    workFlow: 'during',
  },
  {
    path: '/pop/downtime',
    code: 'P-05-02',
    group: 'production',
    get name(): string {
      return messages.popChrome.nav.screens.downtime;
    },
    /*
     * 생산 작업의 「비가동」 탭으로도 연다(사용자 결정 2026-12-11) — 그때 W/O 를 달고 와서 다른 탭으로 돌아갈 수 있다.
     * 비가동 기록 자체는 W/O 가 아니라 단말 설비 기준이라 화면은 이 값을 읽지 않는다.
     */
    acceptsWorkOrderId: true,
    needsEquipment: true,
  },
  /*
   * P-05-03 금형 QR 라벨 발행(사용자 지시 2026-12-11) — 설계보다 앞선 화면이다. 공장 축이라 모든 POP 에 보인다(서버가
   * 툴 라벨 발행을 공정 플래그로 막지 않는다). 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/tool-label',
    code: 'P-05-03',
    group: 'production',
    get name(): string {
      return messages.popToolLabel.title;
    },
  },
  /* 피처 010(omf-all-around#305) — 출하는 이 화면의 [출하 완료]로 끝난다. 탭 끝 배지는 완료 대기 수다. */
  {
    path: '/pop/shipment-complete',
    code: 'P-04-07',
    group: 'shipping',
    /*
     * 단말 언어를 따른다(둘러보기 W-7) — 화면 머리줄 이름(`popShipmentComplete.title`)과 같은 말이다. 읽을 때 고른
     * 언어로 읽는다(모듈이 실릴 때 붙잡지 않는다). 다른 탭 이름 · 묶음 이름도 같은 방식으로 읽는다(2026-12-09 — 베트남어
     * 화면에 한국어 메뉴가 남던 것을 걷었다).
     */
    get name(): string {
      return messages.popShipmentComplete.title;
    },
    countKey: 'shipmentCompletion',
  },
  /*
   * 출하 이력(사용자 결정 2026-12-09 · 2차) — 출하를 마친 전표를 기간으로 찾아 고객 · 품목 · LOT 을 본다.
   * 출하 처리가 보이는 단말에 함께 나온다. 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/shipment-history',
    code: 'P-04-09',
    group: 'shipping',
    get name(): string {
      return messages.popShipmentHistory.title;
    },
  },
  /* ⭐ 설계보다 앞선 화면이다(omf-all-around#109) — 화면 코드는 사용자 결정으로 부여했다. */
  {
    path: '/pop/oqc-inspection',
    code: 'P-04-06',
    group: 'quality',
    get name(): string {
      return messages.popChrome.nav.screens.oqcInspection;
    },
    countKey: 'oqcInspection',
  },
  /*
   * 검사 이력(사용자 결정 2026-12-09 · 2차) — 출하검사에서 판정한 의뢰를 기간으로 찾아 LOT 별 판정을 본다.
   * 출하검사 판정이 보이는 단말에 함께 나온다. 이름은 단말 언어를 따른다.
   */
  {
    path: '/pop/inspection-history',
    code: 'P-04-10',
    group: 'quality',
    get name(): string {
      return messages.popInspectionHistory.title;
    },
  },
];

/**
 * 진입 화면 — 홈이다(사번 입력 화면을 없애고 홈에서 사번을 확인 · omf-all-around#334). 목록에서 빠지는 것이
 * 정상이라는 사실을 감지기가 이 값으로 확인한다.
 */
export const POP_ENTRY_SCREEN_PATH = '/pop/home';

/**
 * 홈(#291) — 사번 확인 뒤 처음 서는 화면. 권한 코드가 없는 안내 화면이라 `POP_SCREENS`(권한으로
 * 거르는 이동 후보)에 담지 않고, 공통 메뉴의 [홈] 단추로만 간다.
 */
export const POP_HOME_PATH = '/pop/home';

/**
 * 설정(사용자 지시 2026-12-04) — 프린터 · 단말(서버 연결 · 프로그램 종료 포함). 권한 코드가 없는 단말 설정 화면이라 `POP_SCREENS` 에
 * 담지 않고, 묶음 줄 오른쪽 [설정]으로만 간다. ⭐ 사번 없이도 열린다 — 서버 주소가 틀리면 사번도 넣을 수 없다.
 */
export const POP_SETTINGS_PATH = '/pop/settings';

/** 설정 화면의 하위 탭. 주소의 `?tab=` 값이다 — 없거나 모르는 값이면 첫 탭(프린터). */
export const POP_SETTINGS_TABS = ['printer', 'terminal'] as const;
export type PopSettingsTab = (typeof POP_SETTINGS_TABS)[number];

export const popSettingsTabOf = (search: string): PopSettingsTab => {
  const value = new URLSearchParams(search).get('tab');
  return POP_SETTINGS_TABS.find((tab) => tab === value) ?? 'printer';
};

export const popSettingsPath = (tab: PopSettingsTab): string =>
  tab === 'printer' ? POP_SETTINGS_PATH : `${POP_SETTINGS_PATH}?tab=${tab}`;
