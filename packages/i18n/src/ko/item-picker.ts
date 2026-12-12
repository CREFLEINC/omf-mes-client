export const itemPicker = {
  title: '품목 검색',

  typeLabel: '유형',
  typeAll: '전체',
  typeLoading: '유형을 불러오는 중입니다…',
  typeFailed: '유형 목록을 불러오지 못했습니다. 「전체」로 찾을 수 있습니다.',

  keywordLabel: '검색어',
  keywordPlaceholder: '품목 코드 또는 이름을 입력하세요',
  search: '검색',

  columns: {
    select: '선택',
    itemCode: '품목 코드',
    itemName: '품목 이름',
    itemType: '유형',
    availableQty: '가용',
  },

  noResult: '검색 결과가 없습니다. 코드나 이름의 일부로 다시 찾아보세요.',
  searchFailed: '품목을 찾지 못했습니다.',
  searching: '찾는 중입니다…',

  availability: {
    loading: '조회 중',
    failed: '확인 못 함',
  },

  alreadyAdded: '담김',

  inactive: '미사용',

  page: {
    range: (from: number, to: number, total: number): string =>
      `${String(from)}–${String(to)} / 전체 ${String(total)}건`,
    previous: '이전',
    next: '다음',
  },

  needsSelection: '품목을 고르면 누를 수 있습니다.',

  selectedCount: (count: number): string => `${String(count)}개 선택`,
  cancel: '취소',
  add: '라인 추가',
  replace: '바꾸기',
} as const;
