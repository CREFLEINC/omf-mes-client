export const popShipmentComplete = {
  title: '출하 완료',

  scan: {
    label: '출하 요청서 조회',
    manualLabel: '출하 요청서 번호',
    search: '요청서 검색',
    idleTitle: '출하 요청서 QR을 스캔해 주세요',
    idleHint: 'QR이 없으면 요청서 검색으로 찾아 주세요.',
    looking: '요청서를 불러오는 중입니다.',
    notCode: (value: string): string =>
      `출하 요청서 QR이 아닙니다(스캔 값: ${value}). LOT 라벨이 아닌 요청서 QR을 스캔해 주세요.`,
    notFound: (value: string): string => `출하 요청서를 찾을 수 없습니다(스캔 값: ${value}).`,
    failed: '요청서를 불러오지 못했습니다. 연결을 확인한 뒤 다시 스캔해 주세요.',
    directNotFound: (value: string): string =>
      `출하 요청서를 찾을 수 없습니다(입력 값: ${value}). 요청서 번호(SR-…)를 확인해 주세요.`,
    previousStill: (requestNo: string): string =>
      `아래는 이전에 조회한 요청서(${requestNo})입니다.`,
  },

  head: {
    request: '출하 요청서',
    customer: '고객',
    shipTo: '납품처',
    salesOrder: '수주',
    noSalesOrder: '없음(수주 없이 작성)',
    status: '출하 여부',
    ready: '출하 가능',
    blocked: '출하 불가',
    named: (name: string, code: string): string => `${name} (${code})`,
    band: '출하 요청서 정보',
    none: '-',
  },

  blockers: {
    heading: '출하할 수 없습니다',
    PICKING_SHORT: {
      title: '피킹 수량이 부족합니다',
      hint: 'PDA 제품 피킹에서 출하 LOT을 확인해 주세요.',
    },
    noPickedLot: {
      title: '피킹된 출하 LOT이 없습니다',
      hint: 'PDA 제품 피킹에서 출하 LOT을 확인해 주세요.',
    },
    NOT_INSPECTED: {
      title: '검사하지 않은 LOT이 있습니다',
      hint: 'OQC 출하검사 화면에서 결과를 등록해 주세요.',
    },
    REJECTED: {
      title: '불합격 LOT이 있습니다',
      hint: 'PDA에서 LOT을 교체하거나 재검사 결과를 등록해 주세요.',
    },
    HELD: {
      title: '보류 LOT이 있습니다',
      hint: 'OQC 출하검사에서 판정을 완료해 주세요.',
    },
    LOT_ON_HOLD: {
      title: '품질 보류 LOT이 있습니다',
      hint: '품질팀의 보류 해제를 기다리거나, PDA에서 피킹을 취소해 주세요.',
    },
    SALES_ORDER_LINE_CANCELLED: {
      title: 'ERP 에서 취소된 수주 라인이 있습니다',
      hint: '담당자에게 문의하세요.',
    },
    line: (lineNo: number, itemCode: string, picked: string, target: string): string =>
      `라인 ${String(lineNo)} ${itemCode}, 피킹 수량 ${picked} / 요청 수량 ${target}`,
    lineOnly: (lineNo: number): string => `라인 ${String(lineNo)}`,
  },

  lines: {
    heading: '출하 품목',
    caption: '출하 품목별 요청 수량과 피킹 수량',
    columns: {
      lineNo: '라인',
      item: '품목',
      target: '요청 수량',
      picked: '피킹 수량',
      over: '초과 수량',
      lotCount: 'LOT 수',
    },
    matched: '요청 수량과 일치',
  },

  warehouses: {
    heading: '재고 차감 창고',
    splitLot: (lotNo: string): string =>
      `두 창고에 나뉜 LOT(${lotNo})은 양쪽 창고에 모두 집계됩니다.`,
  },

  lots: {
    title: '피킹 LOT',
    caption: '피킹 LOT 과 OQC 판정',
    empty: '피킹된 LOT이 없습니다.',
    columns: {
      lotNo: 'LOT 번호',
      qty: '수량',
      oqc: 'OQC 판정',
      managementCode: '출하 관리 코드',
    },
    none: '-',
    replaced: (count: number, lots: string): string =>
      `교체된 LOT ${String(count)}건: ${lots}. 출하에서 제외됩니다.`,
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
    request: '출하 요청서',
    completedAt: '완료 일시',
    worker: '작업자',
    completedBy: '단말과 작업자',
    who: (terminalCode: string, workerName: string, workerNo: string): string =>
      `${terminalCode}, ${workerName} (${workerNo})`,
    qty: '출하 수량',
    qtyValue: (qty: string, lineCount: number, lotCount: number, over: string | null): string =>
      `${qty}, 라인 ${String(lineCount)}, LOT ${String(lotCount)}${over === null ? '' : ` (초과 수량 ${over} 포함)`}`,
    warehouses: '재고 차감',
    warehouseValue: (name: string, qty: string): string => `${name} ${qty}`,
  },

  already: {
    title: '이미 출하 완료된 요청서입니다',
    heading: '완료된 출하',
    shipmentNo: '출하번호',
    request: '출하 요청서',
    completedAt: '완료 일시',
  },

  search: {
    title: '출하 요청서 검색',
    waitingTitle: '출하할 요청서',
    close: '닫기',
    queryLabel: '검색어',
    queryHeading: '요청서 번호, 고객명, 품목명 또는 코드',
    readyOnly: '출하 가능만 표시',
    caption: '출하 요청서 목록',
    select: (requestNo: string): string => `요청서 ${requestNo} 조회`,
    ready: '출하 가능',
    blocked: '출하 불가',
    shipDate: (date: string): string => `출하일 ${date}`,
    itemsValue: (name: string, more: number): string =>
      more > 0 ? `${name} 외 ${String(more)}` : name,
    summaryValue: (lineCount: number, lotCount: number): string =>
      `라인 ${String(lineCount)}, LOT ${String(lotCount)}`,
    qtyValue: (picked: string, target: string): string => `피킹 ${picked} / 요청 ${target}`,
    noPickedLot: '피킹된 출하 LOT 없음',
    blockerCount: {
      PICKING_SHORT: (count: number): string => `피킹 수량 부족 ${String(count)}라인`,
      NOT_INSPECTED: (count: number): string => `미검사 LOT ${String(count)}`,
      REJECTED: (count: number): string => `불합격 LOT ${String(count)}`,
      HELD: (count: number): string => `보류 LOT ${String(count)}`,
      LOT_ON_HOLD: (count: number): string => `품질 보류 LOT ${String(count)}`,
      SALES_ORDER_LINE_CANCELLED: (count: number): string => `수주 라인 취소 ${String(count)}`,
    },
    loading: '요청서 목록을 불러오는 중입니다.',
    empty: '조건에 맞는 출하 요청서가 없습니다.',
    emptyHintFiltered: '검색어를 변경하거나 필터를 해제해 주세요.',
    emptyHint: '검색어를 변경해 주세요.',
    failed: '요청서 목록을 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.',
    retry: '다시 시도',
  },

  bar: {
    label: '출하 완료 작업',
    complete: '출하 완료',
    completing: '완료하는 중…',
  },

  pc: {
    search: '요청서 번호, 고객명, 품목명, 품목코드, QR 스캔',
    status: '출하 여부',
    statuses: { ALL: '전체', READY: '출하 가능', BLOCKED: '출하 불가' },
    rows: (count: number): string => `${count.toLocaleString('ko-KR')}건`,
    shipDate: '출하일',
    itemCount: '품목',
    target: '요청',
    picked: '피킹',
    over: '초과',
    lots: 'LOT',
    reason: '불가 사유',
    requestNo: '요청서 번호',
    loadFailed: '요청서를 불러오지 못했습니다. 연결을 확인해 주세요.',
    awaiting: '요청서를 선택하면 품목과 LOT이 표시됩니다.',
  },

  bu012: {
    businessUnit: '사업부',
    noBusinessUnit: '사업부 미지정',
    warehouseColumn: '출고 창고',
    warehouseUnassigned: '창고 미지정',
    warehouse: (warehouse: string, plant: string): string => `${warehouse} (${plant})`,
    warehouseLines: (plant: string, lines: string): string => `${plant}, 라인 ${lines}`,
    otherBusinessUnit: '다른 사업부의 출하 요청서입니다',
    otherBusinessUnitDetail:
      '이 단말 사업부의 요청서가 아닙니다. 요청서 사업부의 POP에서 완료해 주세요.',
    pickingShortLine: (
      lineNo: number,
      itemCode: string,
      warehouse: string,
      picked: string,
      target: string,
    ): string =>
      `라인 ${String(lineNo)}(${warehouse}) ${itemCode}, 피킹량 ${picked} / 요청량 ${target}`,
    pickingShortHint:
      '해당 창고 공장의 PDA 제품 피킹에서 출하 LOT을 확인해 주세요. 일부만 출하 완료할 수 없습니다.',
    goodsIssues: '창고별 출고 전표',
    goodsIssue: (no: string, warehouse: string, plant: string): string =>
      `${no} ${warehouse} (${plant})`,
  },
  failure: {
    alreadyNotDone:
      '이미 출하 완료된 요청서라는 응답을 받았지만 완료 기록이 없습니다. 화면 위 새로고침을 누르고, 그래도 같으면 담당자에게 알려 주세요.',
    withMessage: (base: string, message: string): string => `${base} (사유: ${message})`,
    blocked: '출하 불가 사유가 새로 발생했습니다. 사유를 확인해 주세요.',
    changed: '그사이 요청서가 변경되었습니다. 화면 위 새로고침을 누른 뒤 다시 완료해 주세요.',
    network: '연결이 끊겨 완료하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.',
    other: '출하를 완료하지 못했습니다. 화면 위 새로고침을 누른 뒤 다시 시도해 주세요.',
  },
};
