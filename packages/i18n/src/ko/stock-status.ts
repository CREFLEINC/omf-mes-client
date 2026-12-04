/**
 * W-01-07 재고 현황·상태 조회. 조회 전용이라 쓰기 어휘가 하나도 없다.
 *
 * **「묶는 축」을 사용자 문구에 쓰지 않는다** — 계약의 낱말(`groupBy`)이고, 화면에서는
 * 「보기」와 그 이름(품목별·LOT별·위치별)으로 말한다.
 *
 * **참조 값(창고·위치·품목·LOT·단위·소유처)의 표기가 네 갈래다** — 아직 오지 않음 ·
 * 목록에 없음 · 불러오기 실패 · **`null`이 뜻을 갖는 자리**. 넷을 뭉개면 정상 값이
 * 「알 수 없음」으로 보여 뜻이 반대로 읽힌다.
 *
 * **「(LOT 무관)」·「(자사 소유)」는 빈 값이 아니라 확정된 뜻이다.** 대시나 「알 수 없음」으로
 * 두면 자료가 빠졌거나 값이 잘못됐다는 뜻이 되어 정반대로 읽힌다.
 *
 * **화면에 설명문을 두지 않는다**(사용자 지시 2026-11-18). 정렬·그룹 범위 안내, 임시 목록·
 * 위치·LOT 선택칸 안내, 수량·유효기한·수불 기간·위치 이름 범위 안내, 의심자재 등록 경로 안내,
 * 빈 상태 설명을 걷었고 비활성 사유는 첫 문장만 남겼다.
 */
