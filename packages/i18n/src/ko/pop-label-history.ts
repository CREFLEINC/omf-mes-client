export const popLabelHistory = {
  title: '라벨 발행 이력',

  filter: {
    label: '조회 조건',
    period: '기간',
    type: '라벨',
    outcome: '결과',
    all: '전체',
    failedOnly: '실패',
    search: 'LOT 번호, 위치 코드',
  },

  types: {
    MATERIAL_LOT_LABEL: '자재 LOT',
    PRODUCTION_LOT_LABEL: '생산 LOT',
    LOCATION_LABEL: '위치',
  },

  table: {
    select: (target: string): string => `${target} 선택`,
    selectAll: '전체 선택',
    label: '라벨 발행 목록',
    issuedAt: '발행 일시',
    type: '라벨',
    target: '대상',
    itemCode: '품목 코드',
    itemName: '품목명',
    issueSeq: '발행 회차',
    issueSeqValue: (seq: number): string => `${String(seq)}회`,
    reason: '재발행 사유',
    worker: '작업자',
    outcome: '결과',
  },

  bar: {
    label: '라벨 발행 이력 작업',
    selected: '선택',
    target: (count: number): string => `라벨 ${String(count)}장`,
  },

  outcome: {
    SUCCEEDED: '성공',
    FAILED: '실패',
    PENDING: '대기',
  },

  empty: {
    title: '조회된 발행 기록이 없습니다.',
    searchTitle: '검색 결과가 없습니다.',
    loadFailed: '발행 기록을 불러오지 못했습니다.',
    retry: '다시 시도',
  },

  none: '-',
} as const;
