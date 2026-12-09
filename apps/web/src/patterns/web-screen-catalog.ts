/**
 * 관리웹 화면의 **이름표** — 사이드바 주소 · 설계 화면 코드 · 설계 화면명.
 *
 * ⭐ **왜 따로 두는가.** 서버의 기능 권한 코드는 **설계 화면 코드와 1:1**인데(`Permission.code` ·
 * 사용자 결정 2026-09-01), 사이드바 목록(`app/nav-tree.ts`)이 갖는 것은 **주소와 보이는 이름**뿐이다.
 * 그 둘을 잇는 자리가 여기다. POP 이 같은 문제를 같은 방식으로 풀었다(`pop-screen-catalog.ts`).
 *
 * ⛔ **`NavEntry` 에 `code` 를 더하지 않았다.** 이유 셋 —
 * ① `nav-tree.ts` 는 「차례와 묶음」의 자료이고 화면 코드는 **서버 계약의 축**이라 성격이 다르다.
 *    그 파일의 머리 주석이 「여기에 조건을 들이지 않는다」로 그은 선과 같은 선이다.
 * ② **의존 방향이 갈린다.** 앱 내부는 `routes → screens → patterns` 한 방향이라
 *    (`.dependency-cruiser.cjs` 「app-inner-direction」) `patterns` 는 `app/nav-tree.ts` 를 부를 수
 *    없다. 코드가 `NavEntry` 안에 있으면 **`patterns`·`screens` 는 화면 코드를 영영 못 읽는다.**
 *    여기 있으면 `app` 도 `screens` 도 `patterns` 도 읽는다.
 * ③ 사이드바에 **없는** 화면에도 코드는 있다(로그인 `W-CO-01` 등). 메뉴
 *    항목의 속성으로 두면 그런 화면이 담길 자리가 없다.
 *
 * ⛔ **라우트 표에서 뽑지 않는다.** 위 ②와 같은 이유로 `patterns` 가 `routes` 를 부를 수 없다.
 * 대신 **`routes/web-screen-catalog.test.ts` 가 이 목록을 `NAV_ENTRIES` · `appRouter` 와 대조한다** —
 * 둘 다 부르는 것이 허용되는 자리에 감지기를 두어 방향을 지켰다. 메뉴 항목이 늘거나 주소가 바뀌면
 * 그 시험이 먼저 걸리므로 목록이 조용히 낡지 않는다.
 *
 * ⛔ **여기에 권한 판정을 두지 않는다.** 이 파일은 「어느 주소가 어느 화면 코드인가」라는 **자료**만
 * 갖는다. 「이 세션이 그 코드를 갖고 있는가」는 읽는 쪽이 진다 — 자료와 판정이 한 파일에 섞이면
 * 「왜 안 보이나」를 고칠 자리가 둘로 갈린다.
 *
 * ⚠ **코드는 손으로 붙였다.** 자동 추출할 원천이 없다 — 화면 폴더 89개 중 머리 주석에 자기 코드를
 * 적은 것은 9개뿐이고, 남의 화면을 참조하는 주석에 다른 코드가 섞여 있다. 근거는 고정 설계본 둘이다:
 * `design/wiki/project-spec/04-통합-IA.md` §3-1(메뉴 트리)·§3-2(화면 목록 전건)와
 * `design/wiki/screens/` 아래 `<코드>-<이름>.md` 파일명. **틀어졌을 때 고칠 자리는 이 파일 하나다.**
 */

export interface WebScreen {
  /** 사이드바 항목(`NavEntry.to`)의 주소 그대로. 감지기가 이 값으로 대조한다. */
  path: string;
  /** 설계가 부르는 화면 코드. 서버의 기능 권한 코드와 대조하는 열쇠다. */
  code: string;
  /**
   * **설계가 부르는 화면명**(IA §3-2 · 설계 스펙 파일명).
   *
   * ⚠ **사이드바 라벨(`NavEntry.label`)과 일부러 다르다.** 라벨은 메뉴에서 짧게 읽히도록 줄인
   * 이름이고 이것은 설계 정본의 이름이다 — 둘을 같게 맞추면 이 값이 **코드를 확인할 근거**로서
   * 쓸모를 잃는다. 이 칸이 있어야 「이 주소에 왜 이 코드인가」를 설계 문서에서 한 번에 되짚는다.
   */
  name: string;
}

