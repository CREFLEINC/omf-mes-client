export const popLocationLabel = {
  title: '창고 적재 위치 라벨 발행',

  warehouse: {
    label: '창고',
    placeholder: '창고를 선택해 주세요',
    loadFailed: '창고 목록을 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.',
    none: '사용할 수 있는 창고가 없습니다. 창고를 먼저 등록해 주세요.',
    retry: '다시 시도',
  },

  zone: {
    heading: '구역',
    all: '전체 구역',
    none: '랙이 없는 위치',
    unit: '개',
    name: (name: string) => (name.includes('구역') ? name : `${name} 구역`),
    count: (count: number) => `${String(count)}곳`,
    total: (count: number) => `위치 ${String(count)}곳`,
    picked: (count: number) => `${String(count)}곳 선택`,
  },

  rack: {
    none: '랙이 없는 위치',
    unit: '묶음',
    name: (name: string) => (name.includes('랙') ? name : `${name} 랙`),
    level: (level: string) => (/^\d+$/u.test(level) ? `${level}층` : level),
    selectAll: (count: number) => `${String(count)}곳 모두 선택`,
    toggleOf: (name: string, isOn: boolean, count: number) =>
      `${name} ${isOn ? '선택 해제' : `${String(count)}곳 모두 선택`}`,
  },

  location: {
    heading: '적재 위치',
    awaitingWarehouse: '왼쪽에서 창고를 선택해 주세요.',
    empty: '이 창고에는 등록된 적재 위치가 없습니다.',
    usage: {
      label: '사용 여부',
      active: '사용',
      inactive: '미사용',
      all: '전체',
    },
    emptyActive: '이 창고에는 사용 중인 적재 위치가 없습니다.',
    emptyInactive: '이 창고에는 미사용 적재 위치가 없습니다.',
    search: '위치명 또는 위치 코드',
    emptySearch: '검색 결과가 없습니다.',
    loadFailed: '적재 위치를 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.',
    retry: '다시 시도',
    neverPrinted: '출력 전',
    printCount: (count: number) => `출력 ${String(count)}회`,
    justPrinted: '방금 출력',
    justFailed: '인쇄 실패',
    inactive: '미사용',
    choose: (locationCode: string) => `${locationCode} 선택`,
    selectAll: (count: number) => `전체 선택 (${String(count)}곳)`,
    clearAll: (count: number) => `전체 해제 (${String(count)}곳)`,
    clearSelection: '선택 해제',
    tooMany: (max: number) =>
      `한 번에 ${String(max)}곳까지 발행할 수 있습니다. 나눠서 발행해 주세요.`,
  },

  printer: {
    label: '프린터',
  },

  issue: {
    action: '라벨 발행',
    awaiting: '라벨을 발행할 위치를 선택해 주세요.',
    picked: (count: number) => `위치 ${String(count)}곳 선택`,
    actionCount: (count: number) => `라벨 ${String(count)}장 발행`,
    summaryFailed:
      '발행 이력을 확인하지 못해 발행할 수 없습니다. 연결을 확인한 뒤 다시 시도해 주세요.',
    retrySummary: '발행 이력 다시 확인',
  },

  reissue: {
    title: '재인쇄',
    notice: (count: number) =>
      `선택한 ${String(count)}곳은 이미 라벨이 발행되었습니다. 재인쇄 사유를 선택해 주세요.`,
    reason: '재인쇄 사유',
    reasonLoadFailed: '재인쇄 사유를 불러오지 못했습니다.',
    confirm: '재인쇄',
    cancel: '취소',
  },

  print: {
    pending: '라벨을 프린터로 전송하는 중',
    noBridge:
      '이 단말에 프린터가 연결되어 있지 않아 라벨을 인쇄하지 못했습니다. 발행 기록은 저장되었습니다.',
    printed: (count: number) =>
      `라벨 ${String(count)}장을 발행했습니다. 적재 위치에 부착해 주세요.`,
    summary: (printed: number, failed: number) =>
      `인쇄 성공 ${String(printed)}건, 실패 ${String(failed)}건`,
    reportFailed: (count: number) =>
      `라벨은 인쇄되었지만 인쇄 결과 ${String(count)}건을 전송하지 못했습니다.`,
    failedAt: (locationCode: string, reason: string) => `${locationCode}: ${reason}`,
  },

  pc: {
    usage: '사용',
    output: '출력',
    outputs: { all: '전체', unprinted: '미출력', printed: '출력' },
    rows: (count: number): string => `${count.toLocaleString('ko-KR')}곳`,
    picked: (count: number): string => `${count.toLocaleString('ko-KR')}곳 선택`,
    pickAll: '전체 선택',
    pickUnprinted: '미출력만 선택',
    name: '위치명',
    code: '위치 코드',
    zone: '구역',
    rack: '랙',
    level: '단',
    count: '출력 횟수',
    lastIssuedAt: '최근 출력',
    outcome: '출력 결과',
    outcomes: { SUCCEEDED: '성공', FAILED: '실패', PENDING: '대기' },
    active: '사용',
    unprinted: '미출력',
    awaitingWarehouse: '창고를 선택해 주세요.',
  },
} as const;
