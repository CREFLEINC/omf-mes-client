/**
 * W-04-07 재작업/폐기 판정 의뢰.
 *
 * 작성 규칙 — 화면 문구에 내부 이슈 번호·업무 구분 번호·설계 문서 위치를 넣지 않는다. 뜻만 옮긴다.
 * 이 화면은 «의뢰»만 한다 — 판정은 품질 화면 몫이라 「판정」이라는 동사를 버튼에 쓰지 않는다.
 *
 * 짜임은 입고 관리와 같다(사용자 결정 2026-12-09 안 A) — 위 조회 상자, 왼쪽 「판정 대상 목록」, 오른쪽 「판정 의뢰」 한 장.
 * 부적합 등록과 판정 의뢰는 [판정 의뢰] 한 번으로 이어서 한다.
 */
export const dispositionRequest = {
  title: '재작업/폐기 판정 의뢰',
  breadcrumbRoot: '영업 / 출하 관리',
  /**
   * 부적합 상태 조건이 주소에 실려 들어왔을 때의 안내 — 통보 186 · 공유계약 L-3-2 ⑷.
   *
   * ⛔ **「없습니다」로 말하지 않는다.** 적체 관리 화면에서 빈 목록은 「미처리 건이 없다」로
   * 읽히는데, 실제로는 부를 수 없을 뿐 건은 남아 있다. 「불러올 수 없다」와 그 사유를 말한다.
   */
  periodContractBlocked:
    '부적합 상태로는 목록을 불러올 수 없습니다. 상태 조건을 비우고 조회하세요.',
  board: {
    splitter: '목록과 상세 폭',
    listCollapse: '목록 접기',
    listExpand: '목록 펴기',
  },
  panes: {
    filters: '조회 조건',
    list: '판정 대상 목록',
    detail: '판정 의뢰',
    target: '대상',
    nonconformance: '부적합',
    form: '의뢰 내용',
    decisions: '처분 목록',
  },
  fields: {
    warehouse: '창고',
    sourceCode: '원천',
    stage: '상태',
    keyword: '검색어',
    lotNo: 'LOT No.',
    itemCode: '품목코드',
    itemName: '품목명',
    qty: '수량',
    receiptNo: '입고번호',
    receivedAt: '입고일',
    partner: '거래처',
    nonconformanceNo: '부적합 번호',
    severity: '심각도',
    description: '내용',
    department: '담당 부서',
    openedAt: '등록 일시',
    requestedQty: '의뢰 수량',
    remarks: '비고',
    no: 'No',
    dispositionType: '처분',
    decisionQty: '수량',
    reason: '사유',
    decidedBy: '판정자',
    decidedAt: '판정 일시',
    followUp: '후속',
  },
  all: '전체',
  keywordPlaceholder: 'LOT 번호, 입고번호, 품목',
  /** 값 목록이 서버에서 오는 칸이 비었을 때 — 선택지를 지어내지 않는다. */
  codePlaceholder: '등록된 값 없음',
  values: {
    sourceCode: {
      RETURN: '반품',
      PRODUCT: 'OQC 불합격',
    },
    /** 목록의 상태 넷 — 한 목록에서 나온다(스펙 §5-7). */
    stage: {
      NONE: '부적합 없음',
      NOT_REQUESTED: '의뢰 전',
      PENDING_DECISION: '판정 대기',
      DECIDED: '판정 완료',
    },
    dispositionType: {
      REWORK: '재작업',
      SCRAP: '폐기',
      NORMAL: '정상',
      SORT: '선별',
      CONCESSION: '특채',
    },
    /** 처분 뒤 일(재작업 실적 · 폐기 · 재고 재등록)이 어디까지 왔는가. */
    followUp: {
      NOT_STARTED: '대기',
      PARTIAL: '진행',
      COMPLETED: '완료',
    },
    unknownQty: '—',
    notAvailable: '—',
  },
  loading: '판정 대상 목록 불러오는 중',
  empty: {
    title: '판정 대상이 없습니다',
    description: '조건을 바꿔 다시 조회하세요',
    beyondTitle: '이 쪽에는 대상이 없습니다',
    beyondDescription: '첫 쪽으로 돌아가세요',
  },
  actions: {
    selectRow: (lotNo: string): string => `${lotNo} 선택`,
    request: '판정 의뢰',
    clear: '입력 지우기',
    goFirstPage: '첫 쪽으로',
    checkOutcome: '결과 확인',
    goDecision: '판정 화면으로',
    openDecision: '판정 결과 보기',
    reinstate: '재고 재등록',
  },
  target: {
    noneTitle: '판정 대상을 고르세요',
    noneDescription: '왼쪽 목록에서 줄을 누르면 여기에서 판정을 의뢰합니다',
    loading: '부적합 상세 불러오는 중',
    notFound: '부적합을 찾을 수 없습니다',
    notFoundDescription: '목록을 새로 조회한 뒤 다른 대상을 선택하세요',
    lotCount: (count: number): string => `LOT ${String(count)}건`,
  },
  form: {
    severityPlaceholder: '선택',
    departmentNone: '지정하지 않음',
    /** A-12 — 판정자가 이 문장만 읽고 정한다. 형식을 화면이 유도한다. */
    descriptionHelp:
      '무엇이, 어디가, 얼마나 잘못됐는지 적어 주세요. 판정자가 이 문장을 보고 정합니다.',
    descriptionPlaceholder: '예) 외관 스크래치, 상단 모서리, 200개 중 40개 육안 확인',
    qtyHelp: (max: string, uom: string): string => `1 이상 ${max} ${uom} 이하로 입력하세요.`,
    qtyRequired: '의뢰 수량을 입력하세요',
    qtyNotNumber: '숫자로 입력하세요',
    qtyTooSmall: '1 이상이어야 합니다',
    qtyExceeds: (max: string): string => `대상 수량 ${max}을(를) 넘을 수 없습니다`,
    remarksPlaceholder: '판정자에게 전할 말',
    /** 부적합은 등록됐는데 의뢰가 실패했다 — 남은 일만 말한다. */
    registeredOnly: (nonconformanceNo: string): string =>
      `부적합 ${nonconformanceNo}은(는) 등록됐습니다. [판정 의뢰]만 다시 누르세요.`,
    success: '판정을 의뢰했습니다',
    /** 저장 409의 구조화 문구 — 서버 `message` 원문을 그대로 옮기지 않는다. */
    conflict: {
      invalidState: '부적합 상태가 바뀌어 의뢰할 수 없습니다. 다시 불러온 뒤 확인하세요.',
      qtyExceeded: '의뢰할 수 있는 수량을 넘었습니다. 다시 불러온 뒤 수량을 확인하세요.',
    },
  },
  /** 바닥 점검 줄 — 지금 의뢰할 수 있는가, 없으면 무엇이 남았는가. 한 번에 하나만 말한다. */
  check: {
    label: '의뢰 점검',
    noSeverity: '심각도를 고르세요',
    noDescription: '내용을 입력하세요',
    noQty: '의뢰 수량을 입력하세요',
    qtyError: '의뢰 수량 오류',
    severityPending: '등록된 심각도가 없어 의뢰할 수 없습니다',
    noLot: 'LOT이 하나인 대상만 의뢰할 수 있습니다',
    detailLoading: '부적합 상세를 불러오는 중입니다',
    detailFailed: '부적합 상세를 불러오지 못해 의뢰할 수 없습니다',
    unknownStage: (statusCode: string): string =>
      `부적합 상태(${statusCode})를 알 수 없어 의뢰할 수 없습니다`,
    ready: (qty: string, uom: string): string => `판정 의뢰 ${qty} ${uom}`.trim(),
    severity: (name: string): string => `심각도 ${name}`,
    shortDescription: '내용이 짧습니다',
    handoff: '품질 관리로 넘어갑니다',
    saving: '판정을 의뢰하는 중입니다',
    uncertain:
      '앞선 의뢰의 결과를 모릅니다. [결과 확인]으로 다시 읽은 뒤 이어서 하세요. 그냥 다시 누르면 두 번 등록될 수 있습니다.',
    pending: '판정 대기',
    pendingWhere: '품질 관리 › 검사 조회·판정 › OQC (출하검사)에서 판정합니다',
    decided: '판정 완료',
    decisionQty: (type: string, qty: string, uom: string): string => `${type} ${qty} ${uom}`.trim(),
  },
  confirm: {
    title: '판정 의뢰',
    item: '품목',
    /** 부적합이 아직 없는 대상 — 등록과 의뢰를 이어서 한다. */
    registerAndRequest: '부적합을 등록하고 품질 관리에 판정을 의뢰합니다.',
    requestOnly: '품질 관리에 판정을 의뢰합니다.',
    irreversible: '되돌릴 수 없습니다',
    submit: '의뢰',
  },
  result: {
    loading: '처분 목록 불러오는 중',
    empty: '아직 판정 결과가 없습니다',
    approvalPending: '결재 진행',
  },
} as const;