/**
 * 사이드바 항목 **전건**의 화면 코드 — 그리고 **메뉴에서 뺀 이유를 적은 화면**.
 *
 * ⭐ **차례는 `nav-tree.ts` 의 차례 그대로다** — 두 파일을 나란히 놓고 읽을 수 있어야 빠진 항목이
 * 눈에 띈다. 항목을 옮기거나 더하면 여기도 같은 자리에 옮긴다.
 *
 * ⛔ **메뉴에 없는 화면은 까닭 없이 담지 않는다.** 불변식은 「메뉴 항목 전부가 여기 있다」이고
 * (`routes/web-screen-catalog.test.ts` 가 그 방향을 잰다), 아무 화면이나 섞으면 그 불변식이
 * 「무엇의 전부인가」를 잃는다. 그래서 로그인 `W-CO-01` 은 여기 없다.
 *
 * ⚠ **예외 둘 — `W-02-02`·`W-02-03`.** 메뉴에서 뺐지만(omf-all-around#41) 목록에는 남긴다.
 * 화면 코드가 붙은 «갈 수 있는» 자리이고, 앞 화면의 이동 버튼으로 들어간다. 왜 메뉴에 없는지는
 * 그 두 줄 옆에 적었다. 이 갈래를 늘릴 때는 같은 자리에 까닭을 적는다.
 */
