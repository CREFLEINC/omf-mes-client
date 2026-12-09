/**
 * W-02-13 자재 기준 생산 추적 · W-02-14 제품 기준 역추적(피처 015, omf-all-around#355) — 두 화면이 같은 틀
 * (`patterns/trace-tree`)을 쓴다. 방향마다 다른 문구는 `material`·`product` 에, 같은 문구는 그 밖에 둔다.
 */
const num = (value: number): string => value.toLocaleString('ko-KR');

export const traceTree = {
  material: {
    title: '자재 기준 생산 추적',
    scanLabel: 'LOT 번호',
    scanPlaceholder: '자재 LOT, 입하 LOT, 공급사 LOT',
    partner: '공급사',
    /** 상대 선택 칸의 흐린 문구 — 조회 줄 선택칸 폭(176px)에 잘리지 않는 길이. */
    partnerPlaceholder: '선택하세요',
    partnerRequired: '공급사를 선택하세요',
    period: '입하일',
    recentDate: '최근 투입',
    /** 날짜 칸이 빌 때 — 스캔 목록에는 투입 전 LOT 도 들어온다. */
    noDate: '투입 전',
    conditionDate: '입하일',
    conditionFoot: '입하일 최근 순으로 100개씩 불러옵니다. 아직 투입되지 않은 LOT 도 나옵니다.',
    conditionEmptyHint: '공급사나 입하일을 바꿔 보세요.',
    pickHint:
      '선택한 자재가 어떤 제품이 되어 어느 고객에게 출하되었는지 보여 줍니다.',
    notFoundHint: '이 공장의 자재 관리 LOT, 입하 LOT, 공급사 LOT 번호인지 확인하세요.',
    otherTitle: '제품 LOT 번호입니다',
    otherBody: '제품에서 원인 자재를 찾으려면 제품 기준 역추적에서 여세요.',
    otherOpen: '제품 기준 역추적에서 열기',
    endTitle: '영향 제품 LOT',
    endEmpty: '아직 생산에 투입되지 않았습니다',
    endNote:
      '반제품은 다음 W/O 에 다 투입되면 여기 서지 않습니다. 출하가 둘 이상인 LOT 은 「외 n건」으로 줄이고, 내려받은 파일에는 출하마다 한 줄씩 씁니다.',
    forbidden: '관리자에게 「자재 기준 생산 추적」 권한을 요청하세요.',
  },
  product: {
    title: '제품 기준 역추적',
    scanLabel: '번호',
    scanPlaceholder: '제품 LOT, 출하번호, 시리얼',
    partner: '고객',
    /** 상대 선택 칸의 흐린 문구 — 조회 줄 선택칸 폭(176px)에 잘리지 않는 길이. */
    partnerPlaceholder: '선택하세요',
    partnerRequired: '고객을 선택하세요',
    period: '출하일',
    recentDate: '기준일',
    /** 날짜 칸이 빌 때 — 출하일도 제품 창고 입고일도 없는 LOT. */
    noDate: '출하 전',
    conditionDate: '출하일',
    conditionFoot: '출하 완료분의 배분 제품 LOT 을 출하일 최근 순으로 100개씩 보입니다.',
    conditionEmptyHint: '고객이나 출하일을 바꿔 보세요.',
    pickHint:
      '선택한 제품이 어떤 자재로 만들어졌는지 보여 줍니다.',
    notFoundHint: '출하 완료된 출하번호, 이 공장의 제품 LOT, 시리얼 번호인지 확인하세요.',
    otherTitle: '자재 LOT 번호입니다',
    otherBody: '자재가 어디로 갔는지 보려면 자재 기준 생산 추적에서 여세요.',
    otherOpen: '자재 기준 생산 추적에서 열기',
    endTitle: '투입 원자재 LOT',
    endEmpty: '투입 자재 기록이 없습니다',
    endNote:
      '반제품은 거쳐 가는 단계라 서지 않습니다. 분할 LOT 은 원래 LOT 의 공급사와 입하일을 보입니다. 원자재 LOT 이 W/O 둘에 들어갔으면 W/O 마다 한 줄입니다.',
    forbidden: '관리자에게 「제품 기준 역추적」 권한을 요청하세요.',
  },
  filterPane: '조회 조건',
  export: '엑셀 내보내기',
  periodPlaceholder: '시작일 ~ 종료일',
  period: {
    required: '기간 시작일을 선택하세요',
    invalid: '기간을 yyyy-MM-dd 로 선택하세요',
    reversed: '종료일이 시작일보다 앞섭니다',
    tooLong: '기간은 366일까지 고를 수 있습니다',
  },
  list: {
    pane: 'LOT 목록',
    recentTitle: '최근 LOT',
    scanTitle: '스캔한 LOT',
    conditionTitle: (partner: string, from: string, to: string): string =>
      `${partner} ${from} ~ ${to}`,
    caption: 'LOT 목록',
    count: (count: number): string => num(count),
    scanCount: (count: number, cap: number): string => `${num(count)} / ${num(cap)}`,
    ofTotal: (loaded: number, total: number): string => `${num(total)}개 중 ${num(loaded)}개`,
    more: (next: number, remaining: number): string =>
      next < remaining
        ? `${num(next)}개 더 보기 (남은 ${num(remaining)}개)`
        : `나머지 ${num(remaining)}개 보기`,
    columns: {
      lotNo: 'LOT 번호',
      itemCode: '품목코드',
      itemName: '품목명',
      source: '스캔 번호',
      status: '상태',
    },
    sortKinds: { CONSUMED: '투입', INBOUND: '입하', SHIPPED: '출하', RECEIVED: '입고' },
    openRow: (lotNo: string): string => `${lotNo} 계보 열기`,
    loading: 'LOT 목록을 불러오는 중',
    emptyRecent: '최근 LOT 이 없습니다',
    emptyCondition: '조건에 맞는 LOT 이 없습니다',
    loadFailed: 'LOT 목록을 불러오지 못했습니다',
    loadFailedDescription: '잠시 뒤 다시 시도하세요.',
  },
  matchedBy: {
    MATERIAL_LOT_NO: '자재 LOT',
    INBOUND_LOT_NO: '입하 LOT',
    SUPPLIER_LOT_NO: '공급사 LOT',
    PRODUCT_LOT_NO: '제품 LOT',
    SHIPMENT_NO: '출하',
    SERIAL_NO: '시리얼',
  },
  scan: {
    added: (kind: string, label: string, count: number, selected: boolean): string =>
      selected
        ? `${kind} ${label} 의 LOT ${num(count)}개를 목록에 넣고 선택했습니다`
        : `${kind} ${label} 의 LOT ${num(count)}개를 목록에 넣었습니다`,
    existing: (kind: string, label: string): string =>
      `${kind} ${label} 의 LOT 이 이미 목록에 있어 선택했습니다`,
    notFoundTitle: '찾을 수 없는 번호입니다',
    fullTitle: (cap: number): string => `목록이 가득 찼습니다 (${num(cap)}개)`,
    fullBody: (label: string, skipped: number): string =>
      `[초기화]로 비운 뒤 다시 스캔하세요. ${label} 의 LOT 중 ${num(skipped)}개를 넣지 못했습니다.`,
    truncated: (label: string, count: number): string =>
      `${label} 에 LOT 이 많아 앞 ${num(count)}개만 넣었습니다`,
    dismiss: '알림 닫기',
  },
  detail: {
    pane: '선택한 LOT',
    pickTitle: '왼쪽 목록에서 LOT 을 선택하세요',
    loading: '계보를 불러오는 중',
    loadFailed: '추적 결과를 불러오지 못했습니다',
    loadFailedDescription: '잠시 뒤 다시 시도하세요.',
    retry: '다시 시도',
    notFoundTitle: '없는 LOT 입니다',
    notFound: 'LOT 이 지워졌거나 다른 공장의 LOT 입니다. 목록에서 다른 LOT 을 선택하세요.',
    forbiddenTitle: '이 화면을 볼 권한이 없습니다',
    partialTitle: 'LOT 이 많아 일부만 보입니다',
    partialBody: (lotCap: number): string =>
      `이 LOT 에서 이어지는 LOT 이 ${num(lotCap)}개를 넘거나 단계가 너무 깊어 멈췄습니다. 표의 건수는 본 데까지만 셌습니다. 중간 반제품 LOT 번호를 눌러 그 LOT 부터 다시 보세요.`,
    partialChip: '일부',
  },
  summary: {
    label: '조회 기준 LOT',
    lotNo: 'LOT 번호',
    lotKind: 'LOT 종류',
    status: '상태',
    serial: '시리얼',
    itemCode: '품목코드',
    itemName: '품목명',
    qty: '수량',
    shipmentNo: '출하번호',
    customer: '고객',
    shippedAt: '출하일',
    shipmentQty: '출하 수량',
    customers: '출하 고객',
    customersValue: (count: number): string => `${num(count)}곳`,
    inboundLot: '입하 LOT',
    supplier: '공급사',
    supplierLot: '공급사 LOT',
    iqc: 'IQC',
    workOrders: 'W/O',
    endLots: '영향 제품 LOT',
    shipments: '출하된 LOT',
    stockLots: '재고 남은 LOT',
    rawLots: '원자재 LOT',
    suppliers: '공급사',
    suppliersValue: (count: number): string => `${num(count)}곳`,
    moreShipments: (count: number): string => `외 ${num(count)}건`,
    count: (count: number): string => num(count),
  },
  tree: {
    title: 'LOT 계보',
    caption: 'LOT 계보',
    expandAll: '전체 펼치기',
    collapseAll: '전체 접기',
    expandAllBlocked: '항목이 200개를 넘어 [전체 펼치기]를 쓸 수 없습니다.',
    bigNote:
      '항목이 많아 일부 단계만 펼쳤습니다. 같은 종류가 20개를 넘으면 묶음으로 접고, 펼치면 50개씩 보입니다.',
    columns: {
      stage: '단계',
      number: '번호',
      itemCode: '품목코드',
      itemName: '품목명',
      partner: '거래처',
      qty: '수량',
      warehouse: '창고',
      method: '매칭 방식',
      at: '일시',
      status: '상태',
      finalize: '자재 정산',
    },
    stages: {
      MATERIAL_LOT: '자재 LOT',
      SPLIT_LOT: '분할 LOT',
      SEPARATED_LOT: '분리 LOT',
      SPLIT_ORIGIN: '분할된 원래 LOT',
      SEPARATED_ORIGIN: '분리된 원래 LOT',
      WORK_ORDER: 'W/O',
      PRODUCTION_LOT: '생산 LOT',
      SEMI_LOT: '반제품 LOT',
      SHIPMENT: '출하',
      STOCK: '재고',
      SERIAL: '시리얼',
      COMPONENT_SERIAL: '부품 시리얼',
      INBOUND_LOT: '입하 LOT',
    },
    /** 공정 반제품(피처 016) 단계 이름 「반제품 LOT · 공정 10」(시안 2판 ④). */
    stageOperation: (stage: string, operationSeq: number): string =>
      `${stage} · 공정 ${String(operationSeq)}`, // ui-check-ignore: C-13 승인 시안 2판 표기 「반제품 LOT · 공정 10」(016 screens/W-02-13-W-02-14)
    /** W/O 줄 번호 뒤 공정(피처 016 · 시안 2판 ④ 「W/O WO-… · 공정 30」). */
    workOrderOperation: (operationSeq: number): string => `· 공정 ${String(operationSeq)}`, // ui-check-ignore: C-13 승인 시안 2판 표기(016 screens/W-02-13-W-02-14)
    bundle: (kind: string, count: number): string => `${kind} ${num(count)}개`,
    more: (next: number, remaining: number): string =>
      next < remaining
        ? `${num(next)}개 더 보기 (남은 ${num(remaining)}개)`
        : `나머지 ${num(remaining)}개 보기`,
    expand: (label: string): string => `${label} 펼치기`,
    collapse: (label: string): string => `${label} 접기`,
    duplicate: '위와 같음',
    cycle: '같은 LOT 이 다시 나와 더 펼치지 않음',
    located: '선택한 최종 LOT',
    openLot: (lotNo: string): string => `${lotNo} 목록에 더해 열기`,
    /** 반대쪽 화면으로 넘어가 여는 LOT(제품 기준의 자재 LOT · 2026-12-09) — 「번호 자재 기준 생산 추적에서 열기」. */
    openOther: (lotNo: string, where: string): string => `${lotNo} ${where}`,
    consumed: (qty: string): string => `투입 ${qty}`,
    produced: (qty: string): string => `실적 ${qty}`,
    received: (date: string): string => `${date} 입하`,
    depth: (depth: number): string => `깊이 ${depth}`,
    splitNote: (goodsIssueNo: string, lineNo: number | null): string =>
      lineNo === null
        ? `부분 출고 분할 ${goodsIssueNo}`
        : `부분 출고 분할 ${goodsIssueNo} ${String(lineNo)}행`,
    separatedNote: '생산 LOT 분리',
    materialNote: (parts: string): string => parts,
    supplierLotNote: (no: string): string => `공급사 LOT ${no}`,
    iqc: (name: string): string => `IQC ${name}`,
    shipped: '출하',
    /** W/O 줄 최종 마감 칩(피처 017 · screens/W-02-13-W-02-14 노트). */
    finalizeChips: { notFinalized: '정산 전', finalized: '정산 완료' },
    /** 최종 마감 전 W/O 에서 멈춘 계보 — 계보 위 경고 하나(FR-005 · 사용자 결정 2026-12-08). */
    blockedTitle: '아직 자재 정산을 하지 않은 작업지시가 있습니다',
    /** 어느 자재 LOT 이 어느 생산 LOT 에 들어갔는지는 최종 마감 때 정해진다 — 그 전에는 서버가 W/O 아래를 펼치지 않는다. */
    blockedBody: (workOrders: string, forward: boolean): string =>
      forward
        ? `${workOrders} 자재 정산 후에 생산한 LOT 이 보입니다.`
        : `${workOrders} 자재 정산 후에 사용한 자재 LOT 이 보입니다.`,
    /** W/O 번호 — 셋까지는 모두, 넘으면 「외 n건」. */
    workOrderList: (nos: readonly string[]): string =>
      nos.length <= 3
        ? nos.join(', ')
        : `${nos.slice(0, 3).join(', ')} 외 ${num(nos.length - 3)}건`,
    /** 최종 마감 매칭 간선 — 그 생산 LOT 으로 덜어 낸 자재 양(FR-020). */
    matched: (qty: string): string => `매칭 ${qty}`,
    methods: {
      FINAL_CLOSE_INPUT_ORDER: '투입 스캔 순서',
      FINAL_CLOSE_ISSUE_ORDER: '출고 순서',
      FINAL_CLOSE_WIP_CHAIN: '앞 공정 반제품',
    },
    /** 방식을 모르는 최종 마감 매칭(서버가 방식 칸을 싣지 않을 때). */
    methodUnknown: '자재 정산 매칭',
    estimated: (method: string): string => `${method} · 추정`, // ui-check-ignore: C-13 승인 시안 ④ 「투입 스캔 순서 · 추정」(017 screens/W-02-13-W-02-14)
  },
  end: {
    caption: (title: string): string => title,
    locateHint: '줄을 선택하면 계보에서 그 LOT 까지 펼칩니다',
    openRow: (lotNo: string): string => `${lotNo} 계보에서 찾기`,
    /** 끝 표 아래 — 최종 마감 전 W/O 몫은 넣지 않는다(피처 017). */
    notFinalizedForward: '자재 정산 전 작업지시의 생산 LOT 은 넣지 않습니다.',
    notFinalizedBackward: '자재 정산 전 작업지시의 자재는 넣지 않습니다.',
    /** LOT 현황 생산 LOT 투입 자재 · 자재 LOT 사용 시리얼(피처 020 FR-023 · 시안 ⑥). */
    notFinalizedInputs:
      '자재 정산 전이라 투입 자재를 볼 수 없습니다. 이 작업지시의 자재 정산을 마치면 LOT 계보로 보입니다.',
    notFinalizedSerials: '아직 자재 정산을 하지 않은 작업지시의 시리얼은 자재 정산 후에 보입니다.',
    forward: {
      lotNo: '제품 LOT',
      itemCode: '품목코드',
      itemName: '품목명',
      operation: '공정',
      fate: '현황',
      customer: '고객',
      shipmentNo: '출하번호',
      place: '창고 위치',
      wipRemaining: '남은 수량',
      shippedAt: '출하일',
      qty: '수량',
      status: '상태',
    },
    backward: {
      lotNo: '자재 LOT',
      itemCode: '품목코드',
      itemName: '품목명',
      supplier: '공급사',
      supplierLot: '공급사 LOT',
      inboundLot: '입하 LOT',
      receivedAt: '입하일',
      iqc: 'IQC',
      workOrder: '투입 W/O',
      qty: '투입량',
    },
    fates: {
      SHIPPED: '출하',
      IN_STOCK: '재고',
      PARTIAL: '출하·재고', // ui-check-ignore: C-13 엑셀 「최종 LOT」 시트 값과 같은 글(총괄 결정)
      CONSUMED_OUT: '소진',
      VOIDED: '폐기',
      /** 피처 016 — 다음 공정에 아직 투입되지 않은 반제품. */
      WIP_PENDING: '다음 공정 투입 전',
      /** 계약 값 목록에만 있다(피처 017) — 서버 최종 줄 계산은 이 값을 내지 않는다. 엑셀 「추정(최종 마감)」과 같은 글. */
      FINAL_CLOSE_ESTIMATE: '추정(자재 정산)',
    },
    count: (count: number): string => num(count),
  },
  exporting: {
    title: '엑셀 내보내기',
    body: (count: number): string =>
      `지금 목록에 보이는 LOT ${num(count)}개의 추적 결과를 한 파일로 만듭니다.`,
    partial: (loaded: number, total: number): string =>
      `조건 결과 ${num(total)}개 중 불러온 ${num(loaded)}개만 들어갑니다.`,
    confirm: '내보내기',
    cancel: '취소',
    busy: '파일을 만드는 중',
    tooMany: (cap: number): string =>
      `LOT 이 ${num(cap)}개를 넘어 내보낼 수 없습니다. 조건을 좁히세요.`,
    tooLargeTitle: 'LOT 이 너무 많아 조건을 좁혀 주세요',
    tooLarge: '계보 줄이 100,000줄을 넘어 파일을 만들지 않았습니다.',
    tooLargeScanTitle: 'LOT 이 너무 많아 대상 LOT 을 줄여 주세요',
    failedTitle: '파일을 만들지 못했습니다',
    empty: '내보낼 LOT 이 없습니다',
  },
} as const;
