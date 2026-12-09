/**
 * W-02-01 작업지시 목록. 작업함(받은 ERP W/O 목록)과 처리 화면(BOM·Routing, 생산계획, 4M 배정, 배포 확인).
 *
 * 화면 구성 규범 T-W-C와 C-17에 따라 W-02-02(W/O 전개, 편성), W-02-03(4M 자원배정),
 * W-02-04(W/O 확정, 배포)를 이 화면의 단계와 일괄 동작으로 합쳤다.
 * 조사가 붙는 자리는 부르는 쪽이 `patterns/josa`로 붙여 넘긴다(C-5).
 */

/**
 * 화면 이름. 제목, 돌아가기 링크, 완료 화면 버튼, 안내용 메뉴 경로(`production-order.ts`)가 이 값을 쓴다.
 * 사이드바 이름은 `nav-tree.ts`에 따로 적고, `nav-menu-path.test.ts`가 둘이 같은지 잰다.
 */
const SCREEN_NAME = '작업계획';

/**
 * 처리 상태 이름. 키는 서버 칩 판정(`worklistState`)이다. 조건 칩, 행 상태 칩이 같은 이름을 쓴다(C-17).
 * 칩 이름은 여기만 고치면 바뀐다. 빈 목록 제목(`list.emptyActionRequiredTitle`)은 문장이라 따로 적었으니 함께 고친다.
 */
const status = {
  BEFORE_PLAN: '계획 전',
  ACTION_REQUIRED: '조치 필요',
  RELEASE_PENDING: '배포 대기',
  RELEASED: '배포 완료',
  CANCELLED: '취소',
} as const;

/** 처리 화면 단계 이름. 사유 칩 도움말이 고칠 단계를 이 이름으로 말한다. */
const steps = {
  master: 'BOM 및 Routing',
  plan: '생산계획',
  assign: '4M 배정',
  release: '배포 확인',
} as const;

/** 생산계획 단계의 버튼 이름. 사유 칩 도움말이 같은 이름으로 가리킨다. */
const planButtons = {
  add: '수동 분배',
  /* 「계획 확정」 대신 「편성 완료」(사용자 지시 2026-12-03). */
  confirm: '편성 완료 후 4M 배정',
} as const;

/** 사유 칩 이름. 무엇을 해야 하는지로 짓는다. */
const reasons = {
  BOM_MISSING: '기본 BOM 지정 필요',
  ROUTING_MISSING: '공정(Routing) 등록 필요',
  ROUTING_AMBIGUOUS: '기본 공정(Routing) 지정 필요',
  LINE_UNKNOWN: '생산 라인 지정 필요',
  PLAN_NOT_CONFIRMED: '생산계획 편성 완료 필요',
  QTY_REMAINING: '남은 수량 계획 필요',
  AUTO_PLAN_RERUN_NEEDED: '생산계획 자동 전개 다시 실행 필요',
  /** 목록 판정(worklistReasons)의 작성중 계획. 자동 계획 사유 PLAN_NOT_CONFIRMED 와 같은 일이다. */
  DRAFT_PLAN_PENDING: '생산계획 편성 완료 필요',
  /** 목록 판정(worklistReasons)의 확정 계획량 부족. 자동 계획 사유 QTY_REMAINING 과 같은 일이다. */
  PLAN_QTY_REMAINING: '남은 수량 계획 필요',
  NO_LIVE_WORK_ORDER: '계획 추가 필요',
  WORK_ORDER_LINE_MISSING: 'W/O 생산 라인 지정 필요',
  WORK_ORDER_LOCATION_MISSING: '생산품 입고 위치 지정 필요',
  LINE_PLANT_MISMATCH: 'W/O 생산 라인 변경 필요',
} as const;

/**
 * 사유 칩 도움말에 넣는 수와 수량. 화면이 아는 것만 채운다. 작업함은 행마다 부르지 않으므로(C-15 2) 계획 수량을 모른다.
 * 수량은 부르는 쪽이 표시 형식으로 바꿔 넘긴다. `workOrderCount`는 그 사유에 걸린 배포 전 W/O 수다(서버가 준다).
 */
export interface ReasonDetail {
  orderQty?: string;
  plannedQty?: string;
  uom?: string;
  workOrderCount?: number;
}

/** 「배포 전 W/O N건」. 수를 모르면 「배포 전 W/O 가운데 일부」로 말한다. */
const pendingWorkOrders = (count: number | undefined): string =>
  count === undefined ? '배포 전 W/O 가운데 일부' : `배포 전 W/O ${String(count)}건`;

/**
 * 확정 계획량이 주문 수량에 못 미칠 때의 도움말. 수량을 알면(처리 화면) 수량으로, 모르면(목록) 말로 한다.
 * 자동 계획 사유 QTY_REMAINING 과 목록 사유 PLAN_QTY_REMAINING 이 같은 일이라 함께 쓴다.
 */
