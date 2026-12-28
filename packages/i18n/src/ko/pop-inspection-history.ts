export const popInspectionHistory = {
  title: '검사 이력',

  search: '요청서 번호, 의뢰 번호, LOT No.',

  list: {
    label: '검사 목록',
    inspectedAt: '검사',
    lots: 'LOT',
    lotCount: (count: number): string => `${String(count)}건`,
    empty: '조회된 검사가 없습니다.',
    emptySearch: '검색 결과가 없습니다.',
    emptySearchHint: '기간을 넓혀 다시 찾아보세요.',
    loadFailed: '검사 목록을 불러오지 못했습니다.',
    retry: '다시 시도',
  },

  judgment: {
    ACCEPTED: '합격',
    REJECTED: '불합격',
    HELD: '보류',
    notInspected: '미검사',
    inProgress: '검사 중',
  },

  detail: {
    awaiting: '검사를 선택하세요',
    shipmentRequestNo: '출하 요청서',
    requestNo: '의뢰 번호',
    itemCode: '품목 코드',
    qty: '검사 수량',
    inspectedAt: '검사 일시',
    loadFailed: '불러오지 못했습니다.',
  },

  lots: {
    label: 'LOT 판정',
    no: 'No.',
    lotNo: 'LOT No.',
    qty: '수량',
    judgment: '판정',
    inspectedAt: '검사 일시',
    inspector: '검사자',
    defects: '불량 유형',
    empty: '판정한 LOT이 없습니다.',
  },

  pc: {
    lots: 'LOT 수',
    period: '검사일',
    rows: (count: number): string => `${count.toLocaleString('ko-KR')}건`,
    awaiting: '검사를 선택하면 LOT별 판정이 표시됩니다.',
  },

  none: '-',
} as const;