export const stockStatus = {
  /** LOT별 아래 구획 탭(사용자 지시 2026-12-02). */
  /** 「재고 작업」 › [반려 건 재상신] 창 — 이 화면 기능의 반려 건을 모아 다시 올린다(omf-all-around#400). */
  rejected: {
    title: '반려 건 재상신',
    tabs: { direct: '재고 직접 등록', adjust: '재고 조정', disposal: '폐기' },
    adjust: {
      listLabel: '반려된 재고 조정',
      no: '전표번호',
      kind: '구분',
      kindCount: '실사 차이 조정',
      kindAdjust: '재고 조정',
      reason: '조정 사유',
      empty: '반려된 재고 조정이 없습니다',
      emptyDescription: '반려된 재고 조정이 생기면 여기서 다시 상신합니다',
      pickTitle: '선택한 전표가 없습니다',
      pick: '목록에서 전표를 선택하면 반려 의견과 [조정 상신]을 볼 수 있습니다.',
    },
    disposal: {
      listLabel: '반려된 폐기 전표',
      no: '전표번호',
      lot: 'LOT 번호',
      qty: '수량',
      actions: '관리',
      request: '폐기 요청',
      empty: '반려된 폐기 전표가 없습니다',
      pickTitle: '선택한 전표가 없습니다',
      pick: '목록에서 전표를 선택하면 결재 진행과 반려 의견을 볼 수 있습니다.',
    },
  },
  detailTabs: {
    info: 'LOT 정보',
    history: '수불 이력',
    /* 그 줄의 폐기 전표 · 결재 진행 · [기타출고 처리](omf-all-around#395). */
    disposal: '폐기 이력',
    /* 품목별 · 위치별 첫 탭과 조정 이력 탭(omf-all-around#394). */
    stockInfo: '재고 상세',
    adjustHistory: '조정 이력',
  },
  panes: {
    search: '조회 조건',
    list: '재고 잔액 목록',
    /*
     * **드로어도 창도 아닌 「아래 구획」이다**(계획 결정 2). 디자인 시스템에 드로어가 없고,
     * 창으로 대체하면 목록이 가려져 이 화면의 「고르고 돌아오는」 반복 조회가 매번 열고 닫는
     * 일이 된다.
     */
    detail: 'LOT 상세',
    /** 상세와 나란한 셋째 구획이다. 같은 LOT을 다른 질문(언제 얼마나 움직였나)으로 본다. */
    history: '수불 이력',
  },
  /** 보기 탭. 값은 주소 키 `view`와 같다. */
  views: {
    label: '보기',
    item: '품목별',
    lot: 'LOT별',
    location: '위치별',
  },
  /** 조회 조건 칸 이름 — 고르는 칸은 「선택」, 입력해 찾는 칸은 「검색」을 붙인다(사용자 지시 2026-12-02). */
  filterLabels: {
    warehouse: '창고 선택',
    item: '품목 선택',
    inboundLotNo: '입하 LOT 번호 검색',
    location: '위치 선택',
    lot: 'LOT 번호 선택',
    qualityStatus: '품질 상태 선택',
    inventoryStatus: '재고 상태 선택',
    ownership: '소유 구분 선택',
  },
  fields: {
    warehouse: '창고',
    item: '품목',
    lot: 'LOT 번호',
    location: '위치',
    qualityStatus: '품질 상태',
    inventoryStatus: '재고 상태',
    ownership: '소유 구분',
    includeZero: '재고 수량 0 포함',
    /** 처분 판정은 끝났지만 재등록 · 폐기 요청을 다 하지 않은 LOT 만(omf-all-around#375). */
    pendingOnly: '판정 후 처리 대기만 보기',
    /** 005 FR-035 — 입하 LOT 번호 정확 일치. 창고 대신 이것만으로도 조회된다. */
    inboundLotNo: '입하 LOT 번호',
    inboundLotNoPlaceholder: 'IL-YYYYMMDD-NNNN',
  },
  /** 품목별 · 위치별에서 고른 줄에 처리 대기 판정이 여럿일 때 고르는 창(omf-all-around#375). */
  /** 품목별 · 위치별에서 고른 줄의 상세(omf-all-around#375). */
  rowDetail: {
    info: '재고 요약',
    summary: '고른 줄',
    lots: 'LOT별 재고',
    lotNo: 'LOT 번호',
    noLots: '이 줄에 LOT 재고가 없습니다',
    pending: '처리 대기 판정',
    noPending: '처리 대기 판정이 없습니다',
    decisionType: '판정',
    decisionQty: '판정 수량',
    noSelectionTitle: '선택한 재고가 없습니다',
    noSelectionDescription: '목록에서 재고를 선택하면 상세 정보를 확인할 수 있습니다.',
  },
  pick: {
    reinstateTitle: '재등록할 판정 고르기',
    disposalTitle: '폐기 요청할 판정 고르기',
    postTitle: '기타출고 처리할 전표 고르기',
    resubmitTitle: '재상신할 전표 고르기',
    close: '취소',
    next: '다음',
    option: (lotNo: string, typeName: string, qty: number): string =>
      `${lotNo} · ${typeName} · ${qty.toLocaleString('ko-KR')}`,
    types: { NORMAL: '정상', CONCESSION: '특채', SCRAP: '폐기' },
  },
  actions: {
    prevPage: '이전',
    nextPage: '다음',
    goFirstPage: '첫 쪽으로',
    /** 같은 조회를 다시 한다. 조건·보기·정렬·쪽·선택을 하나도 바꾸지 않는다. 통합 대시보드의 「갱신」과 같은 말(#360). */
    refresh: '갱신',
    /** 반품·클레임 탭 막대 오른쪽 바로가기(omf-all-around#375) — 제품 현황 관리를 「처리 대기만」으로 연다. */
    returnsShortcut: '재등록·폐기 요청 → 제품 재고 관리',
    /** LOT 상세의 처분 후속 처리(omf-all-around#375). */
    reinstate: '재등록',
    requestDisposal: '폐기 요청',
    /* 조회 조건 [조건 더보기] 오른쪽 — 메뉴 범위 전체 폐기 요청 · 처리 이력 팝업(omf-all-around#395). */
    batchDisposal: '일괄 폐기',
    batchDisposalBlind: '블라인드 실사 중에는 일괄 폐기할 수 없습니다',
    /* [일괄 폐기] · [재고 직접 등록]을 접어 둔 펼침 단추(omf-all-around#400). */
    stockWork: '재고 작업',
    /** 처리 대기 판정이 없을 때 단추 대신 내는 안내(사용자 지시 2026-12-02). */
    notInDefectWarehouse: '재고가 불량창고에 없어 재등록할 수 없습니다',
    noDisposition: '재등록·폐기 요청할 판정이 없습니다',
    noReinstate: '재등록할 판정이 없습니다',
    select: '선택',
    /*
     * 접근 이름에 **LOT 이름**을 넣는다 — 「선택」이 행마다 되풀이되면 어느 줄인지 알 수 없다.
     * 내부 번호를 넣지 않는다(#44) — 이름을 못 풀면 표 칸과 같은 대체 표기가 들어간다.
     */
    selectRow: (lotName: string): string => `${lotName} 선택`,
    deselectRow: (lotName: string): string => `${lotName} 선택 해제`,
    /** 005 FR-035 — 행의 입하 LOT 번호를 눌러 그 입하 LOT 으로 거른다. */
    filterInboundLot: (inboundLotNo: string): string => `입하 LOT ${inboundLotNo}로 거르기`,
  },
  /** 비활성 사유·실패 사유는 그 컨트롤이나 대상의 이름으로 시작한다(배치 규범 4). */
  reasons: {
    /*
     * **창고 필수는 이 화면의 규칙이지 계약의 규칙이 아니다.** 문구도 그렇게 읽히게 쓴다 —
     * 「창고는 필수입니다」가 아니라 「창고를 고른 뒤 조회합니다」다.
     */
    warehouseRequired: '창고를 선택하세요',
    /*
     * **문구에 적은 대상과 「다시 시도」가 다시 부르는 대상이 같아야 한다.** 다르면 눌러도
     * 한쪽은 실패인 채로 남는데 문구는 둘 다 고쳐질 것처럼 말한다.
     */
    filterReferencesFailed: '창고·위치·품목·LOT 이름을 불러오지 못했습니다.',
    listReferencesFailed: '단위·소유처 이름을 불러오지 못했습니다.',
    /*
     * **성능이 아니라 가능·불가능의 문제다.** 계약이 영업일 범위를 필수로 두어 기간 없이
     * 부르면 거부된다 — 「기간을 줄이면 빨라집니다」가 아니라 「기간 없이는 조회할 수
     * 없습니다」로 적는다. 그렇게 적지 않으면 사용자가 기간을 비운 채 기다린다.
     */
    historyNeedsPeriod: '영업일 시작과 종료를 모두 고르세요.',
    historyPeriodReversed: '영업일 종료가 시작보다 앞섭니다. 두 날짜의 순서를 바꾸세요.',
  },
  loading: {
    balances: '재고 잔액을 불러오는 중',
    lotDetail: 'LOT 상세를 불러오는 중',
    history: '수불 이력을 불러오는 중',
    transactionLines: '거래 품목을 불러오는 중',
  },
  /** 잔액 표의 머리글. 열 구성과 폭의 근거는 screens/stock-status/balance-table.tsx에 있다. */
  table: {
    itemCode: '품목코드',
    itemName: '품목명',
    lot: 'LOT 번호',
    location: '위치',
    onHandQty: '보유',
    availableQty: '가용',
    blockedQty: '보류',
    uom: '단위',
    qualityStatus: '품질 상태',
    inventoryStatus: '재고 상태',
    ownership: '소유',
    lastTransactionAt: '최근 거래',
    /** 005 FR-035 — LOT별 보기에만 있는 열. 입하 LOT 이 없는 LOT(생산 · 재생)은 빈칸. */
    inboundLot: '입하 LOT',
    /** LOT별 보기에만 있는 열. 다른 보기의 줄은 LOT을 가리키지 않아 고를 대상이 없다. */
    select: '상세',
  },
  /** 1단 그룹 헤더. 무엇으로 묶였는지 이름 앞에 밝힌다 — 이름만 있으면 축을 알 수 없다. */
  groupHeader: {
    item: (name: string): string => `품목: ${name}`,
    location: (name: string): string => `위치: ${name}`,
  },
  /** 조건 줄. 상태·소유 구분 선택지는 조회 결과에서 만든다(그 한계를 밝히던 안내는 걷었다). */
  filters: {
    /** 탭 줄 오른쪽 품질 상태 칩의 접근명(사용자 지시 2026-12-02). */
    qualityChipOn: (label: string): string => `${label}만 보기`,
    qualityChipOff: (label: string): string => `${label} 거르기 해제`,
    qualityChipCount: (label: string, count: number): string => `${label} ${String(count)}`,
    all: '전체',
    lookupTruncated: '선택지가 앞쪽 일부만 보입니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
    lookupFailed: '선택지를 불러오지 못했습니다.',
    chipWarehouse: (value: string): string => `창고: ${value}`,
    chipItem: (value: string): string => `품목: ${value}`,
    chipLot: (value: string): string => `LOT: ${value}`,
    chipLocation: (value: string): string => `위치: ${value}`,
    chipQualityStatus: (value: string): string => `품질 상태: ${value}`,
    chipInventoryStatus: (value: string): string => `재고 상태: ${value}`,
    chipOwnership: (value: string): string => `소유 구분: ${value}`,
    chipIncludeZero: '잔액 0 포함',
    chipPendingOnly: '처리 대기만',
    chipRemoveWarehouse: '창고 조건 제거',
    chipRemoveItem: '품목 조건 제거',
    chipRemoveLot: 'LOT 조건 제거',
    chipRemoveLocation: '위치 조건 제거',
    chipRemoveQualityStatus: '품질 상태 조건 제거',
    chipRemoveInventoryStatus: '재고 상태 조건 제거',
    chipRemoveOwnership: '소유 구분 조건 제거',
    chipRemoveIncludeZero: '잔액 0 포함 해제',
    chipRemovePendingOnly: '처리 대기만 해제',
    chipInboundLotNo: (value: string): string => `입하 LOT 번호: ${value}`,
    chipRemoveInboundLotNo: '입하 LOT 번호 조건 제거',
    /** 행의 입하 LOT 을 눌러 건 거르기 — 「입하 LOT {번호}」(screens/W-01-07.md). */
    chipInboundLot: (value: string): string => `입하 LOT ${value}`,
    chipRemoveInboundLot: '입하 LOT 거르기 제거',
  },
  /** 쪽 이동. 번호 목록을 두지 않는 근거는 screens/stock-status/page-nav.tsx에 있다. */
  pageNav: {
    label: '쪽 이동',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / 전체 ${String(total)}건`,
    /** 이 쪽에 보일 것이 없을 때. 범위를 지어내지 않고 전체 건수만 밝힌다. */
    totalOnly: (total: number): string => `전체 ${String(total)}건`,
  },
  empty: {
    /*
     * **조회하지 않은 것을 「없습니다」로 말하지 않는다.** 창고를 고르기 전에는 요청 자체가
     * 나가지 않는데, 그때 결과 없음을 내면 사용자가 자료가 없는 줄 알고 조건을 더 넓힌다 —
     * 무엇을 해도 결과가 같다. 사유는 조건 줄의 잠긴 버튼이 이미 밝힌다.
     */
    notQueriedTitle: '창고를 선택하여 재고를 확인해 주세요',
    beyondLastTitle: '이 쪽에는 결과가 없습니다',
    noResultTitle: '조건에 맞는 재고가 없습니다',
    /* 목록이 계속 보이는 자리라 「무엇을 하면 채워지는가」만 말한다. */
    noSelectionTitle: '선택한 LOT이 없습니다',
    noSelectionDescription: '목록에서 LOT을 선택하면 정보와 재등록·폐기 요청을 볼 수 있습니다.',
  },
  values: {
    /** 값이 없는 칸. 빈 칸으로 두면 자료가 없는 것인지 화면이 빠뜨린 것인지 구분되지 않는다. */
    empty: '—',
    /** 이름 목록은 왔는데 그 안에 없다 — **값이 잘못됐다**는 신호다. */
    unknown: '알 수 없음',
    /** 이름 목록이 아직 오지 않았다. 「알 수 없음」으로 쓰면 정상 값이 잘못된 값으로 읽힌다. */
    referenceLoading: '이름 불러오는 중',
    /** 이름 목록 조회가 실패했다. 값이 없는 것과 다르다. */
    referenceFailed: '이름을 불러오지 못했습니다',
    /*
     * **`null`이 뜻을 갖는 자리 둘.** 「알 수 없음」과 가른다 —
     * 품목별·위치별 보기에서 LOT이 비는 것은 정상이고, 소유처가 비는 것은 자사 소유라는 뜻이다.
     */
    noLot: '(LOT 무관)',
    ownedBySelf: '(자사 소유)',
    /*
     * 음수 보유를 **오류로 부르지 않는다** — 음수를 허용하는 품목인지 알 수 있는 필드가
     * 계약에 없다. 「음수」라는 사실만 말한다.
     */
    negativeOnHand: '음수 보유',
    /** 계약이 세어 준 값을 그대로 쓴다 — 화면이 보류 LOT을 따로 세지 않는다. */
    heldLotCount: (count: number): string => `보류 LOT ${String(count)}건`,
    /*
     * 미사용 참조에 붙이는 표식. **선택지에서 빼지 않는다** — 과거 재고가 미사용 창고·위치·
     * 품목을 참조할 수 있어, 빼면 그 재고를 조건으로 찾을 방법이 사라진다.
     * 표 칸에는 붙이지 않는다(`ReferenceState`가 사용 여부를 나르지 않는다 — 저장소 관례).
     */
    inactiveSuffix: ' (미사용)',
  },
  /**
   * LOT 상세 구획 — 아래 구획이다(계획 결정 2). **조회만 한다** — 등록·수정·보류 해제 수단이
   * 하나도 없다. 그것은 품질 도메인 화면의 소관이다.
   */
  detail: {
    /*
     * **제목이 아니라 속성 묶음의 접근 이름이다.** 이 구획에는 이름·값 묶음이 둘 있고
     * (속성 · 수량) 보조기술이 둘을 가르는 근거가 이 이름이다 — 짝인 `quantities`와
     * 같은 자리에 있는 값이라 이름도 같은 결로 둔다.
     */
    attributes: (lotNo: string): string => `LOT ${lotNo}`,
    /*
     * **수량은 상세 조회가 아니라 고른 잔액 줄에서 온다.** 계약의 `Lot`은 만들어질 때의
     * 초기 수량만 갖는다.
     */
    quantities: '지금 수량',
    /** 상세 칸 첫 구획 제목. */
    info: 'LOT 정보',
    onHandQty: '보유',
    reservedQty: '예약',
    pickedQty: '피킹',
    blockedQty: '보류',
    availableQty: '가용',
    /** 수량 다섯이 모두 이 단위로 세어진다 — 줄마다 다르므로 수량 곁에 붙인다. */
    uom: '단위',
    lotType: 'LOT 유형',
    status: '상태',
    manufacturedAt: '제조일시',
    expiryDate: '유효기한',
    initialQty: '초기 수량',
    remarks: '비고',
    /*
     * **표식일 뿐이다.** 기한이 지난 재고를 어떻게 할지가 아직 정해지지 않아
     * 자동으로 보류를 걸지 않는다(이슈 §4 미결 5). 임박 기준 일수도 미확정이다(미결 2).
     */
    expiryPassed: '유효기한 경과',
    expirySoon: '유효기한 임박',
    externalIdentifiers: '외부 식별자',
    identifierType: '식별자 유형',
    /** 외부 식별자 유형 이름 — 아는 코드만(사용자 결정 · omf-all-around#405). 모르는 코드는 코드 그대로 보인다. */
    identifierTypeNames: { SUPPLIER_LOT: '공급사 LOT' } as Readonly<Record<string, string>>,
    externalIdentifier: '식별자',
    issuedBy: '발급처',
    externalSystem: '외부 시스템',
    /* 발급처가 비어 있는 것이 정상이다 — 우리 쪽에서 붙인 번호다. */
    issuedBySelf: '(자체 부여)',
    noExternalIdentifiers: '등록된 외부 식별자가 없습니다.',
    /*
     * **문구에 적은 대상과 「다시 시도」가 다시 부르는 대상이 같아야 한다.**
     * 이 구획이 이름을 내는 참조는 단위와 발급처(거래처) 둘이다.
     */
    referencesFailed: '단위·발급처 이름을 불러오지 못했습니다.',
    holds: {
      title: '해제되지 않은 보류',
      reason: '사유',
      status: '상태',
      holdQty: '보류량',
      uom: '단위',
      heldAt: '보류일시',
      releaseCondition: '해제 조건',
      remarks: '비고',
      /* 계약이 「비어 있으면 전량 보류」로 정했다. 빈칸이나 0으로 두면 정반대로 읽힌다. */
      wholeLot: '전량 보류',
      emptyTitle: '해제되지 않은 보류가 없습니다',
    },
  },
  /**
   * 수불 이력 구획 — LOT 상세와 나란한 셋째 구획이다. 같은 LOT에 대한 다른 질문
   * (「언제 얼마나 움직였나」)을 답한다.
   *
   * **기간을 성능 문제로 말하지 않는다.** 계약이 영업일 범위를 필수로 두어 기간 없이는
   * 조회 자체가 불가능하다 — 「기간을 줄이면 빨라집니다」로 적으면 사용자가 비운 채 기다린다.
   *
   * **이 구획에는 선택칸이 없다**(계획 결정 14). 거래 유형·원천 전표 유형은 값 목록이
   * 확정되지 않아 자리표시가 비고, 「조회해야 선택지가 생긴다」는 순환이 된다.
   */
  history: {
    /** 거래 유형 · 원천 전표 · 상태의 이름 — 서버가 코드로만 준다(사용자 지시 2026-12-02). */
    codeNames: {
      transactionType: {
        GOODS_RECEIPT: '입고',
        GOODS_ISSUE: '출고',
        INVENTORY_ADJUSTMENT: '재고 조정',
        STOCK_TRANSFER: '재고이동',
        RECYCLE_ENTRY: '재생재',
        LOT_SPLIT: 'LOT 분할',
        STOCK_DIRECT_REGISTRATION: '재고 직접 등록',
      } as Readonly<Record<string, string>>,
      sourceDocumentType: {
        GOODS_RECEIPT: '입고 전표',
        GOODS_ISSUE: '출고 전표',
        INVENTORY_ADJUSTMENT: '재고 조정 전표',
        STOCK_TRANSFER: '재고이동 전표',
        RECYCLE_ENTRY: '재생재 전표',
        STOCK_DIRECT_REGISTRATION: '재고 직접 등록 전표',
      } as Readonly<Record<string, string>>,
      status: { POSTED: '전기 완료', CANCELLED: '취소' } as Readonly<Record<string, string>>,
    },
    periodFrom: '영업일 시작',
    periodTo: '영업일 종료',
    table: {
      businessDate: '영업일',
      transactionNo: '거래 번호',
      transactionType: '거래 유형',
      sourceDocumentType: '원천 전표',
      status: '상태',
      /** 단말에서 행위가 일어난 시각이다. 서버가 받은 시각과 벌어질 수 있다. */
      occurredAt: '발생일시',
    },
    /*
     * 취소가 행을 지우지 않고 **역처리 행을 더한다**(계약). 그 사실만 표식으로 밝히고
     * 대상 거래의 번호는 내지 않는다 — 이름을 풀 참조가 이 화면에 없다.
     */
    reversal: '역처리',
    /* 접근 이름에 **거래 번호**를 넣는다 — 「보기」가 줄마다 되풀이되면 어느 거래인지 모른다. */
    showLinesRow: (transactionNo: string): string => `${transactionNo} 품목 보기`,
    hideLinesRow: (transactionNo: string): string => `${transactionNo} 품목 닫기`,
    empty: {
      /* 기간을 채우기 전에는 요청이 나가지 않는다 — 그것을 「없습니다」로 말하지 않는다. */
      notQueriedTitle: '아직 조회하지 않았습니다',
      beyondLastTitle: '이 쪽에는 이력이 없습니다',
      noResultTitle: '이 기간에 움직인 기록이 없습니다',
      noSelectionTitle: '선택한 거래가 없습니다',
      noSelectionDescription: '수불 이력에서 거래를 선택하면 그 거래의 품목을 볼 수 있습니다.',
    },
    lines: {
      /** 고른 거래에서 움직인 품목 줄 — 「라인」은 전표 용어라 「거래 품목」으로(사용자 지적 2026-12-02). */
      title: '거래 품목',
      itemCode: '품목코드',
      itemName: '품목명',
      lot: 'LOT 번호',
      qty: '수량',
      uom: '단위',
      fromWarehouse: '출발 창고',
      fromLocation: '출발 위치',
      toWarehouse: '도착 창고',
      toLocation: '도착 위치',
      /*
       * **위치 이름은 조건 줄에서 고른 창고의 것만 풀 수 있다** — 계약이 위치 목록을
       * 창고별로만 내려 준다. 다른 창고의 위치를 「알 수 없음」으로 적으면 *값이 잘못됐다*는
       * 뜻이 되어 정반대로 읽히므로(#47), 풀 수 없는 이유를 그대로 적는다.
       */
      otherWarehouseLocation: '(다른 창고의 위치)',
      emptyTitle: '이 거래에 품목이 없습니다',
      /** 문구가 적은 대상과 「다시 시도」가 다시 부르는 대상이 같아야 한다. */
      referencesFailed: '품목·LOT·창고·위치·단위 이름을 불러오지 못했습니다.',
    },
  },
  /** 조회 시점 스냅샷임을 밝힌다 — 집계는 언제나 이미 과거다. 표기는 통합 대시보드의 「마지막 갱신」과 같다(#360). */
  /*
   * 재고조정 창 · 조정 이력 탭(omf-all-around#394) — 재고조정 탭을 없애고 현황 관리에서 조정한다.
   * 단추 이름은 [재고조정] · [승인 없이 반영] · [조정 상신] · [재고 전기](승인 없이 반영은 사용자 개선 지시 2026-12-03).
   */
  adjust: {
    /** 정보 탭 줄 단추 — 실사 정보의 [재고 조정]과 이름을 맞춘다(omf-all-around#405). */
    open: '재고 조정',
    title: '재고 조정',
    target: {
      label: '조정 대상',
      location: '위치',
      warehouse: '창고',
      count: '실사 번호',
    },
    countInProgress: '실사 진행 중',
    warehouse: '창고',
    warehousePlaceholder: '창고를 선택하세요',
    warehouseFirst: '창고를 선택하면 조정할 재고가 보입니다.',
    noWarehouse: '이 재고가 있는 창고가 없습니다.',
    table: {
      label: '조정할 재고',
      itemCode: '품목코드',
      itemName: '품목명',
      location: '위치',
      lot: 'LOT 번호',
      onHand: '현재 보유',
      reserved: '예약',
      picked: '피킹',
      blocked: '보류',
      qty: '조정 수량',
      after: '조정 후 예상',
    },
    qtyLabel: (target: string): string => `${target} 조정 수량`,
    decrease: (target: string): string => `${target} 조정 수량 1 줄이기`,
    increase: (target: string): string => `${target} 조정 수량 1 늘리기`,
    truncated:
      '줄이 많아 200줄만 보입니다 — 위 조회 조건(품목 · 조건 더보기의 위치 · LOT)으로 좁히세요.',
    noRows: '조정할 재고가 없습니다',
    errors: {
      notNumber: '숫자를 입력하세요.',
      reasonRequired: '조정 사유를 선택하세요.',
      /** 조정 수량을 하나도 넣지 않아 단추가 잠긴 까닭(omf-all-around#405). */
      qtyRequired: '조정 수량을 입력하세요.',
      belowProtected: '예약 · 피킹 · 보류된 수량보다 적게 남길 수 없습니다.',
      negativeWithProtected: '예약 · 피킹 · 보류된 수량이 있어 음수 재고로 갈 수 없습니다.',
      negativeNotAllowed: '이 품목은 음수 재고를 허용하지 않습니다.',
      ambiguous: '상태가 둘 이상인 재고는 조정할 수 없습니다.',
      noRoute: '결재선이 없어 상신할 수 없습니다. [승인 없이 반영]을 쓰세요.',
    },
    summary: (count: number): string => `조정 대상 ${count.toLocaleString('ko-KR')}건`,
    fixCount: (count: number): string => `고칠 줄 ${count.toLocaleString('ko-KR')}건`,
    cancel: '취소',
    postWithoutApproval: '승인 없이 반영',
    submit: '조정 상신',
    post: '재고 전기',
    confirm: {
      submitTitle: '조정 상신',
      submitQuestion: '조정 전표를 결재에 올립니다. 재고 수량은 별도로 반영해야 합니다.',
      reason: '상신 사유',
      reasonPlaceholder: '상신 사유를 입력하세요',
      reasonRequired: '상신 사유를 입력하세요.',
      postTitle: '승인 없이 반영',
      postQuestion: '결재 없이 재고 수량을 반영합니다. 반영 후에는 되돌릴 수 없습니다.',
      postExistingQuestion:
        '이 전표를 결재 없이 재고 수량에 반영합니다. 반영 후에는 되돌릴 수 없습니다.',
      postApprovedTitle: '재고 전기',
      postApprovedQuestion: '승인된 조정을 재고 수량에 반영합니다. 반영 후에는 되돌릴 수 없습니다.',
      resubmitQuestion: '이 전표를 결재에 올립니다. 재고 수량은 별도로 반영해야 합니다.',
      businessDate: '영업일',
      occurredAt: '발생 일시',
      back: '취소',
      confirmSubmit: '상신',
      confirmPost: '반영',
    },
    done: {
      /* 성공은 오른쪽 아래 짧은 알림으로만(사용자 지시 2026-12-03). */
      submitted: '결재에 올렸습니다.',
      posted: '재고에 반영되었습니다.',
      submitFailed: (no: string): string =>
        `전표 ${no} — 등록했지만 상신하지 못했습니다. 조정 이력에서 이어서 하세요.`,
      postFailed: (no: string): string =>
        `전표 ${no} — 등록했지만 전기하지 못했습니다. 조정 이력에서 이어서 하세요.`,
      openHistory: '조정 이력에서 보기',
    },
  },
  adjustHistory: {
    pendingOnly: '재고 미반영만 보기',
    /* 라벨 건수는 숫자만(사용자 지시 2026-12-03 — 다른 화면 필터 라벨과 같게). */
    pendingOnlyCount: (count: number): string =>
      `재고 미반영만 보기 ${count.toLocaleString('ko-KR')}`,
    table: {
      label: '조정 전표',
      no: '조정 전표번호',
      reason: '조정 사유',
      approval: '결재 상태',
      posted: '재고 반영 일시',
    },
    notPosted: '재고 미반영',
    approval: {
      postedWithoutApproval: '결재 없이 반영',
      notSubmitted: '미상신',
      loading: '읽는 중',
      unknown: '알 수 없음',
      PENDING: '결재 중',
      APPROVED: '승인 완료',
      REJECTED: '반려',
    } as Readonly<Record<string, string>>,
    empty: '이 재고에 걸린 조정 전표가 없습니다',
    emptyPending: '재고 미반영 조정 전표가 없습니다',
    pickTitle: '선택한 전표가 없습니다',
    pickDescription: '목록에서 전표를 선택하면 결재와 조정 품목을 볼 수 있습니다.',
    focusOnly: (no: string): string => `${no}만 보는 중`,
    clearFocus: '해제',
    detail: {
      info: '조정 전표 상세',
      no: '전표번호',
      reason: '조정 사유',
      posted: '재고 반영 일시',
      approval: '결재 상태',
      approvalNo: '결재 번호',
      approver: '결재자',
      rejectComment: '반려 의견',
      lines: '조정 품목',
    },
    lines: {
      itemCode: '품목코드',
      itemName: '품목명',
      location: '위치',
      lot: 'LOT 번호',
      qty: '조정 수량',
      uom: '단위',
      matched: '고른 재고 줄',
    },
    waiting: '승인 대기중입니다.',
    /** 지금 결재할 차례인 사람에게만 — 그 결재 건을 결재함에서 바로 연다(사용자 지시 2026-12-03). */
    openInbox: '결재함 이동',
  },
  asOf: (at: string): string => `마지막 갱신 ${at}`,
} as const;
