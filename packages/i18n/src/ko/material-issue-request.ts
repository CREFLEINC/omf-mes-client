/**
 * W-02-10 추가 출고 요청(수동). 표기는 #76 「출고 요청」으로 통일(피처 003, 검토 1).
 *
 * 현장이 자재를 무절차로 가져가는 대신, 부족분을 정식 출고 요청으로 경유시킨다. 대상 W/O 를
 * 고르고 BOM 소요량을 불러와 요청 수량을 정한 뒤 사유·비고를 적어 한 번에 발행한다.
 * 발행은 되돌릴 수 없다 — 이 화면에 취소 경로가 없다.
 */
export const materialIssueRequest = {
  title: '추가 출고 요청',
  /** 「출고 요청」 탭 오른쪽 칸의 작성 양식(사용자 결정 2026-12-09 — 두 탭을 합쳤다). */
  form: {
    title: '새 출고 요청',
    close: '닫기',
  },
  breadcrumbRoot: '구매 / 자재 관리',
  panes: {
    detail: '요청 작성',
    search: '조회 조건',
    workOrders: 'W/O 목록',
    target: '대상 W/O',
    lines: '요청 품목',
    reason: '사유',
    result: '요청 발행',
  },
  /** 왼쪽 W/O 목록 · 상세 머리 표의 열 이름. */
  columns: {
    workOrderNo: 'W/O 번호',
    itemCode: '품목코드',
    operation: '공정',
    orderQty: '지시수량',
    type: '유형',
  },
  formFields: {
    workOrderSearch: 'W/O 검색',
    workOrder: 'W/O',
    warehouse: '창고',
    destinationLocation: '도착 위치',
    requiredDate: '필요 일자',
    requiredTime: '필요일시',
    reason: '요청 사유',
    remarks: '비고',
  },
  placeholders: {
    workOrderSearch: 'W/O 번호를 입력하세요',
    select: '선택하세요',
    /** 필요 일자 칸의 흐린 글 — 칸이 좁아(160px) 짧게 쓴다(작업계획 조회 줄과 같은 말). */
    date: '날짜 선택',
  },
  lineTable: {
    item: '품목',
    itemLabel: (rowIndex: number): string => `${String(rowIndex)}행 품목`,
    requiredQty: 'BOM 소요',
    issuedQty: '기출고',
    shortageQty: '부족',
    requestedQty: '요청 수량',
    requestedQtyLabel: (rowIndex: number): string => `${String(rowIndex)}행 요청 수량`,
    uom: '단위',
    uomLabel: (rowIndex: number): string => `${String(rowIndex)}행 단위`,
    rowActions: '행 조작',
    /** 피처 003 — 생산 창고 공장의 두 열(screens/W-02-10.md 「바뀌는 칸」, 검토 4). */
    sourceWarehouse: '출발 생산 창고',
    remainingQty: '남은 수량',
    overRemaining: (qty: string): string => `+${qty}`,
    overRemainingLabel: (qty: string): string => `남은 수량보다 ${qty} 많음`,
    noStockedWarehouse: '재고 있는 생산 창고 없음',
  },
  actions: {
    loadShortage: 'BOM 소요량 불러오기',
    addLine: '+ 품목 추가',
    removeLine: (rowIndex: number): string => `${String(rowIndex)}행 삭제`,
    publish: '요청 발행',
    retry: '다시 시도',
  },
  actionReasons: {
    noWorkOrder: '대상 W/O 를 먼저 고르세요.',
    noDestination: '도착 위치를 고르세요. 창고를 먼저 고르면 그 창고의 위치가 나옵니다.',
    noRequestableLine: '요청 수량이 0보다 큰 품목이 하나도 없습니다.',
    noReasonOrRemarks: '사유를 고르거나 비고를 적으세요.',
    lineInvalid: '요청 품목의 입력을 확인하세요.',
    requiredAtIncomplete: '필요 일자와 시각을 함께 입력하거나 둘 다 비우세요.',
    saving: '전송 중입니다.',
    alreadyPublished: '이 W/O 앞으로 이미 발행했습니다.',
  },
  errors: {
    destinationRequired: '도착 위치를 고르세요.',
    requiredDateMissing: '필요 일자를 함께 입력하세요.',
    requiredTimeMissing: '필요 시각을 함께 입력하세요.',
    itemRequired: '품목을 고르세요.',
    uomRequired: '단위를 고르세요.',
    requestedQtyNotNumber: '숫자로 입력하세요.',
    requestedQtyNotPositive: '요청 수량은 0 이상이어야 합니다.',
  },
  warnings: {
    outsideBom: 'BOM 밖',
    outsideBomTitle: 'BOM 에 없는 품목이 있습니다',
    outsideBomCount: (count: number): string =>
      `BOM 에 없는 품목이 ${String(count)}건 있습니다. 투입할 때 오투입으로 걸릴 수 있습니다.`,
    /** 같은 W/O 로 이미 낸 요청 — 한 줄(사용자 지시 2026-12-09 「띠를 한 줄로」). 앞 두 건만 적고 나머지는 「외 N건」. */
    existingRequests: (count: number, list: string): string =>
      `이 W/O 로 이미 낸 요청 ${String(count)}건: ${list}`,
    existingRequestItem: (issueRequestNo: string, status: string): string =>
      `${issueRequestNo} ${status}`,
    existingRequestsMore: (rest: number): string => `외 ${String(rest)}건`,
    /** 왼쪽 요청 목록을 이 W/O 로 거른다 — 작성 양식은 그대로 둔다. */
    existingRequestsShow: '목록에서 보기',
  },
  values: {
    empty: '—',
    workOrderType: (code: string): string => `유형 ${code}`,
    workOrderOption: (workOrderNo: string, operation: string, itemCode: string): string =>
      `${workOrderNo} · ${operation} · ${itemCode}`,
    orderQty: (qty: string, uom: string): string => `지시수량 ${qty} ${uom}`,
  },
  codes: {
    reasonEmpty: '선택할 사유가 없습니다.',
    reasonFailed: '사유 목록을 불러오지 못했습니다.',
  },
  filters: {
    lookupFailed: '선택지를 불러오지 못했습니다.',
    lookupTruncated: '선택지가 앞쪽 일부만 보입니다. 검색어로 좁히세요.',
    workOrderTruncated: '검색 결과가 앞쪽 일부만 보입니다. 검색어로 좁히세요.',
  },
  loading: {
    shortage: 'BOM 소요량을 불러오는 중',
  },
  empty: {
    noWorkOrderTitle: 'W/O 를 고르세요',
    noWorkOrderDescription: '위 W/O 칸에서 고르면 요청 품목과 사유를 적을 수 있습니다.',
    noWorkOrderOption: '검색 결과가 없습니다.',
    noLinesTitle: '요청할 품목이 없습니다',
    noLinesDescription: 'BOM 소요량을 불러오거나 품목을 직접 추가하세요.',
    /** 불러왔는데 이 W/O 공정에 걸린 BOM 자재가 없다 — 눌러도 아무 일이 없는 것처럼 보이지 않게. */
    noBomLinesTitle: '이 공정에 걸린 BOM 자재가 없습니다',
    noBomLinesDescription: '품목을 직접 추가하세요.',
  },
  notes: {},
  result: {
    title: '출고 요청을 발행했습니다',
    issueRequestNo: (no: string): string => `요청번호: ${no}`,
    statusCode: (code: string): string => `상태: ${code}`,
    lineCount: (count: number): string => `품목 ${String(count)}건`,
    /** 생산 창고 공장 — 창고별로 나눈 결과(screens/W-02-10.md 「발행 흐름」). */
    splitTitle: (count: number): string =>
      count > 1
        ? `출고 요청 ${String(count)}장을 발행했습니다. 출발 생산 창고별로 나눴습니다`
        : '출고 요청을 발행했습니다',
    overrideNote: '예정분을 가져간 요청에 부족이 표시되고 이력이 남았습니다.',
    unsourcedNote: '부족 목록의 그 행이 「보충 요청됨」으로 바뀝니다.',
  },
  /** 피처 003 — 출발 생산 창고(검토 4) · 예정 재고 경고(US4-7 · US4-8). */
  sourceWarehouse: {
    none: '이 공장에 사용 중인 생산 창고가 없어 요청할 수 없습니다. 창고·위치에서 창고 유형을 생산창고로 지정하세요.',
    label: '출발 생산 창고',
    auto: '자동',
    autoHelp: (count: number): string =>
      `연결한 생산 창고 ${String(count)}곳 중 자재마다 재고가 있고 쓸 수 있는 양이 가장 많은 곳에서 냅니다. 같으면 오래된 재고가 있는 곳입니다. 창고가 다르면 요청이 창고별로 나뉩니다.`,
    fixedHelp: (warehouse: string): string => `모든 품목을 ${warehouse}에서 냅니다.`,
    destination: '입고지(생산 현장)',
    destinationHelp: '비우면 라인의 생산 현장으로 채웁니다.',
  },
  reasonHelp:
    '긴급 대응과 부족 보충은 남은 수량이 모자라면 경고를 확인한 뒤 다른 요청의 예정분을 가져갈 수 있습니다. 그 밖의 사유는 남은 수량까지만 요청할 수 있습니다.',
  prefilled: '부족에서 연 요청입니다. W/O, 품목, 수량, 사유를 채웠습니다.',
  override: {
    title: '다른 W/O 의 출고 예정분을 가져갑니다',
    body: '남은 수량보다 많이 요청했습니다. 그래도 요청하면 아래 요청의 예정분을 가져가고, 그 요청에 부족이 표시됩니다.',
    /** 가져갈 예정분이 없다(가져갈 수량 0, 영향받는 요청 없음) — G2 7. */
    shortTitle: '남은 수량보다 많습니다',
    shortBody: '요청하면 남은 수량까지만 출고되고 나머지는 부족으로 남습니다.',
    blockedTitle: '남은 수량이 없어 요청할 수 없습니다',
    blockedBody:
      '이 사유로는 남은 수량까지만 요청할 수 있습니다. 긴급 대응이나 부족 보충만 다른 요청의 예정분을 가져갈 수 있습니다.',
    noStockedBody:
      '재고 있는 생산 창고가 없는 자재가 있어 요청할 수 없습니다. 생산 창고를 채운 뒤 요청하세요.',
    tableLabel: '넘는 품목',
    columns: {
      itemCode: '품목코드',
      itemName: '품목명',
      warehouse: '생산 창고',
      requested: '요청',
      free: '남은 수량',
      take: '가져갈 수량',
      affected: '영향받는 요청',
    },
    noStockedWarehouse: '재고 있는 생산 창고 없음',
    /** 서버는 이런 줄이 있으면 늘 다시 409 를 낸다 — 줄을 빼야 요청할 수 있다. */
    noStockedRow: '재고 있는 생산 창고 없음 — 이 줄을 빼야 요청할 수 있습니다',
    noStockedTitle: '재고 있는 생산 창고가 없는 품목이 있습니다',
    noStockedRemoveBody:
      '재고 있는 생산 창고가 없는 품목은 이 요청에 넣을 수 없습니다. 그 줄을 지운 뒤 다시 요청하세요. 생산 창고를 채운 뒤에는 그 품목도 요청할 수 있습니다.',
    affected: (requestNo: string, workOrderNo: string, date: string): string =>
      `${requestNo} (${workOrderNo}, ${date})`,
    fix: '수량 다시 고치기',
    submit: '그래도 요청',
  },
  /** [요청 발행] 확인 팝업(#360) — 사실 상자는 화면에 이미 있는 값만 되보인다. */
  confirm: {
    title: '출고 요청을 발행할까요?',
    workOrder: '대상 W/O',
    warehouse: '창고',
    destination: '도착 위치',
    requiredAt: '필요일시',
    lines: '요청 품목',
    lineCount: (count: number): string => `${String(count)}건`,
    submit: '요청 발행',
  },
  status: {
    WAITING: '대기',
    RELEASED: '배포',
    IN_PROGRESS: '진행',
    DONE: '완료',
    CANCELLED: '취소',
  } as Record<string, string>,
} as const;