const qtyRemainingHelp = ({ orderQty, plannedQty, uom = '' }: ReasonDetail): string =>
  orderQty !== undefined && plannedQty !== undefined
    ? `주문 ${`${orderQty} ${uom}`.trim()} 중 ${`${plannedQty} ${uom}`.trim()}만 계획되었습니다. ${steps.plan} 단계에서 남은 수량을 계획해야 합니다.`
    : `편성을 마친 수량이 주문 수량보다 적습니다. ${steps.plan} 단계에서 남은 수량을 계획해야 합니다.`;

export const erpWorkOrderFlow = {
  title: SCREEN_NAME,
  breadcrumbRoot: '생산 관리',

  /** 권한 없음(403). 권한 이름은 서버 기능 권한 W-02-01의 이름과 같다. */
  access: {
    forbiddenTitle: `${SCREEN_NAME} 권한이 없습니다`,
    forbidden: (menuPath: string): string =>
      `이 화면을 보려면 「${SCREEN_NAME}」 권한이 필요합니다. 관리자가 「${menuPath}」 메뉴에서 역할에 이 권한을 줄 수 있으니 관리자에게 요청하세요.`,
    forbiddenNoMenu: `이 화면을 보려면 「${SCREEN_NAME}」 권한이 필요합니다. 관리자에게 권한을 요청하세요.`,
  },

  /** 처리 상태 선택 칸에서 거르지 않는 선택지의 이름. */
  counts: {
    allName: '전체',
  },

  status,
  reasons: {
    ...reasons,
    more: (count: number): string => `외 ${String(count)}`,
    /** 화면이 모르는 사유 코드. 빈 칩을 그리지 않고 코드를 보인다. */
    unknown: (code: string): string => `${status.ACTION_REQUIRED}(${code})`,
  },
  /** 사유 칩 도움말(툴팁). 무엇이 잘못됐고 어디서 고치는지 말한다. */
  reasonHelp: {
    BOM_MISSING: (): string =>
      // ui-check-ignore: C-13 메뉴 이름 「품목·BOM 정보」를 그대로 쓴다
      '이 품목의 기본 BOM이 없거나 둘 이상입니다. 품목·BOM 정보에서 기본 BOM을 하나로 지정해야 합니다.',
    ROUTING_MISSING: (): string =>
      '이 품목에 쓸 수 있는 공정(Routing)이 없습니다. 공정(Routing) 화면에서 등록해야 합니다.',
    ROUTING_AMBIGUOUS: (): string =>
      `이 품목에 쓸 수 있는 공정(Routing)이 여럿이고 기본이 없거나 둘 이상입니다. 공정(Routing) 화면에서 기본을 하나로 지정하거나 ${steps.master} 단계에서 골라야 합니다.`,
    LINE_UNKNOWN: (): string =>
      // ui-check-ignore: C-13 메뉴 경로 「품목·BOM 정보 › 설비·금형」을 그대로 쓴다
      `생산계획에 생산 라인이 정해지지 않았습니다. ${steps.plan} 단계에서 생산 라인을 고르거나, 기준정보 관리 › 품목·BOM 정보 › 설비·금형 탭에서 라인에 속한 설비를 자동 배정 지정(★)한 뒤 생산계획 자동 전개를 다시 실행해야 합니다.`,
    PLAN_NOT_CONFIRMED: (): string =>
      `작성 중인 생산계획이 있습니다. ${steps.plan} 단계에서 편성을 완료해야 합니다.`,
    QTY_REMAINING: (detail: ReasonDetail): string => qtyRemainingHelp(detail),
    AUTO_PLAN_RERUN_NEEDED: (): string =>
      '기준정보가 갖춰졌거나 생산계획 자동 전개가 실패했습니다. 처리 화면 오른쪽 위 [생산계획 자동 전개 다시 실행]을 눌러야 합니다.',
    DRAFT_PLAN_PENDING: (): string =>
      `작성 중인 생산계획이 있습니다. ${steps.plan} 단계에서 편성을 완료해야 합니다.`,
    PLAN_QTY_REMAINING: (detail: ReasonDetail): string => qtyRemainingHelp(detail),
    NO_LIVE_WORK_ORDER: (): string =>
      `편성을 마친 계획의 W/O가 없거나 모두 취소되었습니다. ${steps.plan} 단계에서 [${planButtons.add}]로 필요한 수량을 다시 계획하고 [${planButtons.confirm}]을 눌러야 합니다.`,
    WORK_ORDER_LINE_MISSING: ({ workOrderCount }: ReasonDetail): string =>
      `${pendingWorkOrders(workOrderCount)}에 생산 라인이 없습니다. ${steps.assign} 단계에서 생산 라인을 지정해야 합니다.`,
    WORK_ORDER_LOCATION_MISSING: ({ workOrderCount }: ReasonDetail): string =>
      `${pendingWorkOrders(workOrderCount)}에 생산품 입고 위치가 지정되지 않았습니다. ${steps.assign} 단계에서 입고 위치를 확인하세요.`,
    LINE_PLANT_MISMATCH: ({ workOrderCount }: ReasonDetail): string =>
      `${pendingWorkOrders(workOrderCount)}의 생산 라인이 이 ERP W/O와 다른 공장의 라인입니다. ${steps.assign} 단계에서 이 공장의 생산 라인으로 바꿔야 합니다.`,
    /** 화면이 모르는 사유 코드. */
    unknown: (): string => '처리 화면을 열어 남은 일을 확인해야 합니다.',
  },

  filters: {
    pane: '조회 조건',
    state: '처리 상태',
    q: '번호 검색',
    qPlaceholder: 'ERP W/O 번호를 입력하세요',
    /* 계획 시작일 기간 — ERP 데이터 조회의 같은 조건과 같은 이름(사용자 지시 2026-12-02 「납기가 아니라 계획 시작일」). */
    plannedFrom: '계획 시작일(부터)',
    plannedTo: '계획 시작일(까지)',
    /** 폭을 고정한 날짜 칸의 흐린 글자. */
    datePlaceholder: '날짜 선택',
    plant: '공장',
    allPlants: '전체',
    /** 「조건 더보기」에 접힌 공장 조건의 칩(C-6). */
    plantChip: (name: string): string => `공장: ${name}`,
    item: '품목',
    /** 품목 선택 칸의 맨 앞 선택지 — 품목으로 거르지 않는다. */
    allItems: '전체',
  },

  list: {
    pane: 'ERP W/O 목록',
    caption: SCREEN_NAME,
    columns: {
      orderNo: 'ERP W/O 번호',
      itemCode: '품목 코드',
      itemName: '품목명',
      itemType: '품목 유형',
      uom: '단위',
      orderQty: 'ERP W/O 수량',
      plannedStartDate: '계획 시작일',
      dueDate: '납기일',
      /*
       * 목록 수량 열 — 생산계획 위 수량 칸과 같은 낱말(사용자 지시 2026-12-03). 편성 수량 = 편성 완료 + 편성 중
       * (사용자 결정 2026-12-03 「편성 수량 하나로 합치기」). 완료 · 중 두 이름은 여러 ERP W/O 편성 화면의 두 열이 쓴다.
       */
      planQty: '편성 수량',
      confirmedPlanQty: '편성 완료 수량',
      draftPlanQty: '편성 중 수량',
      remainingQty: '남은 수량',
      pendingWorkOrders: '배포 전 W/O',
      status: '처리 상태',
      open: '이동',
    },
    /** 배포 전 W/O 수 / 취소되지 않은 W/O 수. W/O가 없으면 「0 / 0」이다. */
    pendingWorkOrders: (pending: number, total: number): string =>
      `${String(pending)} / ${String(total)}`,
    openRow: (orderNo: string): string => `${orderNo} 처리 화면 열기`,
    checkRow: (orderNo: string): string => `${orderNo} 선택`,
    loading: `${SCREEN_NAME} 불러오는 중`,
    loadFailed: `${SCREEN_NAME}을 불러오지 못했습니다`,
    loadFailedDescription: '잠시 후 다시 조회하세요.',
    emptyTitle: '조건에 맞는 ERP W/O가 없습니다',
    emptyDescription: '조회 조건을 바꿔 다시 조회하세요.',
    emptyActionRequiredTitle: '조치가 필요한 ERP W/O가 없습니다',
    emptyActionRequiredDescription: `「${status.RELEASE_PENDING}」 건은 그 조건에서 골라 일괄 배포하세요.`,
  },

  bulk: {
    plan: '생산계획 편성',
    planHelp: '날짜, 라인, 수량 직접 지정',
    autoPlanShortHelp: '제안 조회 후 검토·보완',
    releaseShortHelp: '배정 완료된 작업지시 전달',
    release: '작업지시 일괄 배포',
    autoPlan: '생산계획 자동 전개',
    selectionActions: '선택한 ERP W/O 처리',
    selected: (count: number): string => `선택한 ERP W/O ${count}건`,
    selectionHelp: '선택한 ERP W/O를 대상으로 처리합니다.',
    releaseHelp: '4M 배정을 마친 작업지시를 현장에 배포합니다.',
    itemName: 'W/O',
    reasons: {
      noneChecked: '아래 목록에서 처리할 ERP W/O를 선택하세요.',
      running: '일괄 동작을 실행하는 중입니다',
    },
    releaseDialog: {
      title: '작업지시 일괄 배포',
      target: (count: number): string => `대상 ERP W/O ${String(count)}건`,
      task: '배포',
      /* 피킹 지시는 출고 요청과 함께(BOM 투입 자재가 있을 때), PQC 의뢰는 검사 공정일 때 서버 배포가 만든다(work-order-release.service). */
      effects: [
        'W/O 상태 변경: 배포',
        '생산 LOT 선발행',
        '출고 요청 발행',
        '피킹 지시(투입 자재가 있을 때)',
        '공정검사(PQC) 의뢰(검사 공정일 때)',
      ],
      skipTitle: '처리하지 않는 조건',
      skipConditions: [
        '생산 라인이나 기본 위치가 정해지지 않은 W/O',
        '품목 기본 LOT 크기가 등록되지 않은 W/O',
        '배포할 W/O가 없는 ERP W/O',
      ],
      forecastTitle: '실행 예고',
      forecast: (processed: number, partial: number, skipped: number, workOrders: number): string =>
        `처리 ${String(processed)}건, 일부 처리 ${String(partial)}건, 미처리 ${String(skipped)}건(W/O ${String(workOrders)}건 배포 예정)`,
      forecasting: '배포할 W/O를 확인하는 중입니다',
      nothing: '모든 대상이 처리되지 않습니다. 처리 화면에서 4M 배정을 마친 뒤 배포하세요',
      irreversible: '배포 후에는 수정할 수 없습니다.',
      confirm: '배포',
    },
    autoPlanDialog: {
      title: '생산계획 자동 전개',
      target: (count: number): string => `대상 ERP W/O ${String(count)}건`,
      task: '생산계획 자동 전개',
      /*
       * 설비와 금형은 품목의 기본(★) 매핑으로 배정한다. 공정을 지정한 매핑은 그 공정의 W/O에, 「전체 공정」 매핑은
       * 그것이 필요한 첫 공정에만 붙는다(서버 `resource-assign.ts`).
       */
      effects: ['생산계획 작성과 확정', 'W/O 전개', '품목에 ★로 지정한 설비와 금형 자동 배정'],
      skipTitle: '처리하지 않는 조건',
      /* 확정 계획이 있으면 생산계획 자동 전개는 남은 수량을 채우지 않는다(서버 `act`: 작성 중 계획이 없으면 NOT_PLANNED). */
      skipConditions: [
        '기본 BOM이나 Routing이 없거나 하나로 정해지지 않은 ERP W/O',
        '확정한 계획 수량이 주문 수량보다 적고 작성 중인 계획이 없는 ERP W/O(남은 수량은 생산계획 단계에서 계획)',
      ],
      /** 라인을 모르면 건너뛰지 않고 작성 중 계획을 남긴다(서버 생산계획 자동 전개 결과 DRAFT). */
      draftNote: '생산 라인을 정할 수 없으면 작성 중인 계획만 만들고 확정하지 않습니다.',
      confirm: '실행',
    },
    resultTitle: {
      release: '작업지시 일괄 배포 결과',
      autoPlan: '생산계획 자동 전개 결과',
    },
    outcomeReasons: {
      noWorkOrders: '배포할 W/O 없음',
      setupMissing: '라인이나 기본 위치 미정',
      noLotSize: '품목 기본 LOT 크기 없음',
      draft: reasons.PLAN_NOT_CONFIRMED,
      failed: '실행하지 못했습니다',
    },
  },

  process: {
    title: '작업계획 편성',
    orderNumber: 'ERP W/O 번호',
    back: '작업계획 목록으로',
    loading: 'ERP W/O 불러오는 중',
    notFound: '이 번호의 ERP W/O를 찾을 수 없습니다',
    notFoundDescription: '작업함에서 다시 고르세요.',
    loadFailed: 'ERP W/O를 불러오지 못했습니다',
    retry: '다시 시도',
    summary: {
      item: '품목',
      orderQty: 'ERP W/O 수량',
      dueDate: '납기일',
      erpNo: 'ERP 원번호',
    },
    /** 팝업(계획 분할 · 자동 분배 · 설비 선택) 칸 안 흐린 안내(사용자 지시 2026-11-26). */
    placeholders: {
      splitCount: '분할 후 계획 건수를 입력하세요',
      perPlanQty: '계획당 생산량을 입력하세요',
      plannedQty: '생산량을 입력하세요',
      distributionQty: '분배 수량을 입력하세요',
      dailyQty: '수량을 입력하세요',
      equipmentKeyword: '설비 코드·설비명을 입력하세요',
    },
    autoPlanResult: {
      CONFIRMED: '생산계획 자동 전개로 계획을 확정했습니다',
      DRAFT: '미확정 계획입니다. 생산계획에서 보완하세요',
      NOT_PLANNED: '자동 전개 미처리. 생산계획과 기준정보를 확인하세요',
      running: '생산계획 자동 전개가 진행 중입니다. 잠시 뒤 다시 실행하세요',
    },
    steps,
    /** 지난 단계 요약의 「라벨 값」 쌍(T-W-C 지난 단계 요약 형식) */
    pastSummary: {
      bom: 'BOM',
      routing: 'Routing',
      revision: (code: string, version: number): string => `${code} (Rev ${String(version)})`,
      confirmedQty: '확정 수량',
      line: '생산 라인',
      assigned: '배정 완료',
      workOrders: (count: number): string => `W/O ${String(count)}건`,
      unset: '미지정',
    },
    /** 하단 바 문장(C-5). `select`, `enter`, `choose`, `resolve`, `canProceed`의 인자는 조사를 붙여 넘긴다. */
    remaining: {
      pastPlanDate: '계획일이 지났습니다. 오늘 이후 날짜로 수정하세요.',
      bomMissing: 'ERP 기본 BOM이 하나로 정해져야 진행할 수 있습니다',
      routingMissing: 'Routing을 등록해야 진행할 수 있습니다',
      loadFailed: '기준 정보를 불러오지 못했습니다. 다시 시도하세요',
      select: (targetWithJosa: string): string => `${targetWithJosa} 고르세요`,
      addPlan: '생산계획을 추가하세요',
      enter: (plan: string, fieldWithJosa: string): string =>
        `${plan}의 ${fieldWithJosa} 입력하세요`,
      chooseLine: (plan: string): string => `${plan}의 라인을 고르세요`,
      /**
       * 한 라인 · 한 날 · 한 교대에는 계획 하나(사용자 지시 2026-12-02). `where` 는 「2026-12-03 라인 1 주간」, `holder` 는 그 칸을
       * 차지한 쪽 — 「PD… 계획」, 같은 ERP W/O 의 다른 줄이면 「같은 ERP W/O의 다른 계획(PP-…)」.
       */
      slotTaken: (plan: string, where: string, holder: string): string =>
        `${plan}: ${where}에는 ${holder}이 이미 있습니다. 날짜나 생산 라인, 교대를 바꾸세요`,
      slotChecking: '같은 라인과 교대의 다른 계획을 확인하는 중입니다',
      slotCheckFailed: '같은 라인과 교대의 다른 계획을 확인하지 못했습니다. 다시 불러오세요',
      /**
       * 작성중 계획은 품목의 지금 ERP 기본 BOM 만 쓸 수 있다(서버 `BOM_NOT_DEFAULT`). BOM·Routing 은 계획 편집 영역에
       * 칸이 없어, 비면 칸 오류 대신 이 문장으로 막힌 까닭을 알린다(omf-all-around#249).
       */
      planBomMissing: (plan: string): string =>
        `${plan}에 쓸 ERP 기본 BOM이 하나로 정해지지 않아 저장할 수 없습니다. ERP 담당자에게 확인을 요청해 주세요`,
      planRoutingMissing: (plan: string): string =>
        `${plan}에 쓸 Routing이 정해지지 않아 저장할 수 없습니다. BOM 및 Routing 단계를 확인하세요`,
      saveFailed: '계획을 저장하지 못했습니다. 오류를 확인하세요',
      qtyShort: (qty: string): string => `남은 수량이 ${qty} 있습니다. 계획을 추가하세요`,
      qtyOver: (qty: string): string => `목표 수량보다 ${qty} 많습니다. 수량을 줄이세요`,
      canProceed: (stepWithJosa: string): string => `${stepWithJosa} 진행할 수 있습니다`,
      checking: '배포 가능 여부를 확인하는 중입니다',
      saveChanges: (workOrderNo: string): string => `${workOrderNo}의 변경을 저장하세요`,
      noWorkOrders: '편성을 마친 계획에 W/O가 없습니다. 생산계획을 확인하세요',
      unassigned: (count: number): string => `W/O ${String(count)}건 미배정.`,
      pickUnassigned: '목록에서 배정 미완 W/O를 고르세요',
      choose: (operation: string, fieldWithJosa: string): string =>
        `${operation} 공정의 ${fieldWithJosa} 고르세요`,
      resolve: (findingWithJosa: string): string => `${findingWithJosa} 해결하세요`,
      releaseFinal: '배포 후에는 수정할 수 없습니다',
      /* 작업지시 번호가 아니라 고칠 곳(품목)을 말한다 — 옆 [품목 정보 열기]로 연다(사용자 결정 2026-12-03). */
      enterLot: (itemCode: string): string =>
        itemCode ? `품목 ${itemCode}의 기본 LOT 크기가 없습니다` : '품목 기본 LOT 크기가 없습니다',
      remainingOrders: (count: number): string => `남은 ERP W/O ${String(count)}건`,
    },
    links: {
      bom: 'BOM 조회 열기',
      routing: 'Routing 화면 열기',
      item: '품목 정보 열기',
    },
    master: {
      orderNo: 'ERP W/O',
      item: '품목',
      checked: '개정 선택 완료',
      needsCheck: '개정 선택 필요',
      // ui-check-ignore: C-13 사용자 확정 단계 이름 「BOM·Routing」을 쓴다
      heading: 'BOM·Routing',
      bom: 'BOM',
      routing: 'Routing',
      placeholder: '개정을 고르세요',
      selectPrompt: 'ERP W/O를 선택하세요.',
      /* 개정 이름에 상태(「(확정)」)는 붙이지 않는다 — 고를 수 있는 개정은 쓸 수 있는 것뿐이다(사용자 지시 2026-12-03). */
      revision: (code: string, version: number, _status?: string): string =>
        `${code} Rev ${String(version)}`,
      effective: (from: string, to: string): string => `유효기간 ${from} ~ ${to}`,
      periodOpen: '종료일 없음',
      autoSelected: '기본 개정',
    },
    plan: {
      heading: '생산계획 편성',
      add: planButtons.add,
      confirm: planButtons.confirm,
      saveDraft: '계획 저장',
      workspace: {
        views: '생산계획 보기',
        /* 보기 전환 단추 이름(사용자 지시 2026-12-02 「주간 편성 → 달력, 계획 목록 → 목록」). */
        grid: '목록',
        week: '달력',
        /* 판 제목 — 주 · 월 보기가 함께 쓴다(사용자 결정 2026-12-02 「주 · 월 단위」). */
        weekHeading: '생산 라인별 편성',
        boardUnits: '보기 단위',
        unitWeek: '주',
        unitMonth: '월',
        today: '오늘',
        gridHeading: '계획 목록',
        editor: '선택 계획 편집',
        /*
         * 생산계획 위 수량 칸 — 「목표 수량(ERP W/O 수량) · 편성 중 / 편성 완료 수량 · 남은 수량」(사용자 지시 2026-12-03
         * 「직관적이고 사용자 친화적인 용어로」, 「계획 확정 → 편성 완료」).
         */
        orderQty: '목표 수량',
        /* 편성 중 · 편성 완료 모두 「편성 수량」 — 상태는 칸 앞 점 색으로 본다(사용자 지시 2026-12-03). */
        confirmedQty: '편성 수량',
        draftQty: '편성 수량',
        plannedQty: '편성 수량',
        remainingQty: '남은 수량',
        excessQty: '초과 수량',
        unconfirmed: '편성 중',
        /** 확정한 계획의 상태 칩. */
        confirmedState: '편성 완료',
        unassigned: '생산 라인 미지정',
        selectPrompt: '편성 표에서 계획을 선택하세요',
        unsavedSummary:
          '편집 중인 수량을 포함합니다. 하단에서 계획을 저장하거나 편성을 완료하세요.',
        previousWeek: '이전 주',
        nextWeek: '다음 주',
        previousMonth: '이전 달',
        nextMonth: '다음 달',
        weekdays: ['월', '화', '수', '목', '금', '토', '일'],
        outsideWeek: '다른 주의 계획',
        outsideMonth: '다른 달의 계획',
        weekTotal: '주 합계',
        selectPlan: (name: string): string => `${name} 선택`,
      },
      newRow: (displayNo: number): string => `신규 계획 ${String(displayNo)}`,
      newStatus: '신규',
      columns: {
        planNo: '계획 번호',
        planDate: '계획일',
        plannedQty: '생산량',
        line: '생산 라인',
        shift: '교대',
        status: '상태',
        remarks: '비고',
        actions: '행 동작',
      },
      fieldLabel: (rowName: string, field: string): string => `${rowName} ${field}`,
      errors: {
        REQUIRED: '필수 값입니다.',
        INVALID_DATE: '올바른 날짜를 고르세요.',
        INVALID_QUANTITY: '0보다 큰 수량을 입력하세요.',
        INVALID_SELECTION: '목록에서 다시 고르세요.',
      },
      remove: (rowName: string): string => `${rowName} 삭제`,
      removeShort: '삭제',
      failedTitle: '계획을 저장하지 못했습니다',
      empty: '등록된 생산계획이 없습니다',
      total: (planned: string, ordered: string, uom: string): string =>
        `편성 수량 합계 ${planned} / ${ordered} ${uom}`,
    },
    /** 계획 확정 확인 팝업(확인 팝업 시안 · #360). */
    pickers: {
      line: '생산 라인 선택',
      equipment: '설비 선택',
      mold: '금형 선택',
      worker: '작업자 선택',
      location: '위치 선택',
      columns: {
        lineCode: '라인 코드',
        lineName: '라인명',
        equipmentCode: '설비 코드',
        equipmentName: '설비명',
        moldCode: '금형 코드',
        moldName: '금형명',
        workerNo: '사번',
        workerName: '성명',
        locationCode: '위치 코드',
        locationName: '위치명',
        warehouse: '창고',
      },
    },
    assign: {
      listHeading: '작업지시 목록',
      /** 작업지시마다 한 줄인 배정 표의 제목과 건수(시안 B · 2026-11-27). */
      gridHeading: '작업지시 4M 배정',
      gridCount: (total: number, pending: number): string =>
        pending > 0 ? `${String(total)}건, 배정 필요 ${String(pending)}건` : `${String(total)}건`,
      columns: {
        workOrderNo: 'W/O 번호',
        operation: '공정',
        status: '배정',
        planDate: '계획일',
        quantity: '수량',
        fgWarehouse: '입고 창고',
        check: '점검',
        workOrderStatus: '상태',
      },
      done: '배정 완료',
      pending: '배정 필요',
      empty: '배포할 W/O가 없습니다',
      selectPrompt: '왼쪽 목록에서 W/O를 고르세요',
      editorHeading: '4M 배정',
      editorLabel: (workOrderNo: string): string => `${workOrderNo} 4M 배정`,
      editorTitle: (workOrderNo: string, operation: string): string =>
        `${workOrderNo} ${operation}`,
      groups: {
        equipmentAndMold: '설비와 금형',
        workerAndShift: '작업자와 교대',
        plan: '계획 시간',
        location: '위치 설정',
      },
      shiftOption: (name: string, start: string, end: string): string =>
        `${name} ${start} ~ ${end}`,
      fields: {
        productionLineId: '생산 라인',
        plannedEquipmentId: '설비',
        plannedMoldId: '금형',
        responsibleWorkerId: '작업자',
        plannedShiftId: '교대',
        defaultFgLocationId: '생산품 입고 창고',
        defaultScrapLocationId: '스크랩 위치',
        plannedStartAtLocal: '계획 시작',
        plannedEndAtLocal: '계획 종료',
        priorityNo: '우선순위',
      },
      /** 자동으로 채워지는 값의 요약 한 줄(T-W-C 높이가 모자랄 때 ①). 쉼표는 규칙 예시를 따른다. */
      fold: {
        change: '변경',
        changeLabel: (name: string): string => `${name} 변경`,
        lineLocations: '라인 기본 위치',
        locations: '기본 위치',
        shiftPlan: '교대 기준 계획',
        plan: '계획',
        wip: 'WIP',
        fg: '생산품 입고 창고',
        scrap: '스크랩',
        start: '시작',
        end: '종료',
        priority: '우선순위',
        unset: '미지정',
        afterLine: '생산 라인을 고르면 채웁니다',
      },
      lineHint: '생산 라인을 고르면 그 라인의 기본 위치로 채웁니다.',
      lineHintLabel: '생산 라인 도움말',
      shiftPlaceholder: '교대를 고르세요',
      shiftNone: '배정 없음',
      recommend: {
        group: (label: string): string => `${label} 추천`,
        apply: (label: string, name: string): string => `${label} 추천 적용: ${name}`,
        chip: (code: string): string => `추천 ${code}`,
      },
      check: {
        loading: '점검 중',
        blocked: '점검 차단',
        warning: '점검 경고',
        passed: '점검 통과',
      },
      actions: {
        check: '점검 다시 실행',
        reset: '변경 취소',
        save: '배정 저장',
        noChanges: '변경한 배정 내용이 없습니다.',
      },
      loadFailed: 'W/O를 불러오지 못했습니다',
    },
    release: {
      selectPrompt: '작업지시를 선택하세요.',
      orderNo: 'ERP W/O',
      item: '품목',
      itemCode: '품목코드',
      itemName: '품목명',
      planDate: '계획일',
      line: '생산 라인',
      empty: '배포할 작업지시가 없습니다.',
      /** 목록 제목 옆 건수. [배포]는 목록 전체를 내보낸다 — 반영 사항의 「배포 N건」이 그 범위다. */
      count: (count: number): string => `${String(count)}건`,
      needsCheck: (count: number): string => `확인 필요 ${String(count)}건`,
      heading: '배포 확인',
      columns: {
        workOrderNo: 'W/O 번호',
        operation: '공정',
        orderQty: '작업지시 수량',
        lotSize: 'LOT당 수량',
        lotCount: '생성 예정 LOT 수',
      },
      lotSizeLabel: (workOrderNo: string): string => `${workOrderNo} LOT당 수량`,
      task: '배포',
      /**
       * 배포 시 반영 사항 — 이름표 칸 다섯(이름 · 값). 풀어 쓴 규칙 문장은 칸 이름 옆 ⓘ 로 옮겼다(생산 창고 공장).
       * 되돌릴 수 없다는 말은 아래 바 한 곳에만 둔다(`remaining.releaseFinal`).
       */
      effects: {
        status: 'W/O 상태',
        statusValue: (count: number): string => `배포 ${String(count)}건`,
        lots: '생산 LOT',
        lotsValue: (count: number): string => `${String(count)}개 선발행`,
        lotsPending: '품목 기본 LOT 크기 설정 후 확인',
        materials: '출고 요청',
        materialsValue: '발행',
        picking: '피킹 지시',
        pickingValue: '투입 자재가 있을 때',
        pqc: '공정검사(PQC) 의뢰',
        pqcValue: '검사 공정일 때',
      },
      /**
       * 확인 항목 — 목록의 확인 칸과 상세의 줄이 같은 넷이다. 「확인 필요」는 배포를 막지 않는다(막는 것은 아래 바가 말한다).
       * 계획: 계획일이 지남 · 4M: ERP 입고 창고와 다름 · 자재: 재고 부족, 환산 비율 미입력, 조회 실패 · 단말기: 연결 없음, 조회 실패.
       */
      checks: {
        plan: '생산계획',
        assign: '4M 배정',
        material: '자재 소요량',
        terminal: '연결 단말기',
        columns: { plan: '계획', assign: '4M', material: '자재', terminal: '단말기' },
        ok: '이상 없음',
        warn: '확인 필요',
        none: '대상 없음',
        pending: '조회 중',
        failed: '조회 실패',
        planPast: '계획일 지남',
        erpWarehouseDiffers: 'ERP 입고 창고와 다름',
        materialKinds: (count: number): string => `${String(count)}종`,
        materialShort: (count: number): string => `부족 ${String(count)}종`,
        materialRate: (count: number): string => `환산 비율 입력 ${String(count)}종`,
        materialNone: '출고 요청할 자재 없음',
        terminalCount: (count: number): string => `${String(count)}대`,
        terminalNone: '연결된 단말기 없음',
        terminalUnknown: '공정 연결 정보 확인 필요',
        openTerminals: '단말 관리 열기',
        lotCount: (count: number): string => `${String(count)}개`,
        schedule: (start: string, end: string): string => `${start} ~ ${end}`,
      },
      release: '배포',
      failed: (workOrderNo: string, reason: string): string => `${workOrderNo}: ${reason}`,
      /**
       * 피처 003 생산 창고 공장(screens/W-02-01-release.md). 장 수는 배포 전에 세지 않는다(검토 14) —
       * 날짜만 보이고 장 수와 창고별 분할은 배포 결과에서 보인다.
       */
      productionWarehouse: {
        productionDate: '생산일',
        issueWorkDate: '자재 출고일',
        dates: (first: string, more: number): string =>
          more > 0 ? `${first} 외 ${String(more)}일` : first,
        /** 효과 한 줄 — 문장마다 마침표로 끝난다(두 문장을 이어 붙이지 않는다). */
        materialsLine: (dates: string): string =>
          `출고 요청 대기, 자재 출고일 ${dates}. 생산 창고별로 나눕니다. 장 수는 배포 결과에서 보입니다.`,
        /** 근무일 정책을 못 읽으면 틀린 날짜를 보이지 않는다(G2 11). */
        decidedAtRelease: '배포 때 정함',
        materialsUndetermined:
          '출고 요청 대기, 자재 출고일은 배포 때 정합니다. 생산 창고별로 나눕니다. 장 수는 배포 결과에서 보입니다.',
        pickingLine:
          '피킹 지시와 인계 작업 알림은 자재 출고일 00:00 에 나갑니다. 재고가 모자라면 배포는 되고 부족분이 출고 요청 현황에 보입니다.',
        materialsNow: (date: string): string => `출고 요청 바로 출고 (자재 출고일 ${date} 지남)`,
        pickingNow: '피킹 지시와 인계 작업 알림(바로)',
        /** 반영 사항 칸의 짧은 값 — 위 문장들은 칸 이름 옆 ⓘ 가 그대로 보인다. */
        cells: {
          picking: '피킹 지시와 인계 알림',
          materialsAt: (dates: string): string => `자재 출고일 ${dates}`,
          materialsNow: '바로 출고',
          materialsUndetermined: '자재 출고일은 배포 때 정함',
          pickingAt: '자재 출고일 00:00',
          pickingNow: '바로',
        },
        blockedTitle: '배포하지 못했습니다. 출고 요청에 필요한 기준정보가 빠졌습니다',
        blocks: {
          PRODUCTION_WAREHOUSE_MISSING: '이 공장에 사용 중인 생산창고 유형 창고가 없습니다.',
          PRODUCTION_FLOOR_LOCATION_MISSING: '생산 라인에 생산 현장 위치가 없습니다.',
        } as Record<string, string>,
        blockLinks: {
          PRODUCTION_WAREHOUSE_MISSING: '창고·위치에서 창고 유형 지정',
          PRODUCTION_FLOOR_LOCATION_MISSING: '4M 자원배정에서 설정',
        } as Record<string, string>,
        /*
         * 배포 결과의 자재 준비 안내(사용자 결정 2026-12-09 · 서버 `materialReadiness`). 배포는 소요 전량으로 출고 요청을
         * 만들고, 생산 창고에 모자란 양은 자동 보충이 생산일 3근무일 전부터 자재 창고에 요청한다. 준비 기한 = 생산일 2근무일 전.
         */
        readiness: {
          title: '배포 완료 / 자재 준비 상태',
          summary: {
            toReplenish: (count: number): string =>
              `생산 창고에 채울 자재 ${String(count)}종. 생산일 3근무일 전부터 자동 보충이 자재 창고에 요청합니다.`,
            unavailable: (count: number): string =>
              `자재 창고에도 없는 자재 ${String(count)}종. 입고가 필요합니다.`,
            semiFinishedPending: (count: number): string =>
              `아직 생산 전인 반제품 ${String(count)}종. 앞 공정에서 만들면 투입 스캔으로 받습니다.`,
          },
          passed: (count: number): string =>
            `자재 준비 기한(생산일 2근무일 전)이 지난 W/O ${String(count)}건. 자동 보충 설정의 [지금 실행]으로 바로 요청하세요.`,
          showDetail: '자세히',
          hideDetail: '접기',
          tableLabel: '자재 준비 상태 자세히',
          columns: {
            workOrder: 'W/O',
            kind: '구분',
            itemCode: '품목코드',
            itemName: '품목명',
            qty: '수량',
            readyBy: '준비 기한',
          },
          kinds: {
            toReplenish: '채울 자재',
            unavailable: '자재 창고에도 없음',
            semiFinishedPending: '생산 전 반제품',
          },
          passedChip: (day: string): string => `${day} 지남`,
          openShortage: '부족 있는 출고 요청 보기',
        },
      },
    },
    done: {
      heading: '처리 결과',
      success: (orderNo: string, count: number): string =>
        `${orderNo}의 W/O ${String(count)}건을 배포했습니다`,
      statusLine: (workOrderNo: string, operation: string, status: string): string =>
        `${workOrderNo} ${operation}: ${status}`,
      /** 작업함으로 돌아가는 버튼. 부르는 쪽이 「으로/로」를 붙인다(C-5). */
      toWorklist: '작업계획 목록',
      nextOrder: '다음 ERP W/O',
      alreadyReleased: '이 ERP W/O의 W/O는 모두 배포되었습니다',
    },
  },
} as const;
