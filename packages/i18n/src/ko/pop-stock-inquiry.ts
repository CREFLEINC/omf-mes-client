export const popStockInquiry = {
  title: '재고 조회',

  warehouse: {
    label: '창고',
    placeholder: '창고를 선택해 주세요',
    loadFailed: '창고 목록을 불러오지 못했습니다.',
  },

  scan: {
    label: '품목코드, LOT 번호, 위치 코드 스캔',
    manualLabel: '품목코드, LOT 번호, 위치 코드',
    notFound: (value: string): string => `해당하는 품목, LOT, 위치가 없습니다 (${value}).`,
    failed: '조회하지 못했습니다. 연결을 확인하고 다시 스캔해 주세요.',
    needsWarehouse: '위치 코드를 조회하려면 창고를 먼저 선택해 주세요.',
  },

  filter: {
    item: (code: string): string => `품목 ${code}`,
    lot: (lotNo: string): string => `LOT ${lotNo}`,
    location: (code: string): string => `위치 ${code}`,
    clear: '조건 초기화',
  },

  views: {
    label: '보기',
    item: '품목별',
    location: '위치별',
  },

  includeZero: '재고 0 포함',

  itemTable: {
    label: '품목별 재고',
    item: '품목',
    onHand: '보유',
    available: '가용',
    blocked: '보류',
    inTransit: '이동 중',
  },

  locationTable: {
    label: '위치',
    locationCode: '위치 코드',
    locationName: '위치명',
  },

  detail: {
    label: 'LOT별 재고',
    item: '품목',
    lotNo: 'LOT 번호',
    location: '위치',
    onHand: '보유',
    quality: '상태',
    noLot: '(LOT 관계없음)',
    select: (lotNo: string): string => `${lotNo} 선택`,
    selectAll: '전체 선택',
  },

  bar: {
    label: '재고 조회 작업',
    target: (count: number): string => `LOT 라벨 ${String(count)}장`,
    worker: '작업자 사번을 확인해 주세요.',
    awaiting: '라벨을 다시 출력할 LOT을 선택해 주세요.',
    picked: (itemName: string, others: number, count: number): string =>
      `${itemName}${others === 0 ? '' : ` 외 ${String(others)}품목`} ${String(count)}장 선택`,
    clear: '선택 해제',
    reprint: (count: number): string => `라벨 ${String(count)}장 재출력`,
  },

  summary: {
    onHand: '보유',
    available: '가용',
    blocked: '보류',
    inTransit: '이동 중',
    items: (count: number): string => `품목 ${String(count)}개`,
    lots: (count: number): string => `LOT ${String(count)}개`,
  },

  empty: {
    awaitingWarehouse: '창고를 선택해 주세요.',
    items: '재고가 있는 품목이 없습니다.',
    locations: '위치가 없습니다.',
    awaitingItem: '품목을 선택하면 LOT과 위치가 표시됩니다.',
    awaitingLocation: '위치를 선택하면 해당 위치의 재고가 표시됩니다.',
    itemDetail: '이 창고에 이 품목의 재고가 없습니다.',
    locationDetail: '이 위치에 재고가 없습니다.',
  },

  loadFailed: '재고를 불러오지 못했습니다.',
  retry: '다시 시도',
  none: '—',
};
