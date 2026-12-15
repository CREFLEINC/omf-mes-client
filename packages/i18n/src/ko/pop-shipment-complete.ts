export const popShipmentComplete = {
  title: '출하 완료',

  scan: {
    label: '출하 요청서 조회',
    manualLabel: '출하 요청서 번호',
    search: '요청서 검색',
    idleTitle: '출하 요청서 QR 을 스캔하세요',
    idleHint: 'QR 이 없으면 「요청서 검색」으로 찾습니다.',
    looking: '요청서를 여는 중입니다.',
    notCode: (value: string): string =>
      `출하 요청서 코드가 아닙니다. 읽은 값: ${value}. LOT 라벨이 아니라 요청서 QR 을 스캔하세요.`,
    notFound: (value: string): string => `찾을 수 없는 출하 요청서입니다. 읽은 값: ${value}`,
    failed: '요청서를 열지 못했습니다. 연결을 확인한 뒤 다시 스캔하세요.',
    directNotFound: (value: string): string =>
      `찾을 수 없는 출하 요청서입니다. 입력한 값: ${value}. 요청서 번호(SR-…)를 확인하세요.`,
    previousStill: (requestNo: string): string => `아래 화면은 앞서 연 요청서 ${requestNo} 입니다.`,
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
      title: '피킹량이 부족합니다',
      hint: 'PDA 제품 피킹에서 출하 LOT을 확인해 주세요.',
    },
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
    LOT_ON_HOLD: {
      title: '품질 보류 LOT 이 있습니다',
      hint: '품질팀이 보류를 해제하거나, PDA 에서 [피킹 취소] 하세요.',
    },
    SALES_ORDER_LINE_CANCELLED: {
      title: 'ERP 에서 취소된 수주 라인이 있습니다',
      hint: '담당자에게 문의하세요.',
    },
    line: (lineNo: number, itemCode: string, picked: string, target: string): string =>
      `라인 ${String(lineNo)} ${itemCode}, 피킹량 ${picked} / 요청량 ${target}`,
    lineOnly: (lineNo: number): string => `라인 ${String(lineNo)}`,
  },

  lines: {
    heading: '출하 품목',
    caption: '출하 품목별 요청량과 피킹량',
    columns: {
      lineNo: '라인',
      item: '품목',
      target: '요청량',
      picked: '피킹량',
      over: '초과량',
      lotCount: 'LOT 수',
    },
    matched: '요청량과 같음',
  },

  warehouses: {
    heading: '재고가 빠질 창고',
    splitLot: (lotNo: string): string => `${lotNo} 는 두 창고에 나뉘어 있어 양쪽에 모두 셉니다.`,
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
    request: '출하 요청서',
    completedAt: '완료 시각',
    worker: '작업자',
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
    title: '이미 출하 완료된 요청서입니다',
    heading: '완료된 출하',
    shipmentNo: '출하번호',
    request: '출하 요청서',
    completedAt: '완료',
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
    shipDate: '출하일',
    customer: '고객',
    items: '품목',
    itemsValue: (code: string, name: string, more: number): string =>
      more > 0 ? `${code} ${name} 외 ${String(more)}` : `${code} ${name}`,
    summary: '내용',
    summaryValue: (lineCount: number, lotCount: number, picked: string, target: string): string =>
      `라인 ${String(lineCount)}, LOT ${String(lotCount)}, 피킹량 ${picked} / 요청량 ${target}`,
    blockedWhy: '출하 불가 사유',
    noPickedLot: '피킹된 출하 LOT 없음',
    blockerCount: {
      PICKING_SHORT: (count: number): string => `피킹량 부족 ${String(count)}라인`,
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
    failed: '요청서 목록을 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.',
    retry: '다시 시도',
    pageNav: '요청서 목록 쪽 이동',
  },

  bar: {
    label: '출하 완료 작업',
    complete: '출하 완료',
    completing: '완료하는 중…',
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
      '이 POP 사업부의 요청서가 아닙니다. 요청서 사업부의 POP 에서 완료하세요.',
    pickingShortLine: (
      lineNo: number,
      itemCode: string,
      warehouse: string,
      picked: string,
      target: string,
    ): string =>
      `라인 ${String(lineNo)}(${warehouse}) ${itemCode}, 피킹량 ${picked} / 요청량 ${target}`,
    pickingShortHint:
      '그 창고 공장의 PDA 제품 피킹에서 그 창고의 출하 LOT을 확인해 주세요. 부분 완료는 없습니다.',
    goodsIssues: '창고별 출고 전표',
    goodsIssue: (no: string, warehouse: string, plant: string): string =>
      `${no} ${warehouse} (${plant})`,
  },
  failure: {
    alreadyNotDone:
      '서버가 「이미 출하 완료」로 거절했지만 이 요청서는 아직 완료되지 않았습니다. 화면 위 [새로고침]을 누르고, 그래도 안 되면 담당자에게 알리세요.',
    withMessage: (base: string, message: string): string => `${base} (서버: ${message})`,
    blocked: '출하 불가 사유가 새로 생겼습니다. 사유를 확인하세요.',
    changed: '그사이 요청서가 바뀌었습니다. 화면 위 [새로고침]을 누른 뒤 완료하세요.',
    network: '연결이 끊겨 완료하지 못했습니다. 연결을 확인한 뒤 다시 누르세요.',
    other: '출하를 완료하지 못했습니다. 화면 위 [새로고침]을 누른 뒤 다시 시도하세요.',
  },
};
