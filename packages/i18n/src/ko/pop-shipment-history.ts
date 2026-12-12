export const popShipmentHistory = {
  title: '출하 이력',

  search: '출하 번호, 지시서 번호, 고객',

  list: {
    label: '출하 목록',
    shippedAt: '출하',
    request: '지시서',
    empty: '조회된 출하가 없습니다.',
    emptySearch: '검색 결과가 없습니다.',
    emptySearchHint: '기간을 넓혀 다시 찾아보세요.',
    loadFailed: '출하 목록을 불러오지 못했습니다.',
    retry: '다시 시도',
  },

  status: {
    UNCONFIRMED: '미확정',
    CONFIRMED: '확정',
    CANCELLED: '취소',
  },

  detail: {
    awaiting: '출하를 선택하세요',
    shipmentNo: '출하 번호',
    requestNo: '출하 지시서',
    salesOrderNo: 'S/O',
    shipTo: '납품처',
    shippedAt: '출하 일시',
    loadFailed: '불러오지 못했습니다.',
  },

  lots: {
    label: '출하 LOT',
    no: 'No.',
    itemCode: '품목 코드',
    itemName: '품목명',
    lotNo: 'LOT No.',
    qty: '수량',
    inspection: '검사',
    passed: '합격',
    empty: '출하 LOT 이 없습니다.',
    total: (lots: number): string => `LOT ${String(lots)}건`,
  },

  none: '-',
} as const;
