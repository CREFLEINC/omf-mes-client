/**
 * W-04-02 출하 예정 목록. 관리웹 · 조회 전용이라 쓰기 어휘가 하나도 없다.
 *
 * **「요약」 구획을 두지 않는다.** 스펙(§4-B)은 필터 전체 기준의 집계 구획을 요구하지만
 * 계약(`GET /logistics/shipment-requests`)에 집계를 실을 자리가 없다 — 계산해서 만들면
 * 공유계약 L-2(파생 값은 서버가 계산)를 화면이 스스로 어긴다. 설계 검토 요청(omf-mes#232)
 * 등록 후 이번 슬라이스는 그 구획을 뺐다.
 *
 * **「검사」 열은 서버 롤업(`shippingInspectionStatusCode`)을 그대로 옮긴다**(omf-mes#232 ·
 * omf-mes#235). `REJECTED`·`HELD` 전용 문구는 이번 슬라이스에서 두지 않는다 — 「대기」로 같이
 * 표시한다(다음 착수에서 분리).
 */
export const shipmentSchedule = {
  title: '출하 예정 목록',
  panes: {
    list: '출하 예정 목록',
    fulfillmentPlant: '출하 공장 지정',
  },
  fields: {
    /** 두 칸을 한 묶음으로 읽히게 하는 이름(사용자 지시 2026-09-22). 칸마다의 이름은 아래 둘. */
    period: '출하 기간',
    periodSeparator: '~',
    /** 값이 비었을 때 칸 안에 보이는 말 — 무엇을 고르는 칸인지 칸 스스로 말한다. */
    periodFromPlaceholder: '시작일을 선택하세요',
    periodToPlaceholder: '종료일을 선택하세요',
    periodFrom: '출하일 시작',
    periodTo: '출하일 종료',
    customer: '고객',
    shipToPartner: '납품처',
    progress: '진행 상태',
    inspection: '검사 상태',
    fulfillmentPlant: '출하 담당 공장',
  },
  actions: {
    prevPage: '이전',
    nextPage: '다음',
    goFirstPage: '첫 쪽으로',
    assignPlant: '공장 지정',
    changePlant: '변경',
    savePlant: '저장',
  },
  /** 비활성 사유·실패 사유는 그 컨트롤이나 대상의 이름으로 시작한다. */
  reasons: {
    periodRequired: '출하일 시작을 입력하세요.',
    periodInvalid: '출하일은 있는 날짜여야 합니다. 시작일과 종료일을 다시 고르세요.',
    periodReversed: '출하일 종료는 시작보다 앞설 수 없습니다.',
    referencesFailed: '고객·납품처 이름을 불러오지 못했습니다.',
  },
  loading: {
    list: '출하 예정 목록을 불러오는 중',
    detail: '출하작업지시를 불러오는 중',
  },
  /** 목록 표의 머리글. 열 구성의 근거는 screens/shipment-schedule/shipment-table.tsx에 있다. */
  table: {
    requestedShipDate: '출하일',
    shipmentRequestNo: '작업지시번호',
    customer: '고객',
    shipToPartner: '납품처',
    qty: '목표 / 피킹 / 출하',
    pickingWarehouses: '피킹 창고',
    marks: '표시',
    openDetail: (shipmentRequestNo: string): string => `${shipmentRequestNo} 상세 보기`,
    inspection: '검사',
    progress: '진행',
    fulfillmentPlant: '출하 담당 공장',
  },
  /**
   * 진행 상태 6값의 표시명.
   *
   * ⛔ **새 업무 낱말을 만들지 않는다** — 출하 처리(W-04-04)가 이미 쓰는 말을 그대로 옮겼다
   * (사용자 지시 2026-09-22). 계약이 닫은 값이라 표시명은 화면이 갖는다.
   */
  progressCodes: {
    NOT_ALLOCATED: '미편성',
    PARTIALLY_ALLOCATED: '부분 편성',
    PICKING: '피킹중',
    PICKED: '피킹 완료',
    PARTIALLY_SHIPPED: '부분 출하',
    SHIPPED: '출하 완료',
  },
  values: {
    /** 값이 없는 칸. 빈 칸으로 두면 자료가 없는 것인지 화면이 빠뜨린 것인지 구분되지 않는다. */
    empty: '—',
    unknown: '알 수 없음',
    referenceLoading: '이름 불러오는 중',
    referenceFailed: '이름을 불러오지 못했습니다',
    inspectionPending: '대기',
    inspectionPassed: '합격',
    /** 피처 010 — 목표(배정)를 넘긴 피킹. 초과는 마지막 LOT 에서만 생긴다. */
    over: (qty: number): string => `초과 ${String(qty)}`,
    /** 검사 칸은 가장 나쁜 LOT 판정 하나와 그 수(불합격 > 보류 > 미검사 > 합격). */
    judgmentRejected: (count: number): string => `불합격 ${String(count)}`,
    judgmentHeld: (count: number): string => `보류 ${String(count)}`,
    judgmentNotInspected: (count: number): string => `미검사 ${String(count)}`,
    judgmentAccepted: '합격',
    completionReady: '완료 대기',
    blocked: (count: number): string => `막힘 ${String(count)}`,
    /** #342 — 진짜 이슈는 없지만 출하요청일이 지났는데 피킹이 모자란 지시서. */
    delayed: '지연',
    replacement: (count: number): string => `LOT 교체 ${String(count)}`,
  },
  filters: {
    all: '전체',
    inspectionRequired: '대상',
    inspectionNotRequired: '대상 아님',
    lookupTruncated: '선택지가 앞쪽 일부만 보입니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
    lookupFailed: '선택지를 불러오지 못했습니다.',
    chipCustomer: (value: string): string => `고객: ${value}`,
    chipShipToPartner: (value: string): string => `납품처: ${value}`,
    chipProgress: (value: string): string => `진행: ${value}`,
    chipInspection: (value: string): string => `검사: ${value}`,
    chipRemoveCustomer: '고객 조건 제거',
    chipRemoveShipToPartner: '납품처 조건 제거',
    chipRemoveProgress: '진행 조건 제거',
    chipRemoveInspection: '검사 조건 제거',
    q: '검색어',
    qPlaceholder: '지시서 번호, 출하 번호, 고객, 품목',
    readyOnly: '완료 대기만',
    hasReplacement: 'LOT 교체 있음',
    chipQ: (value: string): string => `검색어: ${value}`,
    chipRemoveQ: '검색어 조건 제거',
    chipRemoveReadyOnly: '완료 대기 조건 제거',
    chipRemoveHasReplacement: 'LOT 교체 조건 제거',
  },
  pageNav: {
    label: '쪽 이동',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / 전체 ${String(total)}건`,
    totalOnly: (total: number): string => `전체 ${String(total)}건`,
  },
  empty: {
    noResultTitle: '조건에 맞는 출하 예정이 없습니다',
    noResultDescription: '기간을 넓히거나 조건을 줄인 뒤 다시 조회하세요.',
    /* 출하일 시작이 없어 조회 자체가 나가지 않은 상태 — 「결과 없음」과 다른 안내를 낸다. */
    notQueriedTitle: '조회할 조건을 입력해 주세요',
    notQueriedDescription: '출하일을 입력한 후 조회하면 결과가 표시됩니다.',
    beyondLastTitle: '이 쪽에는 결과가 없습니다',
    beyondLastDescription: '첫 쪽으로 이동하세요.',
  },
  /**
   * 피처 010 — 지시서 상세 창(시안 W0402-After). 보기만 한다 — 출하 완료는 POP P-04-07 에서만(FR-018).
   * ⛔ ERP 송신 여부를 보이지 않는다(출하 완료 단계 화면 · 결정 2026-11-18).
   */
  detail: {
    title: '출하 지시서 상세',
    print: '지시서 인쇄',
    close: '닫기',
    loadFailed: '출하작업지시를 불러오지 못했습니다',
    printNeedsDetail: '[지시서 인쇄]는 상세를 받은 뒤에 열립니다.',
    fields: {
      shipmentRequestNo: '작업지시번호',
      customer: '고객',
      shipToPartner: '납품처',
      salesOrder: '수주',
      shipDate: '출하일',
      fulfillmentPlant: '출하 담당 공장',
      progress: '진행',
      code: '지시서 코드',
      pickingWarehouses: '피킹 창고',
      completedShipment: '출하',
      completedBy: '완료',
    },
    /** 완료된 지시서의 출하 번호 — 출하 내역(W-04-12)의 그 출하를 연다(시안 「SH-… → 출하 내역」). */
    shipmentLink: (shipmentNo: string): string => `${shipmentNo} → 출하 내역`,
    /** 완료 줄 — 완료 시각, POP 단말, 작업자(시안 「2026-11-18 14:05 · POP-출하-01 · 김작업」). */
    completedBy: (at: string, terminal: string, worker: string): string =>
      `${at}, ${terminal}, ${worker}`,
    /** 출하 관리 코드 옆 자물쇠 — 완료 뒤에는 고칠 수 없다(FR-021). */
    codeLocked: '출하 완료 뒤에는 출하 관리 코드를 고칠 수 없습니다',
    /** 피킹 전 지시서 상세의 안내 띠(시안 W0402-After 빈 상세). */
    noLotsBanner:
      '아직 피킹한 LOT 이 없습니다. PDA 「제품 피킹」에서 LOT 라벨을 스캔하면 여기에 LOT 이 보입니다.',
    noPickingWarehouse: '아직 없음',
    /** 「진행」 옆 ⓘ — 출하 완료를 어디서 하는지(관리웹 정리 시안 A). */
    popOnly: '출하 완료는 POP 「출하 완료」에서 합니다.',
    completed: (shipmentNo: string, completedAt: string): string =>
      `POP 에서 출하 완료했습니다(${shipmentNo}, ${completedAt}). 재고 차감과 수주 출하 수량이 함께 기록됐습니다. 출하 관리 코드는 이제 고칠 수 없습니다. 취소는 「출하 내역」에서 상신합니다.`,
    /** #342 — 진짜 이슈와 정상 진행(피킹 부족, 미검사)을 함께 센다. 「이미 출하 완료」는 세지 않는다. */
    remainingTitle: (count: number): string => `출하 완료까지 남은 일 ${String(count)}건`,
    blockers: {
      PICKING_SHORT: (lineNo: string): string =>
        `피킹 부족: 라인 ${lineNo}. PDA 「제품 피킹」에서 LOT 을 더 스캔하세요.`,
      NOT_INSPECTED: (lotNo: string): string =>
        `미검사: LOT ${lotNo}. OQC 결과에 이 LOT 을 매칭해 판정을 넣으세요.`,
      REJECTED: (lotNo: string): string =>
        `불합격: LOT ${lotNo}. PDA 에서 [교체]로 빼고 다른 LOT 을 피킹하세요.`,
      HELD: (lotNo: string): string =>
        `보류: LOT ${lotNo}. OQC 재검 결과로 판정을 바꾸거나, 불합격이면 교체하세요.`,
      /** FR-028b — 푸는 경로가 없어 안내만 둔다. */
      SALES_ORDER_LINE_CANCELLED: (lineNo: string): string =>
        `수주 라인 취소: 라인 ${lineNo} 의 수주 라인이 ERP 에서 취소됐습니다. 담당자에게 문의하세요.`,
      ALREADY_COMPLETED: '이미 출하 완료한 지시서입니다.',
    },
    lines: '라인',
    lineColumns: {
      lineNo: '라인',
      itemCode: '품목코드',
      itemName: '품목명',
      inspection: '출하 검사',
      requested: '요청',
      target: '목표',
      picked: '피킹',
      over: '초과',
      shipped: '출하',
      uom: '단위',
      salesOrderLine: '수주 라인',
      salesOrderRemaining: '수주 잔량',
    },
    noSalesOrder: '수주 없음',
    salesOrderLine: (salesOrderNo: string, lineNo: number): string =>
      `${salesOrderNo}, ${String(lineNo)}`,
    /* 수주 잔량 = 수주 − 출하. 음수면 「0 + 초과 n」(ERP 는 초과 출고를 받는다 · D-16). */
    salesOrderRemaining: (remaining: number): string => String(remaining),
    salesOrderOver: (over: number): string => `0 + 초과 ${String(over)}`,
    salesOrderQty: (ordered: number): string => `수주 ${String(ordered)}`,
    salesOrderQtyShipped: (ordered: number, shipped: number): string =>
      `수주 ${String(ordered)}, 출하 ${String(shipped)}`,
    salesOrderCancelled: '수주 취소',
    /* 적치 대기 자리(PUTAWAY_STAGING) 몫 표시. */
    staging: '적치 대기',
    resultRound: (round: number): string => `결과 #${String(round)}`,
    inspectionRequired: '필요',
    inspectionNotRequired: '불필요',
    short: (qty: number): string => `부족 ${String(qty)}`,
    lotColumns: {
      lot: 'LOT',
      qty: '수량',
      portions: '창고, 위치별 몫',
      status: '상태',
      oqc: 'OQC 판정',
      code: '출하 관리 코드',
      picked: '피킹, 교체',
    },
    lotStatus: {
      PICKED: '피킹',
      REPLACED: '교체됨',
      SHIPPED: '출하됨',
    },
    oqc: {
      NOT_REQUIRED: '대상 아님',
      SKIPPED: '검사 생략',
      NOT_INSPECTED: '미검사',
      ACCEPTED: '합격',
      REJECTED: '불합격',
      HELD: '보류',
    },
    noLots: '피킹한 LOT 이 없습니다.',
    replacedAt: (at: string, nonconformanceNo: string | null): string =>
      nonconformanceNo === null ? `${at} 교체` : `${at} 교체, ${nonconformanceNo}`,
    replacements: 'LOT 교체 이력',
    replacementColumns: {
      at: '교체 시각',
      worker: '작업자',
      line: '라인',
      lot: '뺀 LOT, 수량',
      result: '근거 OQC 결과',
      nonconformance: '부적합',
      next: '다음 피킹 LOT',
    },
    noReplacements: '교체한 LOT 이 없습니다.',
    unpicks: '피킹에서 뺀 LOT',
    unpickColumns: {
      at: '뺀 시각',
      worker: '작업자',
      line: '라인',
      lot: 'LOT, 수량',
      reason: '사유',
      managementCode: '출하 관리 코드',
    },
    unpickReasons: {
      WRONG_SCAN: '잘못 스캔',
      FIFO_VIOLATION: '선입선출 어김',
      CUSTOMER_LOT_MISMATCH: '고객 지정 LOT 아님',
      OTHER: '기타',
    },
    noUnpicks: '피킹에서 뺀 LOT 이 없습니다.',
  },
  /**
   * 피처 012 — 사업부 · 줄 출고 창고 · ERP 송신 칩 · 「출하」 칸(시안 W0402-After v2). 출하 내역(W-04-12)에서 하던
   * ERP 송신 보기 · 취소 요청 · 취소 실행 · 미확정 확정을 이 화면이 맡는다(D-8 · D-9).
   */
  bu012: {
    businessUnit: '사업부',
    noBusinessUnit: '사업부 미지정',
    lineWarehouse: '출고 창고',
    warehouseUnassigned: '창고 미지정',
    warehouse: (warehouse: string, plant: string): string => `${warehouse} (${plant})`,
    /** 상세 머리 「출고 창고」 — 창고마다 그 창고의 라인 번호(시안 「완제품창고 A 1공장, 라인 1, 3」). */
    warehouseLines: (warehouse: string, lines: string): string => `${warehouse}, 라인 ${lines}`,
    warehouseUnassignedNote:
      '배포 전 만든 지시서라 지시서 공장의 불량창고 외 모든 창고에서 피킹합니다',
    erpSend: 'ERP 송신',
    erpChipsLabel: 'ERP 송신으로 거르기',
    erpAll: '전체',
    erpStatus: {
      NOT_QUEUED: '확정 전',
      PENDING: '대기',
      SENT: '보냄',
      SEND_ERROR: '송신 오류',
      NOT_SENT_NO_SALES_ORDER: '송신 안 함',
      CANCELLED: '취소됨',
    },
    erpChip: (label: string, count: number): string => `${label} ${String(count)}`,
    erpNote: '완료된 출하가 있는 지시서만 셉니다',
    erpEmptyHint: '기간을 넓히거나 ERP 송신 거르기를 풀어 보세요.',
    /** 결재함 · 옛 주소로 들어왔을 때(FR-021 · 빈 곳 ⑦). */
    fromApproval: '결재에서 열림',
    fromApprovalNote: '아래 「출하」 칸에서 취소를 처리하세요.',
    outOfPeriod: (no: string): string => `목록 기간 밖 지시서(${no})를 열었습니다`,
    linkedNotFound: '연결된 출하 지시서를 찾지 못했습니다',
    /** 「출하」 칸(FR-019 · T059). */
    section: '출하',
    sectionNote: '완료한 출하, 창고별 차감, ERP 송신, 취소',
    sectionLoading: '출하를 불러오는 중',
    sectionLoadFailed: '출하를 불러오지 못했습니다',
    goodsIssues: '창고별 차감',
    goodsIssuesNote: '출고 전표는 창고마다 하나, ERP 송신 공장은 창고의 공장',
    goodsIssueColumns: { no: '출고 전표', warehouse: '창고', plant: '공장', qty: '수량' },
    lots: 'LOT 배분',
    lotColumns: {
      lot: 'LOT',
      line: '라인',
      place: '창고',
      qty: '수량',
      oqc: 'OQC',
      code: '출하 관리 코드',
    },
    noPermission: '취소와 확정은 「출하 취소(송신 전)」 권한이 있는 사람만 합니다',
    completedBand: (shipmentNo: string, completedAt: string): string =>
      `POP 에서 출하 완료했습니다(${shipmentNo}, ${completedAt}). 재고 차감과 수주 출하 수량이 함께 기록됐습니다. 출하 관리 코드는 이제 고칠 수 없습니다. 취소는 아래 「출하」 칸에서 요청합니다.`,
    printBusinessUnit: '사업부',
    printWarehouse: '출고 창고',
  },
  /**
   * 입고 관리 짜임(사용자 결정 2026-12-09 안 A) — 위 조회 상자, 왼쪽 목록 | 오른쪽 상세. 상세는 머리 표 · 남은 일 한 줄 ·
   * 탭(출하 · 출하 품목 · 피킹 LOT · 교체 이력 · 피킹 취소).
   */
  board: {
    filters: '조회 조건',
    splitter: '목록과 상세 폭',
    listCollapse: '목록 접기',
    listExpand: '목록 펴기',
    detail: '출하작업지시 상세',
    detailTitle: '출하작업지시',
    pickTitle: '출하작업지시를 고르세요',
    pickHint: '왼쪽 목록에서 줄을 누르면 품목과 피킹 LOT 이 보입니다.',
    pickedTarget: '피킹 / 목표',
    noLotsHint: 'PDA 「제품 피킹」에서 LOT 라벨을 스캔하면 여기에 보입니다.',
    readiness: '출하 준비',
    /** 피킹이 목표를 넘은 줄 — 수량에 커서를 두면 보인다. */
    overHint: (qty: string): string => `목표보다 ${qty} 더 피킹했습니다`,
    chipErp: (value: string): string => `ERP 송신: ${value}`,
    chipRemoveErp: 'ERP 송신 조건 제거',
    head: {
      picked: '피킹',
      pickedSummary: (lots: number, picked: string, target: string, uom: string): string =>
        `LOT ${String(lots)}개, ${picked} / ${target}${uom === '' ? '' : ` ${uom}`}`,
      shipmentNo: '출하 번호',
      completed: '출하 완료',
      erp: 'ERP 송신',
      /** 줄 출고 창고가 둘 이상이면 창고마다 라인 번호. */
      warehouseLines: (warehouse: string, lines: string): string => `${warehouse} (라인 ${lines})`,
    },
    /** 남은 일 한 줄(입하/입고 작업 기록 상세의 점검 줄과 같은 자리). 해야 할 일 문장은 끝 ⓘ 에. */
    check: {
      remaining: (count: number): string => `남은 일 ${String(count)}건`,
      ready: '출하 완료 준비됨',
      readyNote: 'POP 「출하 완료」에서 지시서를 스캔하면 끝납니다',
      completed: '출하 완료',
      completedItem: '재고 차감, 수주 출하 수량 기록됨',
      completedNote: '취소는 [출하] 탭에서 요청합니다',
      notAllocated: '편성 전',
      notAllocatedNote: '출하작업지시 생성 화면에서 출고 창고와 수량을 정합니다',
      partial: '일부 편성',
      partialItem: (requested: string, allocated: string, uom: string): string =>
        `요청 ${requested} 중 ${allocated}${uom === '' ? '' : ` ${uom}`} 편성`,
      lines: (nos: string): string => `라인 ${nos}`,
      shortQty: (qty: string, uom: string): string =>
        `피킹 부족 ${qty}${uom === '' ? '' : ` ${uom}`}`,
      short: '피킹 부족',
      lots: {
        NOT_INSPECTED: (count: number): string => `미검사 LOT ${String(count)}`,
        REJECTED: (count: number): string => `불합격 LOT ${String(count)}`,
        HELD: (count: number): string => `보류 LOT ${String(count)}`,
      },
      salesOrderCancelled: '수주 라인 취소',
      /** 라인 번호 단추의 접근 이름 — 누르면 그 탭으로 간다. */
      goLines: (nos: string): string => `라인 ${nos} 출하 품목 보기`,
      goLots: (nos: string): string => `라인 ${nos} 피킹 LOT 보기`,
    },
    tabs: {
      label: '출하작업지시 내용',
      shipment: '출하',
      lines: '출하 품목',
      lots: '피킹 LOT',
      replacements: '교체 이력',
      unpicks: '피킹 취소',
    },
    columns: {
      lineNo: '라인',
      diff: '차이',
      lot: 'LOT No.',
      qty: '수량',
      place: '위치',
      oqc: 'OQC',
      code: '관리 코드',
      replacedAt: '교체',
      unpickedAt: '취소',
      worker: '작업자',
      result: '근거 OQC 결과',
      nonconformance: '부적합',
      next: '다음 LOT',
      reason: '사유',
    },
  },
  /** 피처 010 — 지시서 인쇄(시안 Print-Preview). A4 세로 · 출력 언어를 고른다. ERP 표시 없음. */
  printPreview: {
    title: '지시서 인쇄 미리 보기',
    language: '출력 언어',
    print: '인쇄',
    close: '닫기',
  },
  /** 인쇄 양식의 글 — 화면 언어와 따로 고른 출력 언어로 찍는다(ko · vi 를 둘 다 읽는다). */
  print: {
    title: '출하 지시서',
    qrLabel: '출하 지시서 코드 QR',
    scanHint: 'POP 「출하 완료」에서 이 QR 을 스캔하세요.',
    shipmentRequestNo: '지시서 번호',
    customer: '고객',
    shipToPartner: '납품처',
    shipDate: '출하일',
    fulfillmentPlant: '출하 담당 공장',
    salesOrder: '수주',
    printedBy: '인쇄',
    items: '품목',
    lineNo: '라인',
    item: '품목',
    target: '목표',
    picked: '피킹',
    uom: '단위',
    inspection: '출하 검사',
    inspectionRequired: '필요',
    inspectionNotRequired: '불필요',
    lots: '피킹 LOT(인쇄 시점)',
    lot: 'LOT',
    qty: '수량',
    places: '창고, 위치',
    managementCode: '출하 관리 코드',
    oqc: 'OQC 판정',
    oqcStatus: {
      NOT_REQUIRED: '—',
      SKIPPED: '검사 생략',
      NOT_INSPECTED: '미검사',
      ACCEPTED: '합격',
      REJECTED: '불합격',
      HELD: '보류',
    },
    /** 라인마다 피킹 LOT 아래 합계 줄(시안 「합계 110 · 초과 10」). */
    lineTotal: (total: number, over: number): string =>
      over > 0 ? `합계 ${String(total)}, 초과 ${String(over)}` : `합계 ${String(total)}`,
    noLots: '아직 피킹한 LOT 이 없습니다.',
    signatures: ['작성', '피킹', '출하 검사', '출하 확인'],
    printedAt: (value: string): string => `인쇄 ${value}`,
    /** 머리 표 「인쇄」 칸 — 인쇄 시각과 인쇄한 사람(관리웹 · 세션 사용자, 시안). */
    printedByValue: (at: string, user: string): string => `${at}, 관리웹 ${user}`,
    /** 아래 안내 문장(시안 Print-Preview). */
    footnote:
      'POP 「출하 완료」에서 위 QR 을 스캔하면 이 지시서가 열립니다. 완료할 수 있는지는 그때 지시서 상태로 정해집니다.',
  },
} as const;
