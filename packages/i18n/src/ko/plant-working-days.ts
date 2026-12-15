export const plantWorkingDays = {
  description:
    '출고 작업일은 공장별 근무 요일을 기준으로 생산일 직전 근무일로 정해집니다.\n공휴일은 따로 제외되지 않습니다.\n설정하지 않은 공장은 주 5일 근무가 적용됩니다.',
  tableLabel: '공장별 근무일',
  columns: {
    plant: '공장',
    days: '주간 근무일',
    off: '휴일',
    example: '출고 작업일 예시',
    lastChanged: '최근 변경일',
  },
  options: {
    five: '주 5일제 (월~금)',
    six: '주 6일제 (월~토)',
  },
  groupLabel: (plant: string): string => `${plant} 주간 근무일`,
  weekdays: ['일', '월', '화', '수', '목', '금', '토'],
  values: {
    example: (date: string, weekday: string): string => `${date}(${weekday})`,
    skipped: (days: string): string => `${days} 제외`,
    none: '—',
  },
  exampleNote: {
    lead: (date: string, weekday: string): string => `예시 생산일 ${date}(${weekday})`,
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
    saved: '저장했습니다. 이후 생성되는 출고 요청부터 적용됩니다.',
    conflict: '다른 사용자가 먼저 저장했습니다. 다시 불러온 뒤 수정해 주세요.',
    noPlants: '설정할 공장이 없습니다.',
  },
  discard: {
    title: '저장되지 않은 변경 사항',
    body: '저장하지 않고 나가면 변경 사항이 사라집니다.',
    keep: '계속 편집',
    confirm: '저장하지 않고 나가기',
  },
  daysFilter: {
    group: '주간 근무일',
    five: '주 5일제',
    six: '주 6일제',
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
