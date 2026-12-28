export const popIssueRequests = {
  title: '출고 요청',
  state: '상태',
  states: {
    ALL: '전체',
    OPEN: '출고 전',
    NO_STOCK: '재고 없음',
    WAITING: '피킹 대기',
    PICKING: '피킹 중',
    DONE: '출고 완료',
  },
  line: '생산라인',
  item: '품목',
  itemSearch: '품목코드, 품목명',
  search: '작업지시 번호, 요청번호',
  list: '출고 요청 목록',
  empty: '조건에 맞는 출고 요청이 없습니다.',
  requestNo: '요청번호',
  counts: (requests: string, items: number) =>
    `요청 ${requests}, 품목 ${items.toLocaleString('ko-KR')}개`,
  items: {
    requested: '요청',
    picked: '피킹',
    remaining: '남음',
    states: { DONE: '완료', NO_STOCK: '재고 없음', PICKING: '피킹 중', WAITING: '대기' },
    places: '피킹할 위치',
    place: (name: string, qty: string) => `${name} (${qty})`,
  },
};
