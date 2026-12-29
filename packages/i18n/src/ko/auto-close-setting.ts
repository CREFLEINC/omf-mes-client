export const autoCloseSetting = {
  tableLabel: '공장별 자동 마감',
  columns: {
    plant: '공장',
    inbound: '입고 자동 마감',
    inboundStart: '입고 적용 시작일',
    manualClose: '직접 마감할 입고',
    workOrder: 'W/O 자동 마감',
    lastChanged: '최근 변경일',
  },
  options: {
    on: '사용',
    off: '사용 안 함',
  },
  groupLabel: (plant: string, column: string): string => `${plant} ${column}`,
  values: {
    count: (count: number): string => `${count.toLocaleString('ko-KR')}건`,
  },
  tags: {
    changed: '수정',
  },
  actions: {
    revert: '변경 취소',
    save: '저장',
    reload: '다시 불러오기',
  },
  state: {
    saved: '저장했습니다.',
    conflict: '다른 사용자가 먼저 저장했습니다. 다시 불러온 뒤 수정해 주세요.',
    noPlants: '설정할 공장이 없습니다.',
  },
  discard: {
    title: '저장되지 않은 변경 사항',
    body: '저장하지 않고 나가면 변경 사항이 사라집니다.',
    keep: '계속 편집',
    confirm: '저장하지 않고 나가기',
  },
  workspace: {
    filter: '조회 조건',
    list: '공장 목록',
    search: '공장 이름 검색',
    searchPlaceholder: '공장 이름을 입력하세요',
    apply: '조회',
    clear: '초기화',
    empty: '조건에 맞는 공장이 없습니다.',
  },
};
