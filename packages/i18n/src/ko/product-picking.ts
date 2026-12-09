/**
 * M-04-01 제품 피킹 — 오늘 출하 지시서의 LOT 을 통째로 집는다(피처 010).
 *
 * LOT 을 스캔하면 수량을 묻지 않고 공장 안 그 LOT 전부를 피킹한다. 라인 피킹 합이 목표보다
 * 작을 때만 받아 초과는 마지막 LOT 에서만 생긴다. 출하 완료는 POP 에서만 한다 — 이 화면은
 * 「지시서 코드 보기」로 POP 에 비출 QR 을 띄운다.
 *
 * LOT 상태와 검사 판정을 캐시하지 않는다. 그래서 연결이 있어야만 선다.
 */
export const productPicking = {
  title: '제품 피킹',
  offline: {
    title: '오프라인이라 피킹할 수 없습니다',
    description: 'LOT 상태와 검사 판정을 확인할 수 없습니다',
    retry: '다시 시도',
  },
  requests: {
    legend: '오늘 출하 지시서',
    loading: '오늘 출하 지시서를 불러오는 중입니다',
    loadFailed: '오늘 출하 지시서를 확인할 수 없습니다',
    /* 고르던 지시서가 목록에서 빠졌다. 말없이 나가면 무슨 일이 있었는지 알 수 없다. */
    dropped: '선택한 지시서가 오늘 출하 지시서에서 빠졌습니다',
    none: '오늘 이 기기에서 피킹할 출하 지시서가 없습니다',
    /** 피처 012 — 범위가 좁아져 「왜 안 보이지」가 생기므로 빈 문구와 목록 끝에 범위를 적는다(시안 ⑨). */
    scopeHidden: '출하 완료된 지시서와, 이 기기 공장 창고 라인이 없는 지시서는 보이지 않습니다',
    /** 카드의 라인 줄 — 이 기기가 피킹할 줄만, 창고 이름을 붙인다(FR-010). */
    lineSummaryAt: (
      lineNo: number,
      item: string,
      warehouse: string,
      picked: string,
      target: string,
    ) => `${String(lineNo)}. ${item} ${warehouse} 피킹 ${picked} / 목표 ${target}`,
    otherPlantLines: (count: number) => `다른 공장 창고 라인 ${String(count)}`,
    otherWarehouseLines: (count: number) => `이 기기 창고 밖 라인 ${String(count)}`,
    /* 출하 완료된 지시서는 목록에 세우지 않는다 — 더 집을 일이 없다. */
    completedHidden: '출하 완료된 지시서는 목록에서 빠집니다',
    noSalesOrder: '수주 없음',
    salesOrder: (salesOrderNo: string) => `수주 ${salesOrderNo}`,
    shipDate: (date: string) => `출하 예정 ${date}`,
    lineSummary: (lineNo: number, item: string, picked: string, target: string) =>
      `${String(lineNo)}. ${item} 피킹 ${picked} / 목표 ${target}`,
    pickingLots: (count: number) => `피킹 중, LOT ${String(count)}`,
    notStarted: '피킹 전',
  },
  request: {
    customer: '고객',
    shipTo: '납품처',
    salesOrder: '수주',
    shipDate: '출하 예정',
    change: '다른 지시서 선택',
    showCode: '지시서 코드 보기',
    /** 피처 012 — 지시서는 사업부에 속한다. 사업부가 없는 공장의 옛 지시서는 이 배지(빈 곳 ⑨). */
    noBusinessUnit: '사업부 미지정',
  },
  /** 피처 012 — 줄 출고 창고와 이 기기 범위(FR-010·011·027). */
  warehouse: {
    tag: (warehouse: string, plant: string) => `${warehouse} (${plant})`,
    /** 배포 전 만든 옛 줄 — 지시서 공장의 불량창고 외 모든 창고에서 받는다. */
    unassigned: '창고 미지정',
    OTHER_PLANT: (warehouse: string) =>
      `다른 공장 창고(${warehouse}), 이 기기에서 피킹하지 않습니다`,
    OTHER_WAREHOUSE: (warehouse: string) =>
      `이 기기 창고 밖(${warehouse}), 이 기기에서 피킹하지 않습니다`,
    /** 이 기기 줄이 다 찼고 다른 공장 · 창고 줄이 남았을 때(시안 ⑦). */
    terminalDone: '이 기기 몫은 끝났습니다',
    terminalDoneDetail: (businessUnit: string) =>
      `출하 완료는 ${businessUnit}의 아무 POP 「출하 완료」에서 합니다`,
    terminalDoneDetailNoUnit: '출하 완료는 POP 「출하 완료」에서 합니다',
  },
  line: {
    title: (lineNo: number, itemCode: string) => `라인 ${String(lineNo)}, ${itemCode}`,
    inspection: '출하검사 대상',
    noInspection: '출하검사 없음',
    reached: '목표 채움',
    target: '목표',
    picked: '피킹',
    remaining: '남음',
    over: '초과',
    noLots: '아직 피킹한 LOT 이 없습니다. LOT 라벨을 스캔해 주세요',
    itemFailed: '품목을 확인할 수 없습니다',
    /* 자유 텍스트라 해석하지 않는다. 사람이 읽고 집는다. */
    customerRequirement: '고객 LOT 요구',
    minimumShelfLife: (days: number) => `잔여 유효기간 요구 ${String(days)}일 이상`,
  },
  lot: {
    qty: (qty: string, uom: string) => `${qty} ${uom}`,
    portion: (warehouse: string, location: string | null) =>
      location === null ? warehouse : `${warehouse}, ${location}`,
    /* 적치 대기 자리(PUTAWAY_STAGING) 몫 — 아직 선반에 놓지 않은 재고다. */
    staging: '적치 대기',
    /* 판정을 정한 결과 — 불합격 줄에서 「어느 결과로 불합격인가」를 보인다. */
    oqcResult: (round: number, at: string) => `OQC 결과 ${String(round)}, ${at}`,
    replace: '교체',
    replaced: '교체됨',
    replacedDetail: (nonconformanceNo: string | null, worker: string, at: string) =>
      nonconformanceNo === null
        ? `불량, ${worker} ${at}`
        : `불량, 부적합 ${nonconformanceNo}, ${worker} ${at}`,
    /** 피킹 빼기(omf-all-around#403) — 불합격이 아닌 피킹 LOT 에 선다. */
    unpick: '피킹 취소',
    unpicked: '피킹 취소됨',
    unpickedDetail: (reason: string, worker: string, at: string) =>
      worker === '' ? `${reason}, ${at}` : `${reason}, ${worker} ${at}`,
  },
  /** LOT OQC 판정 6종(FR-007). 보류는 막기만 하고 [교체]가 없다. */
  oqc: {
    NOT_INSPECTED: '미검사',
    ACCEPTED: '합격',
    REJECTED: '불합격',
    HELD: '보류',
    NOT_REQUIRED: '검사 불필요',
    SKIPPED: '검사 생략',
  },
  scan: {
    label: '제품 LOT 스캔',
    hint: 'LOT 라벨을 스캔하면 그 창고의 라인으로 피킹합니다',
    placeholder: '제품 LOT QR을 스캔해 주세요',
    manualLabel: '직접 입력',
    manualSubmit: '피킹',
    pending: (lotNo: string) => `${lotNo} 피킹 중입니다`,
  },
  picked: {
    title: (lotNo: string, qty: string, uom: string) => `${lotNo} ${qty} ${uom} 를 피킹했습니다`,
    reached: (lineNo: number, target: string) =>
      `라인 ${String(lineNo)} 목표 ${target} 을 채웠습니다`,
    reachedOver: (lineNo: number, target: string, over: string) =>
      `라인 ${String(lineNo)} 목표 ${target} 을 채웠습니다, 초과 ${over}`,
    remaining: (lineNo: number, left: string) => `라인 ${String(lineNo)} 남음 ${left}`,
    /** 두 창고에 걸친 LOT — 줄 창고 몫만 집었다(피처 012 Edge · `otherWarehouseQty`). */
    lineWarehouseOnly: (lineNo: number, warehouse: string) =>
      `라인 ${String(lineNo)}, ${warehouse} 몫만 피킹했습니다`,
    otherWarehouseLeft: (qty: string, uom: string) => `다른 창고에 ${qty} ${uom} 남음`,
  },
  /** 거절은 서버 409 `code` 로 가른다. 실제로는 한 번에 하나만 뜬다. */
  rejected: {
    notPicked: '피킹하지 않았습니다',
    LOT_TARGET_REACHED: '목표 수량을 채웠습니다',
    targetReachedDetail: (lineNo: number, target: string, picked: string) =>
      `라인 ${String(lineNo)} 은 목표 ${target} 에 피킹 ${picked} 입니다. LOT 을 더 받지 않습니다`,
    LOT_ALREADY_RESERVED: '다른 작업에 잡힌 LOT 입니다',
    reservedDetail: '다른 출하 지시서나 출고에 예약된 몫이 있어 통째로 피킹할 수 없습니다',
    LOT_ALREADY_PICKED: '이미 이 지시서에 피킹한 LOT 입니다',
    NO_LINE_FOR_ITEM: '이 지시서에 이 품목 라인이 없습니다',
    /** 피처 012 — 줄 창고에 없는 LOT(409 `LOT_NOT_IN_LINE_WAREHOUSE`). */
    LOT_NOT_IN_LINE_WAREHOUSE: '이 지시서의 출고 창고에 없는 LOT 입니다',
    lotWarehouses: (names: string) => `LOT 이 있는 창고: ${names}`,
    lotWarehouse: (warehouse: string, plant: string) => `${warehouse}(${plant})`,
    /** 줄 창고가 비활성이거나 다른 사업부로 옮겨짐(409 `LINE_WAREHOUSE_UNAVAILABLE`). */
    LINE_WAREHOUSE_UNAVAILABLE: '출고 창고를 쓸 수 없습니다',
    lineWarehouseUnavailableDetail:
      '지시서를 취소하고 다시 만들어야 합니다. 출하 관리자에게 알려 주세요',
    /** 그 품목 줄이 다른 공장 · 창고 줄뿐 — 이 기기에서 보내지 않는다. */
    outOfScope: '이 기기에서 피킹할 이 품목 라인이 없습니다',
    outOfScopeDetail: '이 품목은 다른 공장이나 다른 창고의 라인입니다',
    /** 피처 013(시안 M0401) — 원래 · 새 LOT 모두 해당. */
    LOT_SPLIT_UNCONFIRMED: '분리 확인 전인 LOT 입니다',
    /** 피처 016(시안 2판 ⑤) — 공정 반제품 LOT(409 `SEMI_FINISHED_LOT`). */
    SEMI_FINISHED_LOT: '반제품 LOT 은 출하할 수 없습니다',
    splitUnconfirmedDetail:
      'POP 에서 나눈 뒤 PDA 「LOT 분리 확인」을 하지 않았습니다. 두 라벨을 스캔해 확인한 뒤 다시 스캔해 주세요',
    notFound: '이 공장의 LOT 이 아닙니다',
    notFoundDetail: '번호를 확인하고 다시 스캔해 주세요',
    failed: '피킹을 기록하지 못했습니다',
    failedDetail: '연결을 확인하고 같은 LOT 을 다시 스캔해 주세요',
    /** 전송 실패 띠의 단추 — 실패한 그 LOT 을 같은 멱등 키로 다시 보낸다(시안 ⑩). */
    retry: '다시 시도',
  },
  replace: {
    confirmTitle: (lotNo: string) => `${lotNo} 을 교체할까요?`,
    effectPicked: (qty: string, uom: string, lineNo: number, before: string, after: string) =>
      `피킹에서 ${qty} ${uom} 가 빠집니다(라인 ${String(lineNo)} 피킹 ${before} → ${after})`,
    effectDefect: 'LOT 이 불량 상태가 되고 부적합 1건이 생깁니다',
    effectReceive: (lineNo: number, qty: string, uom: string) =>
      `라인 ${String(lineNo)} 이 ${qty} ${uom} 를 다시 받습니다`,
    irreversible: '되돌릴 수 없습니다',
    cancel: '취소',
    proceed: '교체',
    done: (lotNo: string) => `${lotNo} 을 교체했습니다`,
    nonconformance: (no: string) => `부적합 ${no} 이 생겼습니다`,
    receiveMore: (lineNo: number, qty: string, uom: string) =>
      `라인 ${String(lineNo)} 이 ${qty} ${uom} 를 더 받습니다. 다른 LOT 을 스캔해 주세요`,
    notRejected: '교체하지 않았습니다',
    notRejectedDetail:
      '교체 전에 이 LOT 의 재검 합격이 들어와 교체할 필요가 없습니다. LOT 은 피킹된 채 남습니다',
    failed: '교체하지 못했습니다. 연결을 확인하고 다시 눌러 주세요',
  },
  /** 피킹 빼기(omf-all-around#403) — 예약만 풀고 LOT 상태는 그대로다. 사유는 「잘못 스캔」이 미리 골라져 있다. */
  unpick: {
    confirmTitle: (lotNo: string) => `${lotNo} 피킹을 취소할까요?`,
    effectPicked: (qty: string, uom: string, lineNo: number, before: string, after: string) =>
      `피킹에서 ${qty} ${uom} 가 빠집니다(라인 ${String(lineNo)} 피킹 ${before} → ${after})`,
    effectStock: 'LOT 상태는 그대로이고 재고로 돌아갑니다',
    effectReceive: (lineNo: number, qty: string, uom: string) =>
      `라인 ${String(lineNo)} 이 ${qty} ${uom} 를 다시 받습니다`,
    reasonLabel: '취소 사유',
    reasons: {
      WRONG_SCAN: '잘못 스캔',
      FIFO_VIOLATION: '선입선출 어김',
      CUSTOMER_LOT_MISMATCH: '고객 지정 LOT 아님',
      OTHER: '기타',
    },
    otherLabel: '기타 사유, 200자 이하',
    otherRequired: '기타 사유를 입력해 주세요',
    tooLong: '200자까지 입력할 수 있습니다',
    /* [취소]와 [피킹 취소]가 나란하면 헷갈린다 - 입하 마감의 [닫기 | 마감 취소]와 같은 꼴. */
    cancel: '닫기',
    proceed: '피킹 취소',
    done: (lotNo: string) => `${lotNo} 피킹을 취소했습니다`,
    receiveMore: (lineNo: number, qty: string, uom: string) =>
      `라인 ${String(lineNo)} 이 ${qty} ${uom} 를 더 받습니다. 다른 LOT 을 스캔해 주세요`,
    refused: '피킹을 취소하지 않았습니다',
    failed: '피킹을 취소하지 못했습니다. 연결을 확인하고 다시 눌러 주세요',
  },
  /** 출하 관리 코드(FR-020) — LOT 마다 하나, 선택, 100자 이하, 중복·형식 검사 없음. */
  code: {
    label: '출하 관리 코드(선택)',
    labelLimit: '출하 관리 코드(선택), 100자 이하',
    empty: '없음',
    edit: (lotNo: string) => `${lotNo} 출하 관리 코드 수정`,
    count: (length: number) => `${String(length)}/100`,
    tooLong: '100자까지 입력할 수 있습니다',
    cancel: '취소',
    save: '저장',
    failed: '코드를 저장하지 못했습니다. 다시 스캔하거나 입력해 주세요',
  },
  /**
   * 방금 찍은 결과 칸(사용자 지시 2026-11-20 — 입하 등록 시안 A 를 제품 피킹에도). 한 칸이 결과마다 바뀐다:
   * 피킹됨 초록 · 이미 피킹함 회색(보내지 않고 몇 번 라인인지) · 피킹 안 됨 빨강.
   */
  result: {
    picked: '피킹됨',
    reached: '목표 채움',
    duplicate: '이미 피킹한 LOT입니다',
    duplicateRow: (lineNo: number) => `피킹 라인 No ${String(lineNo)}에 있습니다`,
    rejected: '피킹 안 됨',
    replaced: '교체됨',
    replaceRefused: '교체 안 됨',
    unpicked: '피킹 취소됨',
    unpickRefused: '피킹 취소 안 됨',
  },
  /** 피킹 라인 표 — 라인 한 줄씩, 줄을 누르면 그 라인 시트. */
  tally: {
    title: '피킹 라인',
    total: (count: number) => `${String(count)}개`,
    columns: { no: 'No', item: '품목', lots: 'LOT', qty: '피킹 / 목표' },
    open: (itemCode: string, itemName: string) => `${itemCode} ${itemName} 라인 열기`,
    rejected: (count: number) => `불합격 ${String(count)}`,
  },
  /** 라인 시트 — 이름표 칸과 그 라인의 LOT. 교체 · 출하 관리 코드는 여기에만 둔다. */
  sheet: {
    title: '피킹 라인',
    fields: {
      itemCode: '품목코드',
      itemName: '품목명',
      warehouse: '출고 창고',
      picked: '피킹',
      inspection: '출하검사',
      requirement: '고객 LOT 요구',
      shelfLife: '잔여 유효기간',
    },
    pickedOfTarget: (picked: string, target: string, uom: string) =>
      `${picked} / 목표 ${target} ${uom}`,
    over: (over: string) => `초과 ${over}`,
    inspection: '대상',
    noInspection: '없음',
    shelfLife: (days: number) => `${String(days)}일 이상`,
    lots: '피킹한 LOT',
  },
  /** 「지시서 코드 보기」 — POP 「출하 완료」 화면의 스캐너에 비출 QR. */
  qr: {
    title: '지시서 코드',
    label: (no: string) => `출하 지시서 ${no} QR`,
    guide: 'POP 「출하 완료」 화면의 스캐너에 비춰 주세요',
    guideDetail: '출하 완료는 POP 에서만 합니다',
    blockedTitle: '아직 완료할 수 없습니다',
    close: '닫기',
  },
  /** 막는 이유(completionBlockers). 수주 라인 취소는 푸는 길이 없어 문의만 안내한다(FR-028b). */
  blocker: {
    PICKING_SHORT: (lineNo: number) => `라인 ${String(lineNo)} 피킹이 목표 수량에 못 미칩니다`,
    NOT_INSPECTED: (lotNo: string) => `미검사 LOT ${lotNo}`,
    REJECTED: (lotNo: string) => `불합격 LOT ${lotNo}`,
    HELD: (lotNo: string) => `보류 LOT ${lotNo}`,
    SALES_ORDER_LINE_CANCELLED: (lineNo: number) =>
      `라인 ${String(lineNo)} 수주 라인이 취소되었습니다. 담당자에게 문의해 주세요`,
    ALREADY_COMPLETED: '이미 출하 완료된 지시서입니다',
  },
} as const;
