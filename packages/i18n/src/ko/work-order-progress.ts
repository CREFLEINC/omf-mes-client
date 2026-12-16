export const workOrderProgress = {
  title: 'W/O 진행현황 조회',
  breadcrumbRoot: '생산 관리',

  filters: {
    legend: '조회 조건',
    period: '기간',
    from: '계획 시작일(부터)',
    to: '계획 시작일(까지)',
    productionLine: '라인',
    keyword: 'W/O 번호',
    keywordPlaceholder: 'W/O 번호를 입력하세요',
    itemQ: '품목코드',
    itemQPlaceholder: '품목코드를 입력하세요',
    search: '조회',
    reset: '초기화',
    process: '공정',
    chipProcess: (value: string): string => `공정: ${value}`,
    shift: '교대',
    chipShift: (value: string): string => `교대: ${value}`,
    includeCancelled: '취소 포함',
    includeBomChildren: 'BOM 하위 품목 포함',

    all: '전체',

    periodRequired: '계획 시작일 기간을 모두 선택해 주세요.',
    periodInvalid: '올바르지 않은 날짜입니다. 다시 선택해 주세요.',
    periodReversed: '계획 시작일(부터)이 (까지)보다 늦습니다. 날짜를 확인해 주세요.',

    periodWide: '기간이 3개월을 넘습니다. 조회가 느릴 수 있습니다.',
  },

  nameUnknown: '이름 확인 중',

  list: {
    title: '목록',
    columns: {
      workOrderNo: 'MES W/O 번호',
      productionLine: '생산라인',
      itemId: '품목',
      itemCode: '품목코드',
      itemName: '품목명',
      process: '공정',
      shift: '교대',
      orderQty: '지시',
      goodQty: '양품',
      defectQty: '불량',
      holdQty: '보류',
      scrapQty: '스크랩',
      reworkQty: '재작업',
      achievementRate: '달성률',
      statusCode: '상태',
      plannedStartAt: '계획 시작',
      plannedEndAt: '계획 종료',
    },

    blank: '—',

    empty: '조건에 맞는 W/O 가 없습니다. 기간이나 조건을 넓혀 조회해 주세요.',
    loadError: '목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
    loading: '목록을 불러오는 중입니다.',

    select: (workOrderNo: string): string => `${workOrderNo} 상세 열기`,

    delayed: '지연',

    delayUnknown: '확인 불가',
  },

  summary: {
    label: '요약',
    total: '전체 W/O',
    countUnit: '건',
    achievementRate: '달성률',
    goodQty: '양품',
    defectQty: '불량',
    holdQty: '보류',
    scrapQty: '스크랩',
    reworkQty: '재작업',
    delayed: '지연',
    rateUnit: '%',
    undeterminable: '확인 불가',
    statusLabel: '상태',
    statusAll: '전체',
    statusChip: (label: string, count: number): string =>
      `${label} ${count.toLocaleString('ko-KR')}`,
  },

  view: {
    label: '보기',
    table: '표',
    timeline: '일정',
  },

  timeline: {
    title: '일정',
    schedule: '일정',
    rowNo: 'No',
    qty: '수량',
    shift: '교대',
    legendPlan: '계획 구간',
    legendDone: '달성 구간',
    legendWaiting: '배포 전',
    legendLate: '지연 구간',
    legendNow: '기준 시각',
    planned: (start: string, end: string): string => `계획 ${start} ~ ${end}`,
    plannedFrom: (start: string): string => `계획 시작 ${start}`,
    noSchedule: '계획 일정 없음',
    selectBar: (workOrderNo: string, schedule: string): string =>
      `${workOrderNo} ${schedule} 상세 열기`,
  },

  page: {
    label: '쪽 이동',
    prev: '이전',
    next: '다음',
    range: (start: number, end: number, total: number): string =>
      `${String(total)}건 중 ${String(start)}–${String(end)}`,
    total: (total: number): string => `${String(total)}건`,

    beyondLast: '이 쪽에는 결과가 없습니다. 첫 쪽으로 돌아가 주세요.',
    toFirst: '첫 쪽으로',
  },

  detail: {
    title: 'W/O 상세',
    pickTitle: 'W/O 를 선택해 주세요',
    pickDescription: '목록에서 W/O 를 선택하면 상세 정보가 표시됩니다.',
    loading: '상세 정보를 불러오는 중입니다.',
    loadError: '상세 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',

    statusCode: '상태',
    steps: '진행 단계',
    orderQty: '지시 수량',
    goodQty: '양품',
    defectQty: '불량',
    holdQty: '보류',
    scrapQty: '스크랩',
    reworkQty: '재작업',
    achievementRate: '달성률',
    process: '공정',
    productionLine: '라인',
    equipment: '설비',
    productionOrder: 'P/O',
    plannedPeriod: '계획 기간',
    period: (startAt: string, endAt: string): string => `${startAt} ~ ${endAt}`,
    remarks: '비고',

    noRecords: '작업 세션, 실적, 불량 기록, 4M 변경 자재 투입 내역이 없습니다.',
    recordsLoading: '작업 기록을 불러오는 중입니다.',
    crewLoading: '작업 세션과 작업자별 실적을 불러오는 중입니다.',
    crewLoadError: '작업 세션과 작업자별 실적을 불러오지 못했습니다.',
    sessionsTruncated: '작업 세션 일부를 불러오지 못했습니다.',
    resultsTruncated: '실적 일부를 불러오지 못했습니다.',
    unknownWorker: '알 수 없음',
    roles: { MAIN: '정', SUB: '부', BOTH: '정/부' },
    workerLabel: (workerName: string, workerNo: string): string => `${workerName} (${workerNo})`,
    sessions: {
      heading: '작업 세션',
      session: (sessionNo: number): string => `세션 ${String(sessionNo)}`,
      range: (startedAt: string, endedAt: string): string => `${startedAt} ~ ${endedAt}`,
      ongoing: '진행 중',
      empty: '작업 세션이 없습니다.',
      noParticipants: '참여자가 없습니다.',
      columns: {
        worker: '작업자',
        role: '정/부',
        joinedAt: '참여 시작',
        leftAt: '참여 종료',
        minutes: '참여 시간(분)',
      },
    },
    defectTypes: {
      heading: '불량 유형별',
      empty: '불량 기록이 없습니다.',
      untyped: '유형 미지정',
      columns: { type: '불량 유형', qty: '수량' },
    },
    workerResults: {
      heading: '작업자별 실적',
      empty: '실적이 없습니다.',
      columns: {
        worker: '작업자',
        role: '정/부',
        goodQty: '양품',
        defectQty: '불량',
        holdQty: '보류',
        scrapQty: '스크랩',
        reworkQty: '재작업',
      },
    },
  },

  basis: {
    label: (at: string): string => `마지막 갱신 ${at}`,
    refresh: '갱신',
  },
} as const;
