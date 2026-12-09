/**
 * W-04-06 반품·클레임 입고 등록.
 *
 * 작성 규칙 — 화면 문구에 내부 이슈 번호·업무 구분 번호·설계 문서 위치를 넣지 않는다. 뜻만 옮긴다.
 * 이 화면은 «입고»만 한다 — 판정도 부적합 등록도 다른 화면 몫이라 그 동사를 버튼에 쓰지 않는다.
 *
 * 짜임은 입고 관리와 같다(사용자 결정 2026-12-09 안 A) — 위 조회 상자 · 왼쪽 원 출하 목록 · 오른쪽 반품 입고.
 */
export const returnReceipt = {
  title: '반품·클레임 입고 등록',
  breadcrumbRoot: '영업 / 출하 관리',
  panes: {
    filters: '조회 조건',
    list: '원 출하 목록',
    receipt: '반품 입고',
    head: '원 출하',
    target: '입고 정보',
    lines: '반품 LOT',
    registered: '등록한 LOT',
  },
  board: {
    splitter: '목록과 상세 폭',
    listCollapse: '목록 접기',
    listExpand: '목록 펴기',
  },
  fields: {
    customer: '고객',
    shipDateFrom: '출하 시작일',
    shipDateTo: '출하 종료일',
    keyword: '검색어',
    shipmentNo: '출하번호',
    shippedAt: '출하일',
    status: '상태',
    items: '품목',
    lots: 'LOT',
    shippedTotal: '출하 수량',
    salesOrder: '수주',
    shipmentRequest: '출하작업지시',
    sourceWarehouse: '출고 창고',
    lineNo: 'No',
    itemCode: '품목코드',
    itemName: '품목명',
    lotNo: 'LOT No.',
    shippedQty: '출하',
    returnQty: '반품 수량',
    uom: '단위',
    reason: '반품 사유',
    remarks: '비고',
    warehouse: '입고 창고',
    location: '입고 위치',
    receiptNo: '입고번호',
    lotStatus: 'LOT 상태',
  },
  all: '전체',
  keywordPlaceholder: '출하번호, 지시서 번호, 고객',
  remarksPlaceholder: '고객이 말한 내용과 상태',
  codePlaceholder: '등록된 값 없음',
  /** 값 목록이 서버에서 오는 칸이 비었을 때 — 선택지를 지어내지 않는다. */
  codePending: '등록된 값이 없습니다',
  lookupLoading: '목록을 불러오는 중입니다',
  lookupFailed: '목록을 불러오지 못했습니다',
  lookupTruncated: '목록이 잘렸습니다. 찾는 값이 없으면 검색어를 좁히세요',
  values: {
    notAvailable: '—',
    /** 목록 품목 칸 — 첫 품목코드 뒤에 나머지 품목 수. */
    moreItems: (code: string, others: number): string => `${code} 외 ${String(others)}`,
    lotCount: (lots: number): string => `LOT ${String(lots)}개`,
  },
  search: {
    periodRequired: '출하일 기간은 비울 수 없습니다',
    periodReversed: '시작일이 종료일보다 늦습니다',
    empty: '조건에 맞는 출하가 없습니다',
    emptyDescription:
      '기간을 넓히거나 검색어를 바꿔 보세요. 원 출하를 못 찾으면 [원 출하 없이 등록]을 누릅니다.',
    beyondLast: '이 쪽은 비어 있습니다. 첫 쪽으로 돌아가세요.',
    loading: '출하를 불러오는 중입니다',
  },
  actions: {
    search: '조회',
    reset: '초기화',
    selectRow: (shipmentNo: string): string => `${shipmentNo} 선택`,
    firstPage: '첫 쪽으로',
    withoutShipment: '원 출하 없이 등록',
    addLot: '추가',
    removeLine: (lotNo: string): string => `${lotNo} 줄 지우기`,
    submit: '반품 입고 등록',
    clear: '입력 지우기',
    checkOutcome: '결과 확인',
    openDisposition: '판정 의뢰로',
    registerAnother: '이어서 등록',
  },
  target: {
    noneTitle: '원 출하를 고르세요',
    noneDescription:
      '왼쪽 목록에서 줄을 누르면 출하한 LOT이 보입니다. 원 출하를 못 찾으면 [원 출하 없이 등록]을 누릅니다.',
    /** 제목 옆 — 원 출하 없이 등록하는 중. */
    direct: '원 출하 없이',
    detailLoading: '원 출하의 LOT을 불러오는 중입니다',
    noAllocations: '이 출하에는 배분된 LOT이 없습니다. [원 출하 없이 등록]으로 등록하세요.',
    cancelled: '취소된 출하는 반품 입고를 등록할 수 없습니다.',
  },
  lot: {
    label: 'LOT No.',
    placeholder: 'LOT 번호를 정확히 입력',
    notFound: (lotNo: string): string => `LOT ${lotNo}을(를) 찾지 못했습니다. 번호를 확인하세요.`,
    alreadyAdded: (lotNo: string): string => `LOT ${lotNo}은(는) 이미 줄에 있습니다.`,
    searching: 'LOT을 찾는 중입니다',
    searchFailed: 'LOT을 찾지 못했습니다. 잠시 뒤 다시 시도하세요.',
    help: '원 출하 수량을 몰라 반품 수량에 상한이 없습니다.',
  },
  lines: {
    empty: '반품할 LOT이 없습니다',
    qtyLabel: (lineNo: number): string => `${String(lineNo)}번 줄 반품 수량`,
    qtyNotNumber: '숫자가 아님',
    qtyTooSmall: '0보다 작음',
    qtyExceeds: (max: string): string => `출하 ${max} 초과`,
    /** 분할 반품은 정상이다 — 누계는 계약이 세는 축을 주지 않아 보이지 않는다. */
    partialNote:
      '돌아온 LOT만 수량을 적습니다. 빈 줄은 등록하지 않고, 같은 LOT을 나눠 반품해도 됩니다.',
  },
  form: {
    reasonPlaceholder: '선택',
    /** 입고 창고 · 입고 위치의 빈 칸 */
    warehousePlaceholder: '선택',
    warehouseHelp: '원 출하와 같은 공장의 창고만 보입니다. 불량창고가 먼저 나옵니다.',
    locationEmpty: '이 창고에는 등록된 위치가 없습니다',
  },
  /** 바닥 점검 줄 — 지금 등록할 수 있는지, 없으면 무엇이 남았는지 한 줄로 말한다. 단추 옆이라 짧게 적는다. */
  check: {
    label: '등록 점검',
    ready: (lines: number): string => `반품 ${String(lines)}줄`,
    hold: '보류(Hold)로 입고',
    notDefect: '불량창고 아님',
    noLines: '반품할 LOT이 없습니다',
    noLotYet: 'LOT 번호를 적어 줄을 추가하세요',
    noQty: '반품 수량을 한 줄 이상 입력하세요',
    lineErrors: (count: number): string => `수량 오류 ${String(count)}줄`,
    lineError: (lineNo: number, reason: string): string => `${String(lineNo)}번 줄 ${reason}`,
    noWarehouse: '입고 창고를 고르세요',
    noLocation: '입고 위치를 고르세요',
    noReason: '반품 사유를 고르세요',
    saving: '반품 입고를 등록하는 중입니다',
    uncertain:
      '앞선 등록의 결과를 모릅니다. [결과 확인]으로 다시 읽은 뒤 이어서 하세요. 그냥 다시 누르면 두 번 들어갈 수 있습니다.',
    done: '등록됨',
  },
  confirm: {
    title: '반품 입고 등록',
    shipment: '원 출하',
    noShipment: '없음 (LOT 번호로 등록)',
    destination: '입고',
    holdNote: '보류(Hold), 판정 전까지 출하와 피킹 불가',
    irreversible: '등록한 입고는 이 화면에서 되돌릴 수 없습니다.',
    submit: '등록',
  },
  outcome: {
    lines: (count: number): string => `${String(count)}줄`,
  },
  page: {
    total: (total: number): string => `총 ${String(total)}건`,
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / ${String(total)}건`,
  },
} as const;