export const WEB_SCREENS: readonly WebScreen[] = [
  /* 섹션 밖 맨 위 항목. 어느 업무 묶음에도 속하지 않는 유일한 대시보드다(IA §3-1 「경영 대시보드」). */
  { path: '/dashboard', code: 'W-CO-05', name: '통합 대시보드(경영·생산)' },

  /* ── 기준정보 ─────────────────────────────────────────────────────────── */
  /*
   * ⚠ **이 섹션은 코드가 `W-06` 으로 고르지 않다.** 메뉴 분류(기준정보)와 설계 도메인(06 기준정보)이
   * 대체로 겹치지만 창고 계열 둘은 아니다 — 아래 두 자리에 근거를 적었다.
   */
  { path: '/master-data/warehouse-location', code: 'W-06-07', name: '창고·Location 마스터' },
  /*
   * ⚠ **06 이 아니라 공통(CO)이다.** IA §3-1 은 이 화면을 「시스템/공통 > 설정」에 두었는데
   * 사이드바는 창고 계열 옆(기준정보)에 세웠다 — 메뉴 배치와 화면 코드의 도메인이 **갈리는 자리**다.
   * 코드는 설계가 붙인 값을 따른다(§3-2 공통 표 · v1.6 재정의로 「창고 적재 위치 배치도」).
   */
  { path: '/master-data/warehouse-layout', code: 'W-CO-08', name: '창고 적재 위치 배치도' },
  /* omf-all-around#318 — 교대 관리(공장별 주간·야간). 설계 밖 화면이라 서버가 코드를 정했다. 사이드바는 창고·위치 다음이다. */
  { path: '/master-data/shifts', code: 'W-06-26', name: '교대 관리' },
  { path: '/master-data/routing', code: 'W-06-01', name: 'Routing(공정) 등록·관리' },
  /*
   * ⚠ **`W-06-13`(검사정책 설정)이 아니다.** 그 화면은 속성 11개 중 7개가 이 화면의 테이블에 이미
   * 있어 **`W-06-02` 로 통합·폐지됐다**(2026-08-03 사용자 확정 · 설계 스펙 머리줄). 설계 폴더에
   * 파일이 남아 있으나 폐지 판단의 근거로 남긴 문서이고, 코드로 쓰지 않는다.
   */
  { path: '/master-data/inspection-standard', code: 'W-06-02', name: '검사기준 등록(IQC/PQC/OQC)' },
  {
    path: '/master-data/defect-cause-code',
    code: 'W-06-03',
    name: '불량·원인코드 2계층 마스터',
  },
  {
    path: '/master-data/common-code',
    code: 'W-06-06',
    name: '공통코드·조직·작업자 마스터(다국어)',
  },
  /*
   * ⚠ **연계(I/F) 3장 중 하나다.** 나머지 둘은 `W-06-09` 연계정의 관리(아직 화면 없음) · `W-06-12` 송신 I/F 정의(아래
   * 「ERP 송신」 탭)다 — 코드가 헷갈리기 쉬우니 여기 적어 둔다. 이 화면은 **실행 로그를 보고 실패를 재처리**하는 쪽이다.
   */
  { path: '/master-data/integration-sync', code: 'W-06-10', name: '연계 동기화 현황·실패 재처리' },
  /*
   * W-06-12 — 송신 항목(서버 `outbound-item-settings` 가 이 코드의 화면이라고 적었다)과 고른 항목의 송신 예정 목록.
   * 항목 켜고 끄기는 아직 화면에 없다. 송신 예정은 연계 메시지 목록을 읽는다 — W-06-12 권한으로도 읽힌다(서버 #849).
   */
  {
    path: '/master-data/erp-outbound',
    code: 'W-06-12',
    name: 'MES→ERP 송신 I/F 정의(송신 항목 · 송신 예정)',
  },
  {
    path: '/master-data/item-extended-attrs',
    code: 'W-06-05',
    name: '수신본 확장속성 편집(품목·BOM)',
  },
  { path: '/master-data/master-change', code: 'W-06-11', name: '마스터 변경관리(신규 Rev 발행)' },
  /*
   * ⚠ **ERP 조회 화면 여덟은 설계 IA 밖에서 생긴 코드다**(사용자 2026-10-20). 서버가 ERP 수신 8종을
   * 갖추면서 받은 것을 보는 자리가 필요해졌고, 「시스템 관리 > ERP 연동 현황·이력」(`W-06-10`)의
   * 탭으로 선다. 설계 저장소에 스펙(`design/wiki/screens/06/W-06-16~23`)을, 서버 권한 목록
   * (`src/common/permissions/permissions.ts`)에 같은 코드를 함께 세웠다.
   */
  { path: '/system/erp-data/employees', code: 'W-06-16', name: '사원정보 조회(ERP)' },
  { path: '/system/erp-data/items', code: 'W-06-17', name: '품목정보 조회(ERP)' },
  { path: '/system/erp-data/boms', code: 'W-06-18', name: 'BOM 조회(ERP)' },
  { path: '/system/erp-data/partners', code: 'W-06-19', name: '거래처 조회(ERP)' },
  { path: '/system/erp-data/common-codes', code: 'W-06-20', name: '공통코드 조회(ERP)' },
  { path: '/system/erp-data/purchase-orders', code: 'W-06-21', name: '구매발주 조회(ERP)' },
  { path: '/system/erp-data/sales-orders', code: 'W-06-22', name: '수주정보 조회(ERP)' },
  { path: '/system/erp-data/production-orders', code: 'W-06-23', name: 'ERP W/O 조회(ERP)' },

  /* ── 자재창고 ─────────────────────────────────────────────────────────── */
  /*
   * ⚠ **입하 예정은 `W-01-09` 다** — 도메인 01 의 첫 화면이지만 **번호가 01 이 아니다.** 앞자리
   * 번호(`W-01-01`)는 IQC 수입검사이고, 예정 조회는 나중에 도출돼 09 를 받았다(IA §3-2).
   */
  { path: '/logistics/inbound-schedule', code: 'W-01-09', name: '입하 예정 조회' },
  /* 005(omf-all-around#254) — 입고 관리 탭 묶음의 한 탭이지만 설계 화면 코드가 따로 있다(권한 W-01-14). */
  { path: '/logistics/material-lot-issue', code: 'W-01-14', name: '자재 관리 LOT 발행' },
  /* 005(omf-all-around#254) — 입고 관리 탭 묶음의 마지막 탭, 설계 화면 코드가 따로 있다(권한 W-01-16). */
  { path: '/logistics/inbound-work-record', code: 'W-01-16', name: '입하/입고 작업 기록' },
  /* W-01-03 은 화면이 아니라 입고 관리 라인 표의 「입하 등록」이다 — 옛 주소는 입고 관리로 옮겨 준다. */
  { path: '/logistics/over-receipt-split', code: 'W-01-03', name: '입하 등록' },
  { path: '/logistics/iqc-inspection', code: 'W-01-01', name: 'IQC 수입검사·판정' },
  {
    path: '/logistics/goods-receipt',
    code: 'W-01-10',
    name: '정상품 입하 처리(입고 확정·Release·G/R 송신)',
  },
  {
    path: '/logistics/stock-status',
    code: 'W-01-07',
    name: '재고 현황·상태 조회(위치별 분포 포함)',
  },
  /* omf-all-around#376 — 재고 관리 탭 묶음의 마지막 탭(권한 W-01-17). */
  { path: '/logistics/stock-direct-registration', code: 'W-01-17', name: '재고 직접 등록' },
  { path: '/logistics/supplier-return', code: 'W-01-05', name: '공급사 반품 처리' },
  { path: '/logistics/disposal-issue', code: 'W-01-06', name: '폐기 요청·기타출고' },
  { path: '/logistics/document-progress', code: 'W-01-13', name: '물류 문서 진행현황·취소' },

  /* ── 출하 ─────────────────────────────────────────────────────────────── */
  {
    path: '/shipment/shipment-request-create',
    code: 'W-04-01',
    name: '출하작업지시 생성',
  },
  { path: '/shipment/shipment-schedule', code: 'W-04-02', name: '출하 예정 목록' },
  { path: '/shipment/oqc-inspection', code: 'W-04-03', name: 'OQC 출하검사 판정' },
  /*
   * ⚠ **설계 스펙 파일명이 낡았다** — `W-04-04-출하확정PGI송신.md` 인데 IA v1.4 가 이 화면을
   * 「출하 처리(상차·실물 출고)」로 **개칭·범위 축소**하고 ERP PGI 송신을 `W-04-12` 로 옮겼다.
   * 이름은 IA §3-2(최신)를 따르고, 코드는 그대로다.
   */
  /*
   * ⚠ **예외 셋째 — 메뉴에서 감췄지만 목록에 남긴다**(피처 010 · omf-all-around#305). 출하는 POP
   * 「출하 완료」(P-04-07)로 끝나고, 이 화면은 배포 전에 예약만 있던 옛 피킹을 끝내는 관리자용
   * 링크로만 남는다(배포 공지). 주소와 권한 코드는 그대로다.
   */
  { path: '/shipment/shipment-processing', code: 'W-04-04', name: '출하 처리(상차·실물 출고)' },
  /* 피처 010 — 출하 처리 묶음에서 빠져 독립 항목이다. */
  { path: '/shipment/expedited-shipment', code: 'W-04-05', name: '긴급 직행 출하 처리' },
  /* IA v1.4 신설 · 피처 010 에서 「출하 내역」으로 바뀌었다 — 확정 단계가 없어졌다(옛 흐름만 한 건씩 확정). */
  /*
   * 피처 012 — W-04-12 는 메뉴 없는 권한 「출하 취소(송신 전)」로 남는다(R-6). 옛 주소는 W-04-02 로 넘기는 자리라
   * 화면이 없지만, 이 줄이 있어야 W-04-12 만 가진 역할에게 W-04-02 메뉴가 선다(`nav-tree.ts` 의 `alsoFor` · T064).
   */
  { path: '/shipment/shipment-confirm', code: 'W-04-12', name: '출하 취소(송신 전)' },
  { path: '/shipment/return-receipts', code: 'W-04-06', name: '반품·클레임 입고 등록' },
  /*
   * ⚠ **의뢰이지 판정이 아니다.** 판정은 `W-03-10`(처분 판정 처리)이 갖는다 — IA §3-2 가
   * 「04 는 판정하지 않는다」로 못박았다. 두 화면의 코드를 맞바꾸기 쉬운 자리다.
   */
  { path: '/shipment/disposition-requests', code: 'W-04-07', name: '재작업/폐기 판정 의뢰' },
  /*
   * ⚠ **예외 넷째 — 메뉴에서 뺐지만 목록에 남긴다**(omf-all-around#375). 재등록은 제품 재고 관리 › 제품 현황 관리의
   * 단추로 옮겼고 옛 주소는 그 탭으로 넘긴다. 이 줄이 있어야 W-04-11 만 가진 역할에게 그 탭이 선다(`nav-tree.ts` 의 `alsoFor`).
   */
  { path: '/shipment/stock-reinstatements', code: 'W-04-11', name: '재고 재등록' },

  /* ── 생산 ─────────────────────────────────────────────────────────────── */
  { path: '/production/production-orders', code: 'W-02-01', name: '작업지시 목록' },
  { path: '/production/po-change-review', code: 'W-02-06', name: 'ERP W/O 변경 관리자 확인' },
  /*
   * 아래 셋은 사이드바에 없는 옛 주소다. 화면은 「작업지시 목록」으로 합쳤고, 주소는 대상을 찾아 처리 화면이나
   * 작업함으로 넘긴다(`production-order/process/legacy-redirects.tsx`, omf-all-around#129).
   */
  { path: '/production/production-plans', code: 'W-02-02', name: 'W/O 전개와 편성' },
  {
    path: '/production/work-order-assignments',
    code: 'W-02-03',
    name: '4M 자원배정',
  },
  {
    path: '/production/work-order-release',
    code: 'W-02-04',
    name: 'W/O 확정과 배포',
  },
  { path: '/production/work-order-close', code: 'W-02-05', name: 'W/O 마감' },
  /*
   * ⚠ **POP 에도 같은 이름의 화면이 있다**(`P-02-12` 긴급 W/O). 이쪽은 **발행**(관리웹)이고
   * 그쪽은 **현장 투입·실적**(POP)이다. 코드의 프로그램 글자(W/P)가 그 갈림을 진다.
   */
  { path: '/production/emergency-work-orders', code: 'W-02-07', name: '긴급 W/O 발행' },
  {
    path: '/production/material-issue-requests',
    code: 'W-02-10',
    name: '추가 자재 출고 요청(수동)',
  },
  /* 003(omf-all-around#66) — 출고 요청 현황 · 수정 · 취소 · 부족. 출고 관리 탭에서 W-02-10 다음이다. */
  { path: '/production/material-issue-status', code: 'W-02-11', name: '출고 요청 현황' },
  /* 004(omf-all-around#230) — 창고 보충 요청 · 진행 · 관리 품목. 출고 관리 탭에서 W-02-11 다음이다. */
  { path: '/production/warehouse-replenishment', code: 'W-02-12', name: '생산 창고 보충' },
  {
    path: '/production/work-order-progress',
    code: 'W-02-08',
    name: 'W/O 진행현황 조회(생산 실적 집계 포함)',
  },
  /* 피처 015 — W-02-09 「LOT 생산 이력 조회」를 둘로 나눴다(옛 주소는 넘기기만 한다). */
  { path: '/production/material-trace', code: 'W-02-13', name: '자재 기준 생산 추적' },
  { path: '/production/product-trace', code: 'W-02-14', name: '제품 기준 역추적' },

  /* ── 품질관리 ─────────────────────────────────────────────────────────── */
  {
    path: '/quality/lot-status',
    code: 'W-03-01',
    name: 'Lot Status 현황·변경이력 조회',
  },
  /*
   * W-03-02 — 화면은 LOT 현황(W-03-01)의 LOT 상세 안 「상태 변경」 줄로 합쳤다(사용자 결정 2026-12-08). 권한 코드는 그대로
   * 두고 그 줄을 이 경로의 권한으로 가린다(lot-detail-pane) — 주소 자체는 LOT 현황으로 넘긴다.
   */
  { path: '/quality/lot-status-transition', code: 'W-03-02', name: 'Lot Status 판정·전이 처리' },
  { path: '/quality/suspicious-material-hold', code: 'W-03-03', name: '의심자재 보류' },
  /*
   * ⚠ **03 도메인은 번호에 결번이 있다** — `W-03-04`·`W-03-06`·`W-03-07`·`W-03-08` 은 통합·삭제됐고
   * (IA §1) 그중 `W-03-08`(품질 대시보드) 집계분을 이 화면이 흡수했다. 05 를 04 로 잘못 적기 쉽다.
   */
  {
    path: '/quality/inspection-results',
    code: 'W-03-05',
    name: '검사실적·검사결과 조회(불량률·불량코드 분포 집계 포함)',
  },
  /* W-03-10 부적합 처분 관리는 메뉴를 없앴다(omf-all-around#354) — 옛 주소는 검사 탭으로 넘기기만 하므로 이름표에 두지 않는다. */
  /* ⭐ 설계보다 앞선 화면이다(omf-all-around#107) — 화면 코드는 사용자 결정으로 부여했다. */
  { path: '/quality/pqc-inspections', code: 'W-03-11', name: 'PQC 검사 등록·조회' },
  /* ⭐ 설계보다 앞선 화면이다(omf-all-around#64 · 서버 장부 P-87) — 다음 빈 번호로 받았다. */
  /* ⭐ 설계보다 앞선 화면이다(omf-all-around#89 · 서버 장부 P-102). */
  { path: '/master-data/inspection-sheet-template', code: 'W-06-24', name: '검사표 기준' },
  /* ⭐ 설계보다 앞선 화면이다(omf-all-around#89 · 서버 장부 P-102). 서명·승인은 같은 화면의 권한 W-03-14 로 가른다. */
  { path: '/quality/inspection-sheets', code: 'W-03-13', name: '제품 검사표 조회' },

  /* ── 설비/툴 ──────────────────────────────────────────────────────────── */
  /*
   * ⚠ **이 섹션은 메뉴 차례와 코드 번호가 크게 어긋난다.** 사이드바는 「마스터 → 설정 → 일 → 결과」
   * 순으로 섰고 코드는 도출 순서라, 번호를 보고 자리를 짐작하면 틀린다. 한 줄씩 대조한다.
   */
  { path: '/equipment/master', code: 'W-05-12', name: '생산라인 관리' },
  { path: '/equipment/tool-master', code: 'W-05-13', name: '툴/금형/지그 마스터' },
  { path: '/equipment/work-calendar', code: 'W-05-09', name: '작업 캘린더(WorkCalendar) 설정' },
  { path: '/equipment/collection-channels', code: 'W-05-07', name: '수집채널 매핑 관리' },
  { path: '/equipment/shot-conversion', code: 'W-05-01', name: '타발수 환산 파라미터 설정' },
  { path: '/equipment/gauge-master', code: 'W-05-11', name: '계측기 마스터 관리' },
  { path: '/equipment/gauge-calibration', code: 'W-05-10', name: '계측기 검교정 이력 등록' },
  { path: '/equipment/failures', code: 'W-05-04', name: '설비 고장 상세·처리' },
  { path: '/equipment/maintenance-orders', code: 'W-05-05', name: '보전 지시 발행' },
  /* ⚠ 예비품 **마스터**는 다른 화면이다(`W-06-08` · 메뉴 없음). 이쪽은 그 예비품의 **출고 등록**이다. */
  { path: '/equipment/maintenance-results', code: 'W-05-06', name: '보전 실적·예비품 출고 등록' },
  { path: '/equipment/tool-pm-order', code: 'W-05-02', name: '툴보전오더 생성(PM 도래 조회)' },
  { path: '/equipment/tool-pm-result', code: 'W-05-03', name: '툴 PM 실적 등록' },
  { path: '/equipment/downtime-summary', code: 'W-05-08', name: '비가동 집계·조회' },

  /* ── 승인 ─────────────────────────────────────────────────────────────── */
  /*
   * ⚠ **결재선 정의(`W-06-15`)와 다른 화면이다.** 그쪽은 「누가 결재하는가」를 정해 두는 운영 설정이라
   * 「시스템 관리」에 있고, 이쪽은 올라온 결재를 처리하는 자리다. 둘이 짝이라 코드를 맞바꾸기 쉽다.
   */
  { path: '/approval/inbox', code: 'W-CO-09', name: '결재함(승인 요청 목록)' },

  /* ── 알림 ─────────────────────────────────────────────────────────────── */
  { path: '/notification/center', code: 'W-CO-03', name: '알림센터' },
  /*
   * ⚠ **알림센터(`W-CO-03`)와 다른 화면이다** — IA §3-2 가 그 구분을 따로 적었다. 알림센터는
   * 「내 알림을 보는 곳」이고 이것은 관리자가 「누가 받을지」를 정하는 곳이다. v1.5 신설(DR-003).
   */
  { path: '/notification/recipient-settings', code: 'W-CO-11', name: '알림 수신자 설정' },
  /*
   * 피처 002(omf-all-around#190) — 공장 × 인계 작업 종류의 담당자. 설계 저장소 생성본에 없는 코드를
   * 서버가 손으로 더했다(서버 `permissions.ts` 와 같은 값).
   */
  { path: '/notification/handover-settings', code: 'W-CO-14', name: '인계작업 알림 설정' },
  /* 001(omf-all-around#160) — Zalo 연결 정보. 알림센터가 정본이고 Zalo 는 부가 전달이다. */
  { path: '/notification/zalo-connection', code: 'W-CO-12', name: '알림 연결 설정' },
  { path: '/notification/dispatch-history', code: 'W-CO-13', name: '알림 발송 이력' },
  { path: '/notification/notices', code: 'W-CO-04', name: '공지·전달 게시/조회' },

  /* ── 시스템 관리 ──────────────────────────────────────────────────────── */
  { path: '/system/users-roles', code: 'W-CO-02', name: '사용자 역할 권한 관리' },
  /*
   * ⚠ **06 이지 CO 가 아니다.** IA §3-1 은 이 화면을 「기준정보 > 승인」에 두었는데 사이드바는
   * 운영 설정이라는 성격을 따라 「시스템 관리」에 세웠다 — 메뉴 배치와 코드 도메인이 갈리는 둘째
   * 자리다(첫째는 `/master-data/warehouse-layout`). 코드는 설계가 붙인 값을 따른다.
   */
  { path: '/system/approval-route', code: 'W-06-15', name: '결재선 정의' },
  /* 003(omf-all-around#66) — 공장별 주간 근무일. 서버가 운영 정책 `WEEKLY_WORKING_DAYS` 읽기 · 쓰기에 이 권한을 매핑한다(계약 §4). */
  { path: '/system/plant-working-days', code: 'W-CO-15', name: '공장 근무일 설정' },
  { path: '/system/terminal-process-map', code: 'W-CO-06', name: '단말기-공정 매핑 설정(EX-10)' },
  /*
   * ⚠ **관리자 초기화(`W-CO-02` 의 액션)와 다른 화면이다** — 이것은 본인이 자기 것을 바꾼다.
   * 그래서 권한으로 감추면 안 되는 자리이기도 하다(`nav-tree.ts` 가 같은 사실을 적어 두었다).
   */
  { path: '/system/password-change', code: 'W-CO-10', name: '비밀번호 변경' },
];

