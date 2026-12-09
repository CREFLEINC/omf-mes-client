/** 검사실적·검사결과 조회 화면. 검사 결과 목록·요약·불량률 추이·불량 분포와 측정치 전체 보기를 담는다. */
export const inspectionResultInsights = {
  title: '검사실적·검사결과 조회',
  breadcrumbRoot: '품질 관리',
  /* 검사유형은 모집단을 가르는 축이다 — 목록의 유형 열과 요약·추이의 모집단 이름이 같은 말을 쓴다. */
  inspectionTypes: {
    IQC: 'IQC (수입검사)',
    PQC: 'PQC (공정검사)',
    OQC: 'OQC (출하검사)',
  },
  /* 화면 껍데기와 조회 조건 이름(lookup) 준비 상태 안내. */
  page: {
    preparing: '검사 조회 조건을 준비하는 중',
    lookupFailed: '일부 조회 조건 이름을 불러오지 못했습니다.',
    lookupRetry: '실패한 조건 다시 시도',
  },
  /* 조회 조건 패널과 조건 막대. */
  filter: {
    pane: '검사 결과 조회 조건',
    /** 「불량 분석」 탭의 조회 상자. */
    analysisPane: '불량 분석 조회 조건',
    /* 칸 이름은 대상 이름만 — 「선택 · 검색 · 스캔」 같은 동작 낱말을 붙이지 않는다(사용자 2026-12-07 개편 안 A). */
    from: '시작일',
    to: '종료일',
    inspectionType: '검사 유형',
    item: '품목',
    itemPlaceholder: '품목을 검색하세요',
    itemClear: '품목 지우기',
    itemPick: '선택',
    process: '공정',
    judgment: '판정',
    lotNo: 'LOT 번호',
    lotNoPlaceholder: 'LOT 바코드 스캔 또는 번호를 입력하세요',
    calibration: '교정 상태',
    all: '전체',
    select: '선택',
    calibrationOnly: '검교정 만료만',
    calibrationExclude: '검교정 만료 제외',
    finalRoundOnly: '최종 회차만',
    /** 「최종 회차만」을 끈 채 접혀 있을 때의 칩. */
    allRounds: '모든 회차',
    periodRequired: '조회 기간을 선택하세요.',
    periodReversed: '종료일은 시작일보다 빠를 수 없습니다.',
    periodPair: '기간은 시작일과 종료일을 함께 선택하세요.',
    reset: '초기화',
    search: '조회',
  },
  /* 검사실적 요약 패널과 검사 결과 목록. */
  overview: {
    pane: '검사 결과',
    /** 마지막으로 조회가 성공한 시각과 다시 부르는 단추 — 대시보드와 같은 문구, 자동 갱신은 없다(사용자 2026-10-30). */
    lastUpdated: (at: string): string => `마지막 갱신 ${at}`,
    refresh: '갱신',
    /** 누르면 불량률 분모 안내를 말풍선으로 보이는 단추(사용자 2026-10-30). */
    basis: '집계 기준',
    blockedPeriod: '조회 기간 또는 LOT 번호를 입력해 주세요.',
    blockedPending: '조회 조건 이름을 확인하는 중입니다',
    blockedPendingDescription: '준비가 끝날 때까지 조회 요청을 보내지 않습니다.',
    blockedInvalid: '주소의 날짜 또는 코드 조건이 유효하지 않습니다',
    blockedInvalidDescription: '날짜를 확인하고 준비된 검사유형·판정 코드로 다시 조회하세요.',
    /** 오른쪽 상세 창 — 고르기 전 안내(검사 조회·판정과 같은 모양). */
    detailPane: '검사 결과 상세',
    pickResult: '검사 결과를 선택하세요.',
    pickResultHint: '목록에서 결과를 고르면 상세 내용이 보입니다.',
    columns: {
      inspectionRequestNo: '의뢰번호',
      inspectionType: '검사 유형',
      item: '품목',
      itemCode: '품목코드',
      itemName: '품목명',
      lotNo: 'LOT 번호',
      quantities: '검사/판정 수량',
      judgment: '종합 판정',
      inspector: '검사자',
      inspectedAt: '검사 일시 / 회차',
    },
    unknown: '미확인',
    lotChecking: 'LOT 번호를 확인하는 중',
    lotNotFound: (lotNo: string): string => `LOT ${lotNo} 을(를) 찾을 수 없습니다`,
    lotNotFoundDescription: 'MES LOT 번호 전체를 정확히 입력하세요.',
    lotFailed: 'LOT 번호를 확인하지 못했습니다.',
    inspectedAtWithRound: (inspectedAt: string, round: number): string =>
      `${inspectedAt} / ${String(round)}회`,
    /** 005 D-18 — 입하 LOT IQC 결과(`confirmCycle` 있음)는 확정 주기로 「처음」·「재검 n차」. */
    firstCycle: '처음',
    reinspectionCycle: (n: number): string => `재검 ${String(n)}차`,
    inspectedAtWithCycle: (inspectedAt: string, cycleLabel: string): string =>
      `${inspectedAt} / ${cycleLabel}`,
    loading: '검사 결과 페이지를 불러오는 중',
    failed: '검사 결과를 불러오지 못했습니다.',
    retry: '다시 시도',
    caption: '검사 결과 목록',
    empty: '조회된 검사 결과가 없습니다',
  },
  /* 검사유형별 요약 카드. 모집단이 갈리면 이름표를 앞에 붙인다. */
  summary: {
    pane: (label: string): string => `${label} 검사실적 요약`,
    cards: (label: string): string => `${label} 검사실적 요약 카드`,
    cardsPlain: '검사실적 요약 카드',
    /** 검사 유형 「전체」일 때 유형별 요약을 고르는 탭 묶음(사용자 2026-10-30). */
    typeTabs: '검사 유형별 요약',
    /** 유형 탭 맨 앞 — 수입 · 공정 · 출하 합계(사용자 2026-11-02). */
    allTab: '전체',
    failed: (label: string): string => `${label} 요약을 불러오지 못했습니다.`,
    retry: '다시 시도',
    inspectionCount: '검사 횟수',
    inspectionCountUnit: '건',
    inspectedQty: '검사 제품 수량',
    acceptedQty: '합격량',
    rejectedQty: '불합격량',
    defectRate: '불량률',
    defectRateUnit: '%',
    asOf: (asOf: string): string => `기준 ${asOf}`,
    defectRateNote: '불량률의 분모는 검사수량이며 생산 수율과 다를 수 있습니다.',
    calibrationExpiredIncluded: (label: string, count: number): string =>
      `${label} 검교정 만료 장비 측정 건수 ${String(count)}건이 기본 집계에 포함되어 있습니다.`,
    calibrationExpiredDetail: '기본 조회는 검교정 만료 장비로 측정된 건을 자동 제외하지 않습니다.',
    viewCalibrationExpired: '검교정 만료만 분리해 보기',
  },
  /* 불량률 추이 패널. */
  trend: {
    pane: '불량률 추이 결과',
    panePopulation: (label: string): string => `${label} 불량률 추이 결과`,
    titlePlain: '불량률 추이',
    titlePopulation: (label: string): string => `${label} 불량률 추이`,
    failedPlain: '불량률 추이를 불러오지 못했습니다.',
    failedPopulation: (label: string): string => `${label} 불량률 추이를 불러오지 못했습니다.`,
    retry: '다시 시도',
    /** 불량 분석의 빈 칸 문구는 하나로(사용자 2026-10-30). */
    empty: '표시할 데이터가 없습니다',
    series: '불량률',
    caption: (title: string): string => `${title} 데이터`,
    columns: {
      bucket: '일자',
      inspectedQty: '검사수량',
      rejectedQty: '불합격수량',
      defectRate: '불량률',
    },
    asOf: (asOf: string): string => `기준 ${asOf}`,
  },
  /*
   * 「불량 분석」 탭(사용자 2026-12-09 개선안 A + C) — 위 추이 한 줄(막대를 눌러 날을 고른다), 아래 불량 분포 목록 | 고른 불량의 기록.
   */
  analysis: {
    /** 제목 옆 — 추이는 검사 결과를, 분포는 불량 기록을 센다. 두 수가 달라 보이는 까닭을 말한다. */
    trendBasis: '검사 결과 기준',
    distributionBasis: '불량 기록 기준',
    trendViewsLabel: '불량률 추이 보기',
    trendViews: { chart: '그래프', table: '표' },
    totals: { inspected: '검사', rejected: '불합격', rate: '불량률' },
    chartLabel: '일자별 불량률',
    dayRate: (day: string, rate: string): string => `${day} 불량률 ${rate}`,
    dayNoInspection: (day: string): string => `${day} 검사 없음`,
    wholePeriod: '전체 기간 보기',
    /* 공정으로 묶었을 때의 ⓘ 설명 — 종전 경고 줄 「공정별 분포는 중복 계상될 수 있습니다.」를 풀어 썼다. */
    processTotal: {
      label: '공정별 합계',
      text: '불량코드 하나가 여러 공정에 연결돼 있으면 같은 불량이 공정마다 따로 기록될 수 있습니다. 그래서 공정별 수를 더한 값이 실제 불량 수보다 클 수 있습니다.',
    },
    groupLabel: '불량 분포 묶음 기준',
    columns: {
      category: '대분류',
      defectCode: '불량코드',
      recordCount: '건수',
      defectQty: '수량',
      share: '비중',
    },
    total: (count: string, qty: string): string => `합계 ${count}건 · 수량 ${qty}`,
    detailPane: '불량 기록',
    pickDefect: '불량을 선택하세요.',
    pickDefectHint: '목록에서 불량을 고르면 그 불량의 기록이 보입니다.',
    head: {
      label: '고른 불량',
      period: '기간',
      share: '비중',
      recordCount: '건수',
      defectQty: '수량',
    },
    records: {
      title: '불량 기록',
      caption: '불량 기록 목록',
      loading: '불량 기록을 불러오는 중',
      failed: '불량 기록을 불러오지 못했습니다.',
      retry: '다시 시도',
      empty: '불량 기록이 없습니다',
      truncated: (shown: number, total: number): string =>
        `최근 ${String(shown)}건만 표시됩니다(전체 ${String(total)}건).`,
      columns: {
        detectedAt: '검출 일시',
        source: '출처',
        itemCode: '품목코드',
        lotNo: 'LOT 번호',
        qty: '수량',
        occurrenceProcess: '발생 공정',
        result: '검사 결과',
      },
      openResult: '보기',
      openResultOf: (detectedAt: string): string => `${detectedAt} 검사 결과 보기`,
    },
    /** 불량 기록의 출처 — 서버 코드(DEFECT_RECORD_SOURCE). 모르는 코드는 코드 그대로 보인다. */
    sources: {
      FIELD: '현장',
      IQC: 'IQC',
      PQC: 'PQC',
      OQC: 'OQC',
      REPAIR: '수리',
      CLAIM: '클레임',
    },
  },
  /* 결과 분석 패널 — 불량률 추이와 불량 분포 탭. */
  tabs: {
    pane: '검사 결과 분석',
    paneTitle: '불량 분석',
    notReady: '조회 후 분석 결과가 표시됩니다.',
    /** 기간 없이 열었을 때 — 불량 분석은 기간이 있어야 집계한다. */
    needsPeriod: '불량 분석은 시작일과 종료일을 넣어 조회하세요.',
    label: '검사 결과 인사이트',
    trend: '불량률 추이',
    distribution: '불량 분포',
    distributionPane: '불량 분포 결과',
    /** 불량 기록의 출처에 수입검사가 없어 수입검사만 따로 거를 수 없다(서버 · 사용자 2026-11-02). */
    iqcDistributionUnavailable: '수입검사는 불량 분포를 따로 볼 수 없습니다.',
    groupBy: '분포 묶음 기준',
    groups: {
      defectCode: '불량코드',
      occurrenceProcess: '발생 공정',
      detectionProcess: '검출 공정',
    },
    failed: '불량 분포를 불러오지 못했습니다.',
    retry: '다시 시도',
    caption: '불량코드 분포',
    empty: '조회된 불량 내역이 없습니다.',
    columns: {
      category: '대분류',
      detail: '상세',
      recordCount: '건수',
      defectQty: '수량',
      share: '비중',
    },
    asOf: (asOf: string): string => `기준 ${asOf}`,
  },
  /* 검사 결과 상세 대화상자. */
  detail: {
    title: '검사 결과 상세',
    fieldsLabel: '검사 결과 속성',
    unknown: '미확인',
    /* 기준 미등록은 「없는 값」이다 — 「모르는 값」과 같은 말로 덮지 않는다. */
    noPlanVersion: '기준 없음',
    fields: {
      inspectionRequestNo: '의뢰번호',
      itemCode: '품목코드',
      itemName: '품목명',
      planVersion: '검사 기준 버전',
      item: '품목',
      lotNo: 'LOT 번호',
      process: '검사 공정',
      quantities: '검사/합격/불합격/보류',
      judgedQty: '판정 수량',
      judgment: '종합 판정',
      inspectionType: '검사 유형',
      inspectedAt: '검사시각/회차',
      inspector: '검사자',
      samplingMethod: '샘플링 방식',
    },
    inspectedAtWithRound: (inspectedAt: string, round: number): string =>
      `${inspectedAt} / ${String(round)}회`,
    /** 수량 카드(사용자 시안 2026-11-02). */
    /** 수량 카드 제목(사용자 시안 2026-11-02). */
    resultTitle: '검사 결과',
    qty: { inspected: '검사 수량', accepted: '합격', rejected: '불합격', held: '보류' },
    inspectedAtLabel: '검사일시',
    method: '검사 방식',
    methodValue: (sampling: string, round: number): string => `${sampling} · ${String(round)}회차`,
    /** 기준 버전 · LOT · 공정 · 검사자 · 측정 요약 · LOT 이력을 접어 둔 묶음. */
    extraTitle: '측정 결과 및 처리 이력',
    lotHistoryTitle: '처리 이력',
    /** 검사 상세 및 이력 안의 탭 묶음 이름(낭독기용). */
    extraTabs: '측정 결과 · 처리 이력',
    /** 처리 이력 표의 열 이름 — LOT 상태 화면의 이력 표와 같은 표를 쓰되 이 창에서만 바꿔 부른다(사용자 2026-11-02). */
    historyColumns: {
      occurredAt: '처리 일시',
      event: '처리 유형',
      change: '상태 변경',
      actor: '처리자',
      reason: '처리 사유',
    },
    /** 측정 대상(측정한 항목)이 없을 때 — 못 불러온 것(오류)과 구분한다. */
    summaryMissing: '측정값 없음',
    /* omf-all-around#85 — 그 회차의 불량 기록. */
    defects: {
      title: '불량 내역',
      loading: '불량 사유를 불러오는 중',
      failed: '불량 사유를 불러오지 못했습니다.',
      retryTarget: '불량 사유',
      empty: '이 회차의 불량 기록이 없습니다',
      caption: '이 회차의 불량 사유',
      columns: {
        defectCode: '불량 유형',
        qty: '수량',
        description: '설명',
      },
    },
    /* omf-all-around#85 — 그 LOT 의 부적합과 처분 판정 이력. */
    rejections: {
      title: '부적합 처리',
      numberLabel: '부적합번호',
      openedAtLabel: '발생',
      /** 판정 대기 부적합의 표식(사용자 시안 2026-11-02). */
      pendingStatus: '처분 판정 대기',
      loading: '불합격 처리 이력을 불러오는 중',
      failed: '불합격 처리 이력을 불러오지 못했습니다.',
      retryTarget: '불합격 처리',
      empty: '이 LOT 의 부적합이 없습니다',
      /** 새 방식 수입검사 — 그 의뢰의 판정 확정이 만든 부적합이 없을 때(합격 · 확정 전). */
      emptyForRequest: '이 검사의 부적합이 없습니다',
      noLot: 'LOT 이 없는 검사라 표시할 이력이 없습니다.',
      decisionsEmpty: '아직 처분 판정이 없습니다.',
      caption: (no: string): string => `${no} 처분 판정 이력`,
      columns: {
        dispositionType: '처분',
        qty: '수량',
        decidedAt: '판정일시',
        reason: '사유',
      },
    },
    lotHistoryNoLot: 'LOT 이 없는 검사라 LOT 상태 이력이 없습니다.',
    failed: '검사 상세를 불러오지 못했습니다.',
    failedRetryTarget: '검사 상세',
    retry: '다시 시도',
    retryOf: (target: string): string => `${target} 다시 시도`,
    close: '닫기',
    summaryFailed: '측정 요약을 불러오지 못했습니다.',
    summaryRetryTarget: '측정 요약',
  },
  /* 항목별 측정 결과 — 검사 결과 상세 안의 측정치 표. */
  measurement: {
    /** 검사 결과 상세 안의 측정치 표(사용자 시안 2026-11-02). */
    sectionTitle: '항목별 측정 결과',
    unknown: '미확인',
    unmeasured: '미측정',
    booleanTrue: '예',
    booleanFalse: '아니오',
    columns: {
      item: '검사 항목',
      sampleNo: '시료',
      value: '측정값',
      judgment: '판정',
      measuredAt: '측정 일시',
      calibration: '교정 상태',
    },
    itemNameUnknown: '항목 이름 미확인',
    calibrationExpired: '검교정 만료',
    calibrationNormal: '정상',
    retryOf: (target: string): string => `${target} 다시 시도`,
    calibrationFilter: '교정 상태 필터',
    all: '전체',
    calibrationOnly: '검교정 만료만',
    calibrationExclude: '검교정 만료 제외',
    failed: '측정치를 불러오지 못했습니다.',
    retryTarget: '측정치',
    caption: '검사 측정치',
    empty: '측정치가 없습니다',
    pagination: '측정치 쪽 이동',
    previous: '이전',
    next: '다음',
    position: (page: number, totalPages: number): string =>
      `${String(page)} / ${String(totalPages)}`,
  },
} as const;
