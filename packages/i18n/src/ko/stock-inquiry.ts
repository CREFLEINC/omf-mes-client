export const stockInquiry = {
  title: '재고 조회',
  search: {
    label: '품목코드 · 품목명 · LOT 라벨',
    notFound: (value: string) => `${value} 재고가 이 창고에 없습니다`,
    lookupFailed: 'LOT 을 확인할 수 없습니다. 연결을 확인해 주세요.',
  },
  noWarehouse: '창고가 지정되지 않은 단말입니다. 관리웹 단말 관리에서 창고를 지정해 주세요.',
  warehouseLoading: '이 단말의 창고를 확인하는 중입니다',
  items: {
    legend: '재고 품목',
    loading: '재고를 불러오는 중입니다',
    loadFailed: '재고를 확인할 수 없습니다. 연결을 확인해 주세요.',
    none: '이 창고에 재고가 없습니다',
    noMatch: (query: string) => `${query} 품목이 없습니다`,
    columns: { no: 'No', item: '품목', qty: '현재고' },
    open: (label: string) => `${label} LOT 보기`,
  },
  head: { item: '품목', itemName: '품목명', onHand: '현재고' },
  lots: {
    legend: 'LOT',
    loading: 'LOT 을 불러오는 중입니다',
    loadFailed: 'LOT 을 확인할 수 없습니다. 연결을 확인해 주세요.',
    none: '이 품목의 LOT 재고가 없습니다',
    columns: { no: 'No', lot: 'LOT', location: '위치', qty: '수량' },
    noLot: 'LOT 없음',
  },
  retry: '다시 조회',
};