/**
 * **설계 화면 둘을 한 탭으로 합친 자리** — 탭 주소(`path`)는 그 화면의 코드를 갖고, 합쳐 들어온 화면(`alsoPath`)의 코드만
 * 있어도 탭이 보인다. 화면 안에서 권한마다 할 일을 가른다. 합쳐 들어온 화면의 옛 주소는 탭 주소로 넘긴다(routes).
 */
export const WEB_SCREEN_MERGED: readonly { path: string; alsoPath: string }[] = [
  /* 「출고 요청」 — 추가 출고 요청(W-02-10, 만들기) + 출고 요청 현황(W-02-11, 보기 · 고치기)(사용자 결정 2026-12-09). */
  { path: '/production/material-issue-requests', alsoPath: '/production/material-issue-status' },
];

/** 묶음 화면 하나를 탭으로 나눈 자리 — 탭 주소가 **묶음 화면의 코드를 그대로 따른다.** */
export interface WebScreenTab {
  /** 탭 주소(`NavEntry.tabs[].to`). */
  path: string;
  /** 이 탭이 속한 화면의 주소 — `WEB_SCREENS` 에 있어야 한다. 권한 판정은 그 화면의 코드로 한다. */
  ownerPath: string;
}

/**
 * **설계 화면 하나를 탭 여럿으로 나눴을 때** 뗀 탭의 주소. 설계 화면 코드가 따로 없으므로 새 코드를 지어 붙이지
 * 않고(코드는 서버 권한과 1:1 이다) 묶음 화면의 코드를 따른다. `WEB_SCREENS` 에 넣지 않는 것은 「주소마다 코드가
 * 하나, 코드마다 화면이 하나」라는 그쪽 불변식을 지키기 위해서다.
 *
 * ⛔ **설계 화면 코드가 있는 탭은 여기 두지 않는다**(ERP 송신 `W-06-12` · ERP 데이터 탭 `W-06-16~23` 처럼 위에 둔다).
 */
