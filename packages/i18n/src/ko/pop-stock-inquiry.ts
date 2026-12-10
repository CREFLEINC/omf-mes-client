/**
 * P-06-02 재고 조회 — 창고 POP 단말의 조회 전용 화면(사용자 결정 2026-12-02, 시안 안 B).
 *
 * 낱말은 관리웹 재고 현황(W-01-07 `stockStatus`)과 PDA 자재 위치 확인(M-01-04 `materialLocation`)을 따른다 —
 * 보유 · 가용 · 보류 · 품질 상태 · 위치 · (LOT 관계없음). 쓰기 동작이 없어 쓰기 어휘가 하나도 없다.
 */
export const popStockInquiry = {
  title: '재고 조회',

  warehouse: {
    label: '창고',
    placeholder: '창고를 고르세요',
    loadFailed: '창고 목록을 불러오지 못했습니다.',
  },

  scan: {
    label: '품목코드, LOT 번호, 위치 코드 스캔',
    /** [직접 입력] 창 칸 안 안내 — 「…을/를 입력하세요」 앞에 붙는다. */
    manualLabel: '품목코드, LOT 번호, 위치 코드',
    notFound: (value: string): string => `${value}에 맞는 품목, LOT, 위치가 없습니다.`,
    failed: '찾지 못했습니다. 연결을 확인하고 다시 스캔하세요.',
    /** 위치 코드는 고른 창고 안에서만 찾는다. */
    needsWarehouse: '위치 코드를 찾으려면 창고를 먼저 고르세요.',
  },

  /** 스캔으로 건 조건 — 표 위 칩. */
  filter: {
    item: (code: string): string => `품목 ${code}`,
    lot: (lotNo: string): string => `LOT ${lotNo}`,
    location: (code: string): string => `위치 ${code}`,
    clear: '조건 지우기',
  },

  views: {
    label: '보기',
    item: '품목별',
    location: '위치별',
  },

  includeZero: '재고 0 포함',

  itemTable: {
    label: '품목별 재고',
    itemCode: '품목코드',
    itemName: '품목명',
    onHand: '보유',
    available: '가용',
    blocked: '보류',
    uom: '단위',
  },

  locationTable: {
    label: '위치',
    locationCode: '위치 코드',
    locationName: '위치명',
  },

  /** 오른쪽 표 — 품목별이면 그 품목의 LOT 과 위치, 위치별이면 그 위치의 품목과 LOT. */
  detail: {
    itemCode: '품목코드',
    itemName: '품목명',
    lotNo: 'LOT 번호',
    location: '위치',
    onHand: '보유',
    available: '가용',
    quality: '품질 상태',
    /** 잔액이 LOT 으로 나뉘지 않는다는 뜻이다. 없다는 뜻이 아니다(M-01-04 와 같다). */
    noLot: '(LOT 관계없음)',
    /** 줄 맨 앞 선택 칸 — 라벨을 다시 찍을 LOT 을 고른다(사용자 결정 2026-12-10). */
    select: (lotNo: string): string => `${lotNo} 선택`,
    selectAll: '전체 선택',
  },

  /** 아래 작업 줄 — 고른 LOT 의 라벨 재출력(사용자 결정 2026-12-10, 시안 안 A). */
  bar: {
    label: '재고 조회 작업',
    selected: '선택',
    /** 재출력 창의 대상 — 「LOT 라벨 2장」. */
    target: (count: number): string => `LOT 라벨 ${String(count)}장`,
  },

  summary: {
    onHand: '보유',
    available: '가용',
    blocked: '보류',
    items: (count: number): string => `품목 ${String(count)}개`,
    lots: (count: number): string => `LOT ${String(count)}개`,
  },

  empty: {
    awaitingWarehouse: '창고를 고르세요.',
    items: '재고가 있는 품목이 없습니다.',
    locations: '위치가 없습니다.',
    awaitingItem: '품목을 고르면 LOT 과 위치가 나옵니다.',
    awaitingLocation: '위치를 고르면 그 위치의 재고가 나옵니다.',
    itemDetail: '이 창고에 이 품목의 재고가 없습니다.',
    locationDetail: '이 위치에 재고가 없습니다.',
  },

  loadFailed: '재고를 불러오지 못했습니다.',
  retry: '다시 시도',
  /** 보류 0 · 이름 없음 자리. */
  none: '—',
};
