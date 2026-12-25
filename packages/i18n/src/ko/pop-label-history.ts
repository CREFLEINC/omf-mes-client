export const popLabelHistory = {
  title: '라벨 발행 이력',

  filter: {
    label: '조회 조건',
    period: '기간',
    type: '라벨',
    all: '전체',
    failedOnly: '인쇄 실패만',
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
    target: '품목 또는 위치',
    lotNo: 'LOT 번호',
    issueSeq: '출력 횟수',
    issueSeqValue: (seq: number): string => `${String(seq)}회`,
    worker: '작업자',
    outcome: '결과',
  },

  pc: {
    period: '발행일',
    name: '품목명 또는 위치',
    code: 'LOT 번호 또는 위치 코드',
    reason: '재출력 사유',
    terminal: '단말',
    printer: '프린터',
    rows: (count: number): string => `${count.toLocaleString('ko-KR')}건`,
    failed: (count: number): string => `실패 ${count.toLocaleString('ko-KR')}`,
    picked: (count: number): string => `${count.toLocaleString('ko-KR')}장 선택`,
  },

  bar: {
    label: '라벨 발행 이력 작업',
    target: (count: number): string => `라벨 ${String(count)}장`,
    worker: '작업자 사번을 확인해 주세요.',
    awaiting: '라벨을 다시 출력할 기록을 선택해 주세요.',
    picked: (name: string, count: number): string =>
      `${name}${count === 1 ? '' : ` 외 ${String(count - 1)}장`} 선택`,
    clear: '선택 해제',
    reprint: (count: number): string => `라벨 ${String(count)}장 재출력`,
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