export const WEB_SCREEN_TABS: readonly WebScreenTab[] = [
  /*
   * ERP 수신 — 연동 현황·이력(W-06-10) 위에 접혀 있던 ERP 받기 상태를 탭으로 뗐다(사용자 지시 2026-10-27). 서버도
   * 그 기능을 「ERP 연동 현황·이력 탭(W-06-10)」의 일로 적었고 「지금 읽기」를 W-06-10 오퍼레이션에 묶었다.
   */
  { path: '/master-data/erp-inbound', ownerPath: '/master-data/integration-sync' },
  /* 초과분 발주 연결 — 입고 관리(W-01-09)의 오른쪽 창이던 것을 탭으로 뗐다(사용자 지시 2026-10-28). */
  { path: '/logistics/inbound-excess', ownerPath: '/logistics/inbound-schedule' },
  /* BOM — 「품목·BOM 정보」(W-06-05)의 BOM 구역을 탭으로 뗐다(사용자 지시 2026-10-28 · ERP 연동 현황·이력의 BOM 탭처럼). */
  { path: '/master-data/item-boms', ownerPath: '/master-data/item-extended-attrs' },
  /*
   * 공정 매핑 — 불량·원인코드(W-06-03) 화면 안 하위 탭을 「품질 코드 관리」 탭 막대로 뗐다
   * (사용자 지시 2026-10-29 · omf-all-around#208). 불량코드는 종전 주소 그대로다. 원인코드 탭은 없앴다(#239).
   */
  { path: '/master-data/defect-process-mapping', ownerPath: '/master-data/defect-cause-code' },
  /* 공정 관리 — 공정 경로 관리(W-06-01) 화면 안 「공정 마스터」 탭을 탭 막대로 뗐다(사용자 지시 · omf-all-around#231). */
  { path: '/master-data/processes', ownerPath: '/master-data/routing' },
  /*
   * 재고 관리 두 메뉴(omf-all-around#375) — 자재 재고 관리의 「폐기 처리」와 제품 재고 관리의 현황 관리 · 재고조정은
   * 설계 화면 코드가 아직 없다. 자재 · 제품 권한을 따로 두기 전까지(명세 6장) 같은 일을 하는 재고 관리 화면의 코드를 따른다.
   */
  { path: '/logistics/material-disposal', ownerPath: '/logistics/stock-status' },
  /*
   * 제품 「폐기 처리」 — 화면 · 권한(W-04-10)을 없앴다(omf-all-around#395). 폐기는 제품 현황 관리의 「폐기」 탭 · [일괄 폐기]가 하고
   * 옛 주소는 그 팝업으로 넘긴다. 권한은 자재 쪽과 같이 현황 관리의 코드를 따른다.
   */
  { path: '/shipment/product-disposal-request', ownerPath: '/logistics/stock-status' },
  { path: '/shipment/product-stock-status', ownerPath: '/logistics/stock-status' },
  /* 자동 보충 설정 — 생산 창고 보충(W-02-12) 관리 품목 보기 위의 실행 시각 설정을 탭으로 뗐다(사용자 지시 2026-12-09). */
  {
    path: '/production/warehouse-replenishment-settings',
    ownerPath: '/production/warehouse-replenishment',
  },
  /* 불량 분석 — 검사 실적·결과(W-03-05)의 보기 단추를 탭으로 뗐다(사용자 지시 2026-12-09). */
  { path: '/quality/defect-analysis', ownerPath: '/quality/inspection-results' },
];
