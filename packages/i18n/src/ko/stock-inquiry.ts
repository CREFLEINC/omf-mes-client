/**
 * PDA 재고 조회 — 이 PDA 에 지정된 창고의 재고(사용자 지시 2026-12-11). 품목 목록에서 품목을 고르면 그 품목의 LOT · 위치를 본다.
 * 조회 전용이라 쓰기 어휘가 없다.
 */
export const stockInquiry = {
  title: '재고 조회',
  search: {
    label: '품목코드 · 품목명 · LOT 라벨',
    /** LOT 라벨을 찍었는데 이 창고에 그 품목 재고가 없거나, 등록되지 않은 번호다. */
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
    /** 줄을 누르면 그 품목의 LOT 을 본다 — 낭독 이름. */
    open: (label: string) => `${label} LOT 보기`,
  },
  head: { item: '품목', itemName: '품목명', onHand: '현재고' },
  lots: {
    legend: 'LOT',
    loading: 'LOT 을 불러오는 중입니다',
    loadFailed: 'LOT 을 확인할 수 없습니다. 연결을 확인해 주세요.',
    none: '이 품목의 LOT 재고가 없습니다',
    columns: { no: 'No', lot: 'LOT', location: '위치', qty: '수량' },
    /** 잔액이 LOT 단위로 나뉘지 않는 줄. 없다는 뜻이 아니다. */
    noLot: 'LOT 없음',
  },
  retry: '다시 조회',
};
