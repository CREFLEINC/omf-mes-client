/**
 * P-02-17 작업 이력 — 생산 POP 단말의 조회 화면(사용자 결정 2026-12-09, 시안 안 A).
 *
 * 마감된 작업지시를 다시 찾아 LOT 라벨을 재출력하고, 실적 · 자재 투입 · 작업 기록을 본다. 정정은 없다.
 * 낱말은 생산 작업(P-02-04) · 직접 등록 LOT 라벨(P-06-03)을 따른다 — 양품 수량 · 불량 수량 · 재출력 · 재발행 사유.
 */
export const popWorkHistory = {
  title: '작업 이력',

  period: {
    label: '기간',
    today: '오늘',
    week: '최근 7일',
    custom: '기간 선택',
    dialogTitle: '기간 선택',
    from: '시작일',
    to: '종료일',
    /** 날짜 칸 셋의 이름 — 숫자 판 위에 「시작일 월」처럼 보인다. */
    part: { year: '연', month: '월', day: '일' },
    apply: '조회',
    /** 고른 기간 — 단추에 「12-01 ~ 12-05」로 보인다. */
    range: (from: string, to: string): string => `${from} ~ ${to}`,
    invalidOrder: '종료일이 시작일보다 빠릅니다.',
    tooLong: (days: number): string => `기간은 ${String(days)}일까지 조회할 수 있습니다.`,
  },

  search: {
    label: '작업지시 번호, LOT 번호',
    lotNotFound: (value: string): string => `${value}에 맞는 작업지시가 없습니다.`,
    failed: '찾지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
  },

  list: {
    label: '작업지시',
    item: '품목',
    equipment: '설비',
    closedAt: '마감',
    startedAt: '계획 시작',
    goodQty: '양품 수량',
    empty: '조회된 작업지시가 없습니다.',
    emptySearch: '검색 결과가 없습니다.',
    emptySearchHint: '기간을 넓혀 다시 찾아보세요.',
    loadFailed: '작업지시를 불러오지 못했습니다.',
    retry: '다시 시도',
  },

  status: {
    closed: '마감',
    completed: '완료',
    inProgress: '진행 중',
    suspended: '중단',
  },

  detail: {
    awaiting: '작업지시를 선택하세요',
    itemCode: '품목 코드',
    workOrder: '작업지시',
    process: '공정',
    equipment: '설비',
    orderQty: '계획 수량',
    goodQty: '양품 수량',
    defectQty: '불량 수량',
    closed: '마감',
    loadFailed: '내용을 불러오지 못했습니다.',
  },

  tabs: {
    label: '이력',
    lots: 'LOT 라벨',
    results: '실적',
    inputs: '자재 투입',
    events: '작업 기록',
    tools: '툴 사용',
    returns: '반납',
  },

  lots: {
    label: 'LOT 목록',
    selectAll: '전체 선택',
    select: (lotNo: string): string => `${lotNo} 선택`,
    selected: '선택',
    no: 'No.',
    lotNo: 'LOT No.',
    plannedQty: '기준',
    goodQty: '양품',
    defectQty: '불량',
    issueCount: '출력 횟수',
    issueCountValue: (count: number): string => `${String(count)}회`,
    lastIssuedAt: '마지막 출력',
    state: '상태',
    stateDone: '마감',
    stateCurrent: '진행 중',
    stateWaiting: '대기',
    stateVoided: '폐번',
    empty: '생산 LOT이 없습니다.',
  },

  results: {
    label: '실적 목록',
    no: 'No.',
    occurredAt: '등록 일시',
    lotNo: 'LOT No.',
    goodQty: '양품',
    defectQty: '불량',
    defects: '불량 유형',
    worker: '작업자',
    kind: '구분',
    corrected: '정정됨',
    correction: '정정',
    empty: '등록된 실적이 없습니다.',
  },

  inputs: {
    label: '자재 투입 목록',
    no: 'No.',
    occurredAt: '투입 일시',
    itemCode: '품목 코드',
    itemName: '품목명',
    lotNo: 'LOT No.',
    qty: '수량',
    worker: '작업자',
    cancelled: '취소',
    empty: '투입된 자재가 없습니다.',
  },

  /** 「툴 사용」 탭 — 이 작업지시에 입력한 툴 사용실적(P-05-01). */
  tools: {
    label: '툴 사용 목록',
    no: 'No.',
    occurredAt: '입력 일시',
    moldCode: '금형 코드',
    shotCount: '타발수',
    worker: '작업자',
    empty: '툴 사용실적이 없습니다.',
  },

  /** 「반납」 탭 — 이 작업지시에서 반납 처리한 자재(P-02-16). 취소한 줄은 흐리게 보인다. */
  returns: {
    label: '반납 목록',
    no: 'No.',
    createdAt: '반납 일시',
    itemCode: '품목 코드',
    itemName: '품목명',
    lotNo: 'LOT No.',
    qty: '수량',
    worker: '작업자',
    empty: '반납한 자재가 없습니다.',
  },

  events: {
    label: '작업 기록 목록',
    no: 'No.',
    at: '일시',
    kind: '구분',
    note: '내용',
    worker: '작업자',
    /** 기록 종류 이름 — 서버가 주는 종류 코드 그대로. */
    types: {
      START: '작업 시작',
      STOP: '작업 중단',
      RESUME: '작업 재개',
      END: '작업 종료',
      FORCE_END: '강제 종료',
      CONTROL_OVERRIDE: '통제 우회',
      CLOSE: '작업지시 마감',
    },
    closedNote: (good: string, defect: string): string => `양품 ${good} 불량 ${defect}`,
    empty: '작업 기록이 없습니다.',
  },

  bar: {
    label: '작업 이력 작업',
    reprint: '라벨 재출력',
    running: (done: number, total: number): string =>
      `라벨을 출력하고 있습니다. (${String(done)} / ${String(total)})`,
  },

  reasons: {
    title: '라벨 재출력',
    label: '재발행 사유',
    need: '사유를 선택해 주세요',
    target: '대상',
    targetValue: (count: number): string => `생산 LOT 라벨 ${String(count)}장`,
    printer: '프린터',
  },

  result: {
    printed: (count: number): string => `라벨 ${String(count)}장을 출력했습니다.`,
    printFailed: (reason: string): string => `라벨을 출력하지 못했습니다. ${reason}`,
    issueFailed: (reason: string): string => `라벨을 발행하지 못했습니다. ${reason}`,
    forbidden: '이 단말은 라벨을 발행할 수 없습니다.',
    partial: (printed: number, rest: number): string =>
      `${String(printed)}장을 출력했고 ${String(rest)}장은 출력하지 못했습니다.`,
  },

  none: '-',
} as const;
