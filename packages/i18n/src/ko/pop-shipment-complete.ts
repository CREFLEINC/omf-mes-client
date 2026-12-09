/**
 * P-04-07 출하 완료(POP · 피처 010 · omf-all-around#305).
 *
 * 출하 지시서 코드(PDA 화면 QR · 인쇄 QR)를 스캔하거나 [지시서 검색]으로 고르면 확인 화면이 열리고, [출하 완료] 한 번으로
 * 출하가 끝난다. ⛔ ERP 송신 여부는 이 화면 어디에도 말하지 않는다(사용자 결정 2026-11-18).
 * 문구는 현장 단말용으로 짧게, 할 일을 먼저 쓴다. 가운뎃점으로 항목을 잇지 않는다(C-13).
 */
export const popShipmentComplete = {
  /** 메뉴 이름(`pop-screen-catalog.ts`)과 같은 말이다. */
  title: '출하 완료',

  scan: {
    /* 칸 위 이름 — 칸 안 흐린 안내는 두지 않는다(POP 공통 · 사용자 지시 2026-11-19). */
    label: '출하 지시서 조회',
    /** [직접 입력] 창에 넣을 값의 이름 — 창 칸 안내가 「출하 지시서 번호를 입력하세요」다. */
    manualLabel: '출하 지시서 번호',
    search: '지시서 검색',
    /* 아직 아무 지시서도 열지 않았을 때 — 빈 화면 대신 할 일을 말한다. */
    idleTitle: '출하 지시서 QR 을 스캔하세요',
    idleHint: 'QR 이 없으면 「지시서 검색」으로 찾습니다.',
    looking: '지시서를 여는 중입니다.',
    notCode: (value: string): string =>
      `출하 지시서 코드가 아닙니다. 읽은 값: ${value}. LOT 라벨이 아니라 지시서 QR 을 스캔하세요.`,
    notFound: (value: string): string => `찾을 수 없는 출하 지시서입니다. 읽은 값: ${value}`,
    failed: '지시서를 열지 못했습니다. 연결을 확인한 뒤 다시 스캔하세요.',
    /* [직접 입력] — 손으로 친 지시서 번호(SR-…)만으로도 연다. 못 찾으면 친 값을 그대로 보인다(둘러보기 W-2). */
    directNotFound: (value: string): string =>
      `찾을 수 없는 출하 지시서입니다. 입력한 값: ${value}. 지시서 번호(SR-…)를 확인하세요.`,
    /* 새 코드가 열리지 않았을 때 — 아래 확인 화면은 앞서 연 지시서다(둘러보기 W-3). */
    previousStill: (requestNo: string): string => `아래 화면은 앞서 연 지시서 ${requestNo} 입니다.`,
  },

  head: {
    request: '출하 지시서',
    customer: '고객',
    shipTo: '납품처',
    salesOrder: '수주',
    noSalesOrder: '없음(수주 없이 작성)',
    /** 머리 띠 상태 칸 이름 — 값은 출하 가능 · 출하 불가 칩. */
    status: '출하 여부',
    ready: '출하 가능',
    blocked: '출하 불가',
    /** 「이름 (코드)」(C-10). */
    named: (name: string, code: string): string => `${name} (${code})`,
    /* 머리 카드 합계(시안 「출하 지시서 상세 화면 UI 개선 안」 2026-11-20). */
    /** 정보 띠(공통 `PuBand`)의 이름. */
    band: '출하 지시서 정보',
    /** 값이 없는 칸(재고가 빠질 창고가 아직 없을 때). */
    none: '-',
  },

  blockers: {
    heading: '출하할 수 없습니다',
    PICKING_SHORT: {
      title: '피킹량이 부족합니다',
      hint: 'PDA 제품 피킹에서 출하 LOT을 확인해 주세요.',
    },
    /*
     * 라인을 짚지 않은 피킹 부족 — 서버가 «낼 피킹 LOT 이 하나도 없을 때» 내는 이유다(라인 수량은 다 찼어도 난다).
     * 「수량이 부족합니다」로 쓰면 지시 20 / 피킹 20 화면과 어긋나 보여 실제 까닭대로 쓴다.
     */
    noPickedLot: {
      title: '피킹된 출하 LOT이 없습니다',
      hint: 'PDA 제품 피킹에서 출하 LOT을 확인해 주세요.',
    },
    NOT_INSPECTED: {
      title: '검사하지 않은 LOT 이 있습니다',
      hint: 'OQC 출하검사 화면에서 결과를 기록하세요.',
    },
    REJECTED: {
      title: '불합격 LOT 이 있습니다',
      hint: 'PDA 에서 [교체]하거나 재검 결과를 넣으세요.',
    },
    HELD: {
      title: '보류 LOT 이 있습니다',
      hint: 'OQC 출하검사에서 판정을 마치세요.',
    },
    SALES_ORDER_LINE_CANCELLED: {
      title: 'ERP 에서 취소된 수주 라인이 있습니다',
      hint: '담당자에게 문의하세요.',
    },
    /** 라인 막힘의 대상 한 줄 — 「라인 2 FG-B200, 피킹량 0 EA / 지시량 50 EA」. */
    line: (lineNo: number, itemCode: string, picked: string, target: string): string =>
      `라인 ${String(lineNo)} ${itemCode}, 피킹량 ${picked} / 지시량 ${target}`,
    lineOnly: (lineNo: number): string => `라인 ${String(lineNo)}`,
  },

  lines: {
    heading: '출하 품목',
    caption: '출하 품목별 지시량과 피킹량',
    columns: {
      lineNo: '라인',
      item: '품목',
      target: '지시량',
      picked: '피킹량',
      over: '초과량',
      lotCount: 'LOT 수',
    },
    /** 피킹량이 지시량과 같을 때 체크 표시의 이름(화면 읽기용). */
    matched: '지시량과 같음',
  },

  warehouses: {
    heading: '재고가 빠질 창고',
    /** 두 창고 이상에 몫이 있는 LOT — 창고마다 LOT 수를 세면 그 LOT 이 양쪽에 들어간다(시안 ③). */
    splitLot: (lotNo: string): string => `${lotNo} 는 두 창고에 나뉘어 있어 양쪽에 모두 셉니다.`,
  },

  lots: {
    title: '피킹 LOT',
    caption: '피킹 LOT 과 OQC 판정',
    empty: '피킹된 LOT이 없습니다.',
    columns: {
      lotNo: 'LOT 번호',
      qty: '수량',
      /** 관리웹 출하 일정(shipment-schedule)의 같은 열 이름. */
      oqc: 'OQC 판정',
      managementCode: '출하 관리 코드',
    },
    /* LOT 번호 아래 창고별 몫 — 「창고 | 120 (적치 대기 120 EA)」(시안 2026-11-20). */
    /** 출하 관리 코드가 없는 칸. */
    none: '-',
    /* 교체로 빠진 LOT — 확인 화면에서 출하에 들지 않는다는 것을 한 줄로 알린다. */
    replaced: (count: number, lots: string): string =>
      `교체로 빠진 LOT ${String(count)}: ${lots}. 출하에 들지 않습니다.`,
    replacedLot: (lotNo: string, judgment: string | null): string =>
      judgment === null ? lotNo : `${lotNo}(${judgment})`,
    oqc: {
      NOT_REQUIRED: '검사 불필요',
      SKIPPED: '검사 생략',
      NOT_INSPECTED: '미검사',
      ACCEPTED: '합격',
      REJECTED: '불합격',
      HELD: '보류',
    },
  },

  result: {
    title: '출하를 완료했습니다',
    shipmentNo: '출하번호',
    request: '출하 지시서',
    completedAt: '완료 시각',
    worker: '작업자',
    /** 완료한 POP 단말과 작업자(시안 ⑥⑦ 「단말 · 작업자」 — C-13 으로 쉼표). */
    completedBy: '단말과 작업자',
    who: (terminalCode: string, workerName: string, workerNo: string): string =>
      `${terminalCode}, ${workerName} (${workerNo})`,
    qty: '출하량',
    qtyValue: (qty: string, lineCount: number, lotCount: number, over: string | null): string =>
      `${qty}, 라인 ${String(lineCount)}, LOT ${String(lotCount)}${over === null ? '' : ` (초과량 ${over} 포함)`}`,
    warehouses: '재고 차감',
    warehouseValue: (name: string, qty: string): string => `${name} ${qty}`,
  },

  already: {
    title: '이미 출하 완료된 지시서입니다',
    heading: '완료된 출하',
    shipmentNo: '출하번호',
    request: '출하 지시서',
    completedAt: '완료',
  },

  search: {
    title: '출하 지시서 검색',
    close: '닫기',
    queryLabel: '검색어',
    /** 찾기 칸 위 이름 — 넣을 값(칸 안 흐린 안내는 없고, 글자판 창 칸 안내가 「… 을/를 입력하세요」다). */
    queryHeading: '지시서 번호, 고객명, 품목명 또는 코드',
    /** 켜면 막는 이유가 없는 지시서만(서버 `completionReadyOnly`), 끄면 출하가 남은 지시서 전부. */
    readyOnly: '출하 가능만 표시',
    caption: '출하 지시서 목록',
    select: (requestNo: string): string => `지시서 ${requestNo} 조회`,
    ready: '출하 가능',
    blocked: '출하 불가',
    shipDate: '출하일',
    customer: '고객',
    items: '품목',
    itemsValue: (code: string, name: string, more: number): string =>
      more > 0 ? `${code} ${name} 외 ${String(more)}` : `${code} ${name}`,
    summary: '내용',
    summaryValue: (lineCount: number, lotCount: number, picked: string, target: string): string =>
      `라인 ${String(lineCount)}, LOT ${String(lotCount)}, 피킹량 ${picked} / 지시량 ${target}`,
    blockedWhy: '출하 불가 사유',
    /** 라인을 짚지 않은 피킹 부족(낼 피킹 LOT 없음) — 확인 화면 `blockers.noPickedLot` 과 같은 뜻. */
    noPickedLot: '피킹된 출하 LOT 없음',
    blockerCount: {
      PICKING_SHORT: (count: number): string => `피킹량 부족 ${String(count)}라인`,
      NOT_INSPECTED: (count: number): string => `미검사 LOT ${String(count)}`,
      REJECTED: (count: number): string => `불합격 LOT ${String(count)}`,
      HELD: (count: number): string => `보류 LOT ${String(count)}`,
      SALES_ORDER_LINE_CANCELLED: (count: number): string => `수주 라인 취소 ${String(count)}`,
    },
    loading: '지시서 목록을 불러오는 중입니다.',
    empty: '조건에 맞는 출하 지시서가 없습니다.',
    emptyHintFiltered: '검색어를 변경하거나 필터를 해제해 주세요.',
    emptyHint: '검색어를 변경해 주세요.',
    failed: '지시서 목록을 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.',
    retry: '다시 시도',
    pageNav: '지시서 목록 쪽 이동',
  },

  bar: {
    label: '출하 완료 작업',
    complete: '출하 완료',
    completing: '완료하는 중…',
  },

  /** 피처 012 — 사업부 범위 · 줄 출고 창고 · 창고별 출고 전표(시안 P0407-After). */
  bu012: {
    businessUnit: '사업부',
    noBusinessUnit: '사업부 미지정',
    warehouseColumn: '출고 창고',
    warehouseUnassigned: '창고 미지정',
    warehouse: (warehouse: string, plant: string): string => `${warehouse} (${plant})`,
    /** 「재고가 빠질 창고」 칩의 공장과 라인(시안 「1공장, 라인 1, 3」). */
    warehouseLines: (plant: string, lines: string): string => `${plant}, 라인 ${lines}`,
    /** 403 BUSINESS_UNIT_MISMATCH — 지시서 내용 · 상대 사업부 이름은 보이지 않는다(US3-1). */
    otherBusinessUnit: '다른 사업부의 출하 지시서입니다',
    otherBusinessUnitDetail:
      '이 POP 사업부의 지시서가 아닙니다. 지시서 사업부의 POP 에서 완료하세요.',
    /** 피킹 부족 라인에 창고를 붙인다(US3-3). */
    pickingShortLine: (
      lineNo: number,
      itemCode: string,
      warehouse: string,
      picked: string,
      target: string,
    ): string =>
      `라인 ${String(lineNo)}(${warehouse}) ${itemCode}, 피킹량 ${picked} / 지시량 ${target}`,
    pickingShortHint:
      '그 창고 공장의 PDA 제품 피킹에서 그 창고의 출하 LOT을 확인해 주세요. 부분 완료는 없습니다.',
    goodsIssues: '창고별 출고 전표',
    goodsIssue: (no: string, warehouse: string, plant: string): string =>
      `${no} ${warehouse} (${plant})`,
  },
  failure: {
    /* 409 ALREADY_COMPLETED 인데 다시 읽어도 완료되지 않은 지시서(검증 1회차 F-3) — 아무 말 없이 두지 않는다. */
    alreadyNotDone:
      '서버가 「이미 출하 완료」로 거절했지만 이 지시서는 아직 완료되지 않았습니다. 화면 위 [새로고침]을 누르고, 그래도 안 되면 담당자에게 알리세요.',
    /* 서버 문구를 함께 보인다 — 작업자가 담당자에게 그대로 전할 수 있게. */
    withMessage: (base: string, message: string): string => `${base} (서버: ${message})`,
    blocked: '출하 불가 사유가 새로 생겼습니다. 사유를 확인하세요.',
    changed: '그사이 지시서가 바뀌었습니다. 화면 위 [새로고침]을 누른 뒤 완료하세요.',
    network: '연결이 끊겨 완료하지 못했습니다. 연결을 확인한 뒤 다시 누르세요.',
    other: '출하를 완료하지 못했습니다. 화면 위 [새로고침]을 누른 뒤 다시 시도하세요.',
  },
};
