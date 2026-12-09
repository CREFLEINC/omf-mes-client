/**
 * W-04-01 출하작업지시 생성(ERP S/O 로 편성하거나 ERP S/O 없이 생성).
 *
 * 좌측은 고객사 출하지시서(SalesOrder) 목록, 우측은 출하작업지시(ShipmentRequest) 편성 폼이다.
 * 지시서를 고르면 「지시서 경유」 모드(고객·납품처 잠김·라인 고정)가 되고, 지시서 없이
 * 「단독 생성」을 누르면 전부 직접 입력한다. 두 모드가 `POST /logistics/shipment-requests`
 * 하나를 공유한다 — `salesOrderId`를 비우면 단독 생성이다.
 */
export const shipmentRequestCreate = {
  title: '출하작업지시 생성',
  panes: {
    source: 'ERP S/O 목록',
    header: '출하작업지시 정보',
    lines: '출하작업지시 라인',
  },
  filters: {
    customer: '고객',
    periodFrom: '주문 시작일',
    periodTo: '주문 종료일',
    unassignedOnly: '미편성만',
    /** 끄면(기본) 취소된 S/O 를 숨긴다(사용자 지시 2026-12-10). */
    includeCancelled: '취소 포함',
    search: '조회',
    reset: '초기화',
    all: '전체',
    lookupFailed: '선택지를 불러오지 못했습니다.',
    lookupTruncated: '선택지가 앞쪽 일부만 보입니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
    chipCustomer: (value: string): string => `고객: ${value}`,
    chipPeriod: (from: string, to: string): string => `주문일: ${from} ~ ${to}`,
    chipUnassignedOnly: '미편성만',
    chipRemoveCustomer: '고객 조건 제거',
    chipRemovePeriod: '주문일 조건 제거',
    chipRemoveUnassignedOnly: '미편성만 조건 제거',
  },
  table: {
    salesOrderNo: 'ERP S/O',
    customer: '고객',
    orderDate: '주문일',
    status: '상태',
    selectRow: (label: string): string => `${label} 선택`,
  },
  /** S/O 출하 진행(서버 `shipStatusCode`) — 목록 상태 칸 · 머리 표 칩. 모르는 코드는 받은 그대로. */
  shipStatus: {
    NOT_STARTED: '출하 전',
    PARTIAL: '일부 출하',
    COMPLETED: '출하 완료',
    CANCELLED: '취소',
  },
  /** S/O 편성 상세 머리 표(사용자 결정 2026-12-08 안 A). */
  detailHead: {
    label: 'ERP S/O 편성 정보',
    salesOrderNo: 'S/O 번호',
    shipStatus: '출하 진행',
    orderDate: '주문일',
    erpOrderType: 'ERP 주문 유형',
  },
  pageNav: {
    label: '쪽 이동',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / 전체 ${String(total)}건`,
    totalOnly: (total: number): string => `전체 ${String(total)}건`,
  },
  actions: {
    prevPage: '이전',
    nextPage: '다음',
    goFirstPage: '첫 쪽으로',
    startStandalone: 'ERP S/O 없이 생성',
    addLine: '라인 추가',
    /** S/O 줄 하나를 창고별 지시서 줄로 나눈다(피처 012 FR-005). */
    splitLine: '나누기',
    splitLineLabel: (rowIndex: number): string => `${String(rowIndex)}행 나누기`,
    removeSplitLine: (rowIndex: number): string => `${String(rowIndex)}행 나눈 줄 삭제`,
    submit: '출하작업지시 편성',
    /** ERP S/O 없이 생성 팝업의 [취소](#360). */
    cancel: '취소',
  },
  /** ERP S/O 없이 생성 팝업(#360) — 본문 상세 자리 대신 팝업에서 입력한다. */
  dialog: {
    /** 단추를 누르면 곧바로 출하작업지시가 만들어진다(편성 단계 없음) — 제목 · 단추 · 알림을 「생성」으로 맞춘다(#360). */
    standaloneTitle: '출하작업지시 직접 생성',
    submit: '출하작업지시 생성',
    requestedShipDate: '출하 요청일',
    lines: '출하 품목',
    addLine: '품목 추가',
    inspection: '검사 요청',
    rowActions: '관리',
    removeLine: '품목 행 삭제',
    resultTitle: '출하작업지시를 생성했습니다',
  },
  fields: {
    businessUnit: '사업부',
    customer: '고객',
    shipToPartner: '납품처',
    requestedShipDate: '출하요청일',
    /** 고르기 전 선택칸의 흐린 문구(#360). */
    businessUnitPlaceholder: '사업부를 선택하세요',
    customerPlaceholder: '고객을 선택하세요',
    shipToPartnerPlaceholder: '납품처를 선택하세요',
  },
  lineTable: {
    /** 편성 상세 표 제목 줄(안 A). */
    title: '출하 품목',
    lineCount: (count: number): string => `${String(count)}줄`,
    lineNo: 'No',
    itemCode: '품목코드',
    itemName: '품목명',
    /** 표 제목 줄 오른쪽 — 모든 줄의 출고 창고를 한 번에 바꾼다. */
    warehouseAll: '출고 창고 모두',
    warehouseAllPlaceholder: '골라서 모두 바꾸기',
    inspectionAll: '모든 줄 출하검사 대상',
    /** 한 줄 표의 좁은 수량 머리(안 A). */
    requestedQtyShort: '요청',
    allocatedQtyShort: '배정',
    availableQtyShort: '가용',
    item: '품목',
    itemLabel: (rowIndex: number): string => `${String(rowIndex)}행 품목`,
    /** 아직 고르지 않은 줄 — 찾기 선택칸의 흐린 문구(#360). 누르면 품목 선택 팝업이 열린다. */
    itemUnpicked: '품목을 선택하세요',
    uom: '단위',
    uomLabel: (rowIndex: number): string => `${String(rowIndex)}행 단위`,
    /** 단위 칸이 좁아 짧게(#360). */
    uomPlaceholder: '선택하세요',
    requestedQty: '요청 수량',
    requestedQtyLabel: (rowIndex: number): string => `${String(rowIndex)}행 요청 수량`,
    availableQty: '가용 수량',
    allocatedQty: '배정 수량',
    allocatedQtyLabel: (rowIndex: number): string => `${String(rowIndex)}행 배정 수량`,
    inspection: '검사',
    inspectionLabel: (rowIndex: number): string => `${String(rowIndex)}행 출하검사 대상`,
    /**
     * 검사를 켰는데 그 품목에 출하 요청일 기준 OQC 검사 기준(확정 버전)이 없다 — 편성하면 서버가 검사를 생략으로 남긴다
     * (omf-all-around#366 · 사용자 결정 2026-12-09 안 A). 「기본 생략」 기준은 알리지 않는다.
     */
    inspectionPlanMissing: '기준 없음',
    rowActions: '행 조작',
    warehouse: '출고 창고',
    warehouseLabel: (rowIndex: number): string => `${String(rowIndex)}행 출고 창고`,
    /** 사업부를 고르기 전 — 창고 칸이 잠긴다(US1-2). */
    warehouseNeedsBusinessUnit: '사업부를 먼저 고르세요',
    warehousePlaceholder: '출고 창고를 선택하세요',
    /** 사업부를 바꿔 비운 줄(FR-004). */
    warehouseReselect: '다시 고르세요',
    /** 「WH10 · SALES WH」 — ERP 창고 코드와 맞대 볼 수 있게 코드를 붙인다(안 A). */
    warehouseOption: (warehouseCode: string, warehouseName: string): string =>
      `${warehouseCode} · ${warehouseName}`, // ui-check-ignore: C-13 고객 · 품목과 같은 「코드 · 이름」 선택지 표기(출하작업지시 상세 안 A)
    warehouseGroup: (businessUnitName: string): string =>
      `${businessUnitName} 활성 창고(불량창고 제외)`,
    splitRowLabel: (source: string): string => `나눈 줄 (${source})`,
    salesOrderLineRef: (salesOrderNo: string, lineNo: number): string =>
      `${salesOrderNo} ${String(lineNo)}행`,
    /** 나눈 줄 묶음 끝 합계(FR-005). */
    splitTotal: (source: string, remaining: number, total: number, parts: string): string =>
      `${source} 잔여 ${String(remaining)}, 나눈 줄 합 ${String(total)} (${parts})`,
    splitPart: (warehouseName: string, qty: number): string => `${warehouseName} ${String(qty)}`,
  },
  values: {
    empty: '—',
    unknown: '알 수 없음',
    referenceLoading: '이름 불러오는 중',
    referenceFailed: '이름을 불러오지 못했습니다',
    availableQtyLoading: '조회 중',
    availableQtyFailed: '조회 실패',
    erpNotMatched: '—',
  },
  errors: {
    businessUnitRequired: '사업부를 고르세요.',
    warehouseRequired: '출고 창고를 고르세요.',
    splitOverRemaining: (total: number, remaining: number, parts: string): string =>
      `나눈 줄 합 ${String(total)} 이 S/O 잔여 수량 ${String(remaining)} 을 넘습니다 — ${parts}. 한쪽을 줄이세요.`,
    customerRequired: '고객을 선택하세요.',
    shipToPartnerRequired: '납품처를 선택하세요.',
    requestedShipDateRequired: '출하요청일을 입력하세요.',
    requestedQtyNotPositive: '요청 수량은 0보다 커야 합니다.',
    qtyNotNumber: '숫자로 입력하세요.',
    allocatedQtyNegative: '배정 수량은 0 이상이어야 합니다.',
    allocatedQtyOverRequested: (requestedQty: number): string =>
      `배정 수량은 요청 수량(${String(requestedQty)}) 을 넘을 수 없습니다.`,
  },
  actionReasons: {
    saving: '전송 중입니다.',
    alreadySubmitted: '이미 편성했습니다.',
    noTarget: '먼저 ERP S/O 를 고르거나 [ERP S/O 없이 생성]을 누르세요.',
    noAllocatedLine: '배정 수량이 1 이상인 라인이 하나도 없습니다.',
    lineInvalid: '라인 입력을 확인하세요.',
    /*
     * ⛔ **아직 안 채운 칸은 줄마다 붉게 적지 않는다**(사용자 지시 2026-09-18) — 라인을 막 추가한
     *    사람에게 경고가 먼저 서면 아무것도 안 했는데 잘못한 것처럼 읽힌다. 대신 막는 사유를
     *    편성 단추 옆에 한 번 적는다.
     */
    lineIncomplete: '라인의 품목·단위·요청 수량을 채우세요.',
    headerIncomplete: '필수 항목을 입력하세요.',
    requestedShipDateMissing: '출하 요청일을 고르세요',
    businessUnitMissing: '사업부를 고르세요',
    splitOverRemaining: (refs: string): string => `S/O 잔여 수량을 넘는 줄이 있습니다: ${refs}`,
    /** 줄 번호를 늘어놓지 않고 개수만 — 빈 칸은 표에서 붉은 바탕으로 보인다(안 A). */
    warehouseMissing: (count: number): string => `출고 창고를 고르세요: ${String(count)}줄`,
  },
  notes: {
    requestedQtyFixed: '요청 수량은 ERP S/O 잔여 수량으로 자동 채워지며 고칠 수 없습니다.',
    /* 출고 창고 칸 머리 ⓘ(관리웹 정리 시안 A — 늘 보이는 규칙 문장은 ⓘ 로). */
    warehouseRule: '출고 창고는 고른 사업부의 활성 창고만 고를 수 있습니다(불량창고 제외).',
    addLineWarehouse:
      '새 줄의 출고 창고는 첫 줄 창고로 채웁니다. 같은 품목을 두 창고에서 내려면 줄을 따로 담습니다.',
    erpUnmatched: 'ERP S/O 없이 생성한 작업지시에는 ERP S/O 번호가 없습니다.',
    networkUnconfirmed: '응답을 받지 못했습니다. 반영됐는지 목록에서 확인한 뒤 다시 시도하세요.',
  },
  /** 사업부를 바꿔 다른 사업부 창고를 고른 줄을 비웠을 때(FR-004 · US1-7). */
  warehouseCleared: {
    title: (count: number): string => `사업부를 바꿔 출고 창고 ${String(count)}줄을 비웠습니다`,
    description: (businessUnitName: string): string =>
      `노란 줄의 출고 창고를 ${businessUnitName} 의 창고로 다시 고르세요.`,
  },
  /** 편성 상세 아래 단추 줄(안 A) — 늘 보인다. */
  actionBar: {
    summary: (count: number, qty: string): string =>
      qty === '' ? `${String(count)}줄` : `${String(count)}줄 · 배정 합 ${qty}`, // ui-check-ignore: C-13 안 A 확정 표기 「27줄 · 배정 합 4,103 EA」
    shortage: (count: number): string => `가용 부족 ${String(count)}줄`,
    /** 검사를 켰지만 OQC 검사 기준이 없어 생략될 줄 수(사용자 결정 2026-12-09 안 A). */
    inspectionSkipped: (count: number): string => `검사 생략 ${String(count)}줄`,
  },
  /** 편성 · 생성 단추를 누를 때 기준 없는 품목을 한 번 더 확인받는 창(사용자 결정 2026-12-09 안 B). */
  inspectionSkip: {
    title: '출하검사 생략',
    description: '아래 품목은 OQC 검사 기준이 없어 출하검사가 생략됩니다.',
    itemCode: '품목코드',
    itemName: '품목명',
    allocatedQty: '배정',
    /** 생략 의뢰는 편성 때 한 번 서고 다시 판정하지 않는다(서버 `writeOqcRequests`). */
    note: '나중에 검사 기준을 등록해도 이 출하작업지시에는 적용되지 않습니다.',
    cancel: '취소',
    confirm: '생략하고 편성',
    /** ERP S/O 없이 생성 팝업 — 그 단추가 「생성」이다. */
    confirmStandalone: '생략하고 생성',
  },
  /** 편성할 수 없는 S/O — 표 자리에 한 줄. */
  blocked: {
    cancelled: 'ERP 에서 취소된 S/O 라 편성할 수 없습니다.',
    noRemaining: '남은 수량이 없어 편성할 줄이 없습니다.',
  },
  shortage: {
    title: (count: number): string => `가용 재고 부족 · ${String(count)}개 품목`,
    description: '배정 수량을 조정하거나 현재 수량으로 진행할 수 있습니다.',
    /** 줄 배정 수량 칸 아래 — 「1 EA 부족」. */
    rowNote: (qty: number, uom: string): string =>
      `${String(qty)}${uom === '' ? '' : ` ${uom}`} 부족`,
  },
  result: {
    title: '출하작업지시를 편성했습니다',
    shipmentRequestNo: (no: string): string => `작업지시번호: ${no}`,
    lineCount: (count: number): string => `라인 ${String(count)}건`,
  },
  loading: {
    sourceList: 'ERP S/O 목록을 불러오는 중',
    sourceDetail: 'ERP S/O 상세를 불러오는 중',
  },
  empty: {
    noResultTitle: '조건에 맞는 ERP S/O 가 없습니다',
    noResultDescription: '조건을 바꾸거나 초기화한 뒤 다시 조회하세요.',
    beyondLastTitle: '이 쪽에는 결과가 없습니다',
    beyondLastDescription: '첫 쪽으로 이동하세요.',
    noTargetTitle: 'ERP S/O 를 고르거나 [ERP S/O 없이 생성]을 누르세요',
    noTargetDescription:
      '왼쪽 목록에서 ERP S/O 를 고르면 그 S/O 로 편성하고, ERP S/O 없이 만들려면 위 [ERP S/O 없이 생성]을 누르세요.',
  },
} as const;
