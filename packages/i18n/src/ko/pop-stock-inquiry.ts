export const popStockInquiry = {
  title: '재고 조회',

  warehouse: {
    label: '창고',
    placeholder: '창고를 선택해 주세요',
  },

  scan: {
    label: '품목코드, LOT 번호, 위치 스캔',
    manualLabel: '품목코드, 품목명, LOT 번호, 위치',
    needsWarehouse: '위치를 조회하려면 창고를 먼저 선택해 주세요.',
    notFound: (value: string): string => `해당하는 품목, LOT, 위치가 없습니다 (${value}).`,
    failed: '조회하지 못했습니다. 연결을 확인하고 다시 스캔해 주세요.',
  },

  finished: {
    label: '완제품',
    placeholder: '완제품 코드 또는 이름',
    clear: '완제품 선택 해제',
    loading: '불러오는 중',
    empty: '검색 결과가 없습니다.',
    failed: '완제품 목록을 불러오지 못했습니다.',
    productionQty: '생산 수량',
  },

  search: {
    label: '검색',
    placeholder: '품목코드, 품목명, LOT 번호, 위치',
    submit: '조회',
    reset: '초기화',
  },

  lotStatus: {
    label: 'LOT 상태',
    all: '전체',
  },

  filter: {
    text: (value: string): string => `검색 ${value}`,
    item: (code: string): string => `품목 ${code}`,
    lot: (lotNo: string): string => `LOT ${lotNo}`,
    location: (code: string): string => `위치 ${code}`,
    clear: '조건 초기화',
  },

  views: {
    label: '보기',
    item: '품목별',
    location: '위치별',
    movement: '창고 간 수불',
  },

  movement: {
    basis: '조회 단위',
    period: '기간',
    reason: '차이 사유',
    approval: '결재',
    pending: '결재 대기',
    awaitingWarehouse: '자재 창고나 생산 창고를 선택해 주세요.',
    rows: (count: number): string => `${count.toLocaleString('ko-KR')}건`,
    loadFailed: '창고 간 수불을 불러오지 못했습니다.',
    item: {
      label: '품목',
      placeholder: '품목코드 또는 품목명',
      clear: '품목 선택 해제',
      loading: '불러오는 중',
      empty: '검색 결과가 없습니다.',
      failed: '품목 목록을 불러오지 못했습니다.',
    },
  },

  includeZero: '재고 0 포함',
  blockedOnly: '보류만 보기',

  columns: {
    no: 'No.',
    itemCode: '품목코드',
    itemName: '품목명',
    uom: '단위',
    lastTransactionAt: '최근 입출고',
    available: '가용',
    unpickedRequest: '출고 요청',
  },

  counts: {
    items: (count: number): string => `${count.toLocaleString('ko-KR')}품목`,
    locations: (count: number): string => `${count.toLocaleString('ko-KR')}곳`,
    lots: (count: number): string => `${count.toLocaleString('ko-KR')} LOT`,
    picked: (count: number): string => `${count.toLocaleString('ko-KR')}건 선택`,
  },

  materialTable: '완제품 자재 재고',

  itemTable: {
    item: '품목',
    label: '품목별 재고',
    onHand: '보유',
    available: '가용',
    blocked: '보류',
    inTransit: '이동 중',
  },

  locationTable: {
    locationName: '위치명',
    label: '위치',
    stockTitle: '위치별 재고',
    stock: '재고',
    stocks: { all: '전체', stocked: '재고 있음', empty: '재고 없음' },
  },

  detail: {
    item: '품목',
    location: '위치',
    label: 'LOT별 재고',
    lotNo: 'LOT 번호',
    lotCreatedAt: 'LOT 등록일',
    onHand: '보유',
    quality: '상태',
    noLot: '(LOT 관계없음)',
    select: (lotNo: string): string => `${lotNo} 선택`,
    selectAll: '전체 선택',
  },

  lotHistory: {
    title: 'LOT 입출고 내역',
    at: '일시',
    type: '구분',
    qty: '수량',
    transactionNo: '수불 번호',
    empty: '입출고 내역이 없습니다.',
    loadFailed: '입출고 내역을 불러오지 못했습니다.',
  },

  bar: {
    label: '재고 조회 작업',
    awaiting: '라벨을 다시 출력할 LOT을 선택해 주세요.',
    picked: (itemName: string, others: number, count: number): string =>
      `${itemName}${others === 0 ? '' : ` 외 ${String(others)}품목`} ${String(count)}장 선택`,
    reprint: (count: number): string => `라벨 ${String(count)}장 재출력`,
    target: (count: number): string => `LOT 라벨 ${String(count)}장`,
    worker: '작업자 사번을 확인해 주세요.',
    clear: '선택 해제',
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
    materials: '이 완제품에 필요한 자재가 없습니다.',
    noBom: '이 완제품에 등록된 기본 BOM이 없습니다.',
    items: '재고가 있는 품목이 없습니다.',
    blocked: '보류 재고가 없습니다.',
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
