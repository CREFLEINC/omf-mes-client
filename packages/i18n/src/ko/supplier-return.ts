/**
 * W-01-05 공급사 반품 처리.
 *
 * **이 묶음은 「무엇을 얼마나 되돌려 보낼지 정하는 것」까지 왔다** — 대상 입고 전표를 조건으로
 * 찾고, 한 건을 골라 그 라인을 읽고, **반품할 줄과 수량을 고르는** 데까지다.
 * 반품 정보·확인 창·결과·실패 문구는 뒤따르는 회차에서 이 묶음에 더해진다.
 *
 * **상태말을 화면 문구로 만들지 않는다.** 입고 유형·상태 코드의 값 집합이 확정되지 않아
 * 화면이 값을 해석하면 값이 정해질 때 조용히 틀린다 — 서버가 준 코드를 그대로 낸다.
 *
 * **화면이 확인하지 못한 것을 말하지 않는다.** 보유 수량을 못 구한 줄에는 「0이다」도
 * 「무제한이다」도 아닌 **「확인하지 못함」**이라 적고, 그 줄의 저장을 막지 않는다는 사실을
 * 함께 밝힌다 — 막는 쪽이 더 안전해 보이지만 LOT이 많은 창고에서 정당한 반품을 영영 막는다.
 */
export const supplierReturn = {
  title: '공급사 반품 처리',
  breadcrumbRoot: '구매 / 자재 관리',
  panes: {
    filter: '조회 조건',
    list: '대상 입고 전표 목록',
    lines: '고른 입고 전표의 라인',
    /** 반품 정보 — 라인 표 **아래** 구획이다. 창에 넣지 않는다(창 안 펼침 목록 잘림 회피). */
    form: '반품 정보',
    result: '반품 처리 결과',
  },
  fields: {
    warehouse: '창고',
    /**
     * 계약의 `receiptDateFrom`·`receiptDateTo`를 시작일 · 종료일 두 칸이 고른다.
     * **기본 기간을 심지 않는다**(W-01-09가 세운 규칙).
     */
    periodFrom: '입고 시작일',
    periodTo: '입고 종료일',
    /** 값 목록이 확정되지 않아 선택지가 비어 있다 — 안내는 `pendingCode`가 맡는다. */
    receiptType: '입고 유형',
    status: '상태',
    q: '입고번호 검색',
    /**
     * 반품 정보의 칸 이름 여덟.
     *
     * **도착지 유형·원천 문서 유형은 사용자가 고를 성질이 아니다** — 원천이 입고 전표임을,
     * 도착지가 공급사임을 가리키는 구조 값이다. 그런데도 칸을 두는 이유는 **그 값이 무엇이어야
     * 하는지도 아직 확정되지 않았기** 때문이다(계획 결정 10). 화면이 정해 심으면 지어내는 것이다.
     */
    supplier: '공급사',
    issueType: '출고 유형',
    sourceDocumentType: '원천 문서 유형',
    destinationType: '도착지 유형',
    reason: '반품 사유',
    /**
     * 출고 일시를 **날짜와 시각 두 칸**으로 받는다. 날짜는 달력 컨트롤이고 시각은 시각 입력칸이다 —
     * 한 칸짜리 `datetime-local`을 쓰지 않는 것은 날짜 입력을 달력으로 통일한 판올림 결정 때문이다.
     */
    issuedDate: '출고 일자',
    issuedTime: '출고 시각',
    /** 확인 창과 결과가 쓰는 **합친 표기**. 두 칸이 한 값(`issuedAt`)이라는 사실이 여기서 보인다. */
    issuedAt: '출고 일시',
    /** 화면이 파생해 함께 보내는 값. **사용자가 넣는 칸이 없다.** */
    businessDate: '영업일',
    replacementExpected: '대체입고 예정',
    sendToErp: 'ERP 송신',
    remarks: '비고',
  },
  actions: {
    prevPage: '이전',
    nextPage: '다음',
    goFirstPage: '첫 쪽으로',
    /** 화면이 보고 있는 조회를 전부 다시 한다 — 목록만 다시 부르면 낡은 값과 새 값이 섞인다. */
    refresh: '갱신',
    select: '선택',
    /*
     * 행 안의 버튼은 보이는 글자가 행마다 같다. 접근 이름에 입고번호를 넣어 어느 건인지 밝히되,
     * 보이는 글자를 그대로 담는다 — 담지 않으면 음성 조작이 「선택」으로 이 버튼을 부를 수 없다.
     * **내부 번호를 접근 이름에 넣지 않는다** — 그것이 화면 밖으로 새는 또 하나의 경로다.
     */
    selectRow: (goodsReceiptNo: string): string => `${goodsReceiptNo} 선택`,
    deselectRow: (goodsReceiptNo: string): string => `${goodsReceiptNo} 선택 해제`,
    /**
     * 되돌릴 수 없는 조작의 이름. **한 버튼이다** — 등록과 전기가 한 요청이라 두 단계로 나누면
     * 전기되지 않은 전표가 이 화면에서 손댈 수 없는 채 남는다(착수 이슈 §6).
     */
    submit: '반품 처리',
    /** 두 초안(줄·수량 / 반품 정보)을 함께 버린다. 서버를 부르지 않는다. */
    discardDrafts: '입력 지우기',
    /** 입력은 그대로 두고 창만 닫는다 — 문구는 「취소」로 통일(사용자 지시 2026-11-27 · #360). */
    keepEditing: '취소',
    /**
     * 창 안의 확인 버튼 — 시안대로 구획 단추와 같은 「반품 처리」(사용자 시안 2026-11-27 · #360).
     * 창이 열려 있는 동안 바깥은 가려져 둘이 함께 눌릴 자리가 없다.
     */
    confirmSubmit: '반품 처리',
    confirmDiscard: '입력 지우기 실행',
  },
  /** 컨트롤이 잠긴 사유. **잠근 자리 옆에서 읽혀야 한다**(배치 규범 4). */
  actionReasons: {
    /**
     * 「고르세요」가 아니라 **「고를 값이 아직 없습니다」**다. 고를 것이 없는데 고르라고 하면
     * 사용자가 자기가 놓친 것을 찾다가 화면을 고장으로 읽는다(계획 결정 10).
     */
    codeListPending: '필요한 코드 목록이 아직 없어 반품을 처리할 수 없습니다.',
    needsSupplier: '되돌려 보낼 공급사를 고르세요.',
    needsCodes: '반품 정보의 코드를 모두 고르세요.',
    needsIssuedDate: '출고 일자를 고르세요.',
    needsIssuedTime: '출고 시각을 적으세요.',
    /** 버릴 것이 없는데 눌리면 아무 일도 하지 않는 버튼이 된다 — 잠그고 사유를 밝힌다. */
    nothingToDiscard: '지울 입력이 없습니다.',
  },
  /** 반품 수량 칸의 오류. **줄마다 그 칸 아래에 선다** — 어느 줄이 잘못됐는지 표에서 읽힌다. */
  errors: {
    qtyNotNumber: '반품 수량은 숫자로 적어 주세요.',
    /**
     * 계약이 `exclusiveMinimum: 0`이라 **0도 보낼 수 없다**. 「0개를 반품한다」는 뜻이 없고
     * 서버가 400으로 되돌린다 — 재고실사(`minimum: 0`)와 갈리는 자리다.
     */
    qtyNotPositive: '반품 수량은 0보다 커야 합니다.',
    /**
     * 상한을 **확인한 줄에서만** 뜬다. 확인하지 못한 줄은 이 오류를 내지 않는다 —
     * 모르는 것을 근거로 막으면 화면이 확인하지 않은 것을 말하는 것이 된다.
     */
    qtyOverOnHand: (onHandQty: number): string =>
      `보유 수량 ${String(onHandQty)}보다 많이 되돌려 보낼 수 없습니다.`,
    /**
     * 코드 길이 상한(계약 `maxLength: 50`). 선택지에서 고른 값이 넘는 일은 드물지만,
     * 값 목록이 확정돼 배열이 채워질 때 그 값의 길이를 화면이 정하지 않는다 —
     * 되돌릴 수 없는 요청이 나간 뒤 400을 받는 것보다 나가기 전에 막는 편이 싸다.
     */
    codeTooLong: (max: number): string => `${String(max)}자를 넘을 수 없습니다.`,
  },
  filters: {
    all: '전체',
    /** 기본 기간이 없다는 사실 — 입고일 라벨 옆 ⓘ 로 읽힌다(관리웹 정리 시안 A). */
    periodNote: '입고일을 고르지 않으면 기본 기간이 보입니다.',
    lookupFailed: '이름 목록을 불러오지 못했습니다. 다시 시도해 주세요.',
    lookupTruncated:
      '이름 목록이 일부만 왔습니다. 찾는 값이 목록에 없을 수 있습니다 — 없어진 것이 아닙니다.',
    chipWarehouse: (name: string): string => `창고: ${name}`,
    chipPeriodBoth: (from: string, to: string): string => `입고일: ${from} ~ ${to}`,
    chipPeriodFrom: (from: string): string => `입고일: ${from}부터`,
    chipPeriodTo: (to: string): string => `입고일: ${to}까지`,
    chipReceiptType: (code: string): string => `입고 유형: ${code}`,
    chipStatus: (code: string): string => `상태: ${code}`,
    chipQ: (q: string): string => `검색어: ${q}`,
    chipRemoveWarehouse: '창고 조건 해제',
    chipRemoveReceiptType: '입고 유형 조건 해제',
    chipRemoveStatus: '상태 조건 해제',
    chipRemoveQ: '검색어 조건 해제',
  },
  loading: {
    goodsReceipts: '대상 입고 전표 목록을 불러오는 중',
    detail: '고른 입고 전표를 불러오는 중',
  },
  empty: {
    noResultTitle: '조건에 맞는 입고 전표가 없습니다',
    noResultDescription: '기간을 넓히거나 조건을 풀어 다시 조회해 보세요.',
    beyondLastTitle: '이 쪽에는 결과가 없습니다',
    beyondLastDescription: '앞 쪽으로 돌아가면 결과를 볼 수 있습니다.',
    noSelectionTitle: '아직 입고 전표를 고르지 않았습니다',
    noSelectionDescription: '목록에서 되돌려 보낼 자재가 들어 있는 입고 전표를 고르세요.',
    noLinesTitle: '이 입고 전표에는 라인이 없습니다',
    noLinesDescription: '다른 입고 전표를 고르거나 담당자에게 확인해 주세요.',
    /**
     * 고른 번호가 서버에 없다. **다시 시도로 풀리지 않는다** — 다시 고르라고 말한다.
     *
     * 「목록을 못 불러와 고른 전표를 열 수 없다」는 갈래는 두지 않는다 — 아래 구획이 쓰는
     * 값이 전부 상세 응답에서 오므로 목록이 실패해도 고른 전표는 그대로 열린다.
     */
    notFoundTitle: '고른 입고 전표를 찾을 수 없습니다',
    notFoundDescription: '이미 지워졌거나 주소의 번호가 잘못됐습니다. 목록에서 다시 고르세요.',
  },
  /** 실패·한계 안내는 그 대상으로 시작한다(배치 규범 4). */
  reasons: {
    /**
     * **문구에 적은 대상과 「다시 시도」가 다시 부르는 대상이 같아야 한다.** 다르면 눌러도
     * 한쪽은 실패인 채로 남는데 문구는 둘 다 고쳐질 것처럼 말한다.
     */
    referencesFailed: '창고 이름을 불러오지 못했습니다.',
    lineReferencesFailed: '품목·단위·자재 LOT·위치 이름을 불러오지 못했습니다.',
    /**
     * **잘림은 실패와 다르다.** 이름 목록이 앞쪽만 오면 그 뒤의 정상 값이 「알 수 없음」으로
     * 찍히는데, 그 문구는 *값이 잘못됐다*는 뜻이라 사용자가 반대로 읽는다.
     * 다시 불러도 같은 쪽이 오므로 복구 버튼을 붙이지 않고 사실만 밝힌다.
     */
    lineReferencesTruncated:
      '품목·단위·자재 LOT·위치 이름 목록이 일부만 왔습니다. 이름 자리의 「알 수 없음」은 값이 잘못된 것이 아니라 이 목록에 아직 없다는 뜻일 수 있습니다.',
    /**
     * 줄을 고를 수 없는 사유 둘. **상태 코드로 판정하지 않는다**(공유계약 G-2) —
     * 계약이 반품 라인에 요구하는 값이 실제로 있는가만 본다.
     */
    lineMissingValues: '이 줄에는 반품에 필요한 값(품목·자재 LOT·단위·위치)이 빠져 있습니다.',
    lineQtyNotPositive: '입고 수량이 0 이하라 되돌려 보낼 것이 없습니다.',
    /** 다음 단계로 갈 수 없는 사유 셋. **판정은 한 곳에서 나온다**(return-selection.ts). */
    selectNone: '반품할 줄을 하나 이상 고르세요.',
    selectQtyMissing: '고른 줄의 반품 수량을 채우세요.',
    selectQtyInvalid: '반품 수량에 오류가 있는 줄이 있습니다. 그 줄부터 고치세요.',
    /**
     * 보유 수량 조회의 실패·잘림. **이름 참조와 따로 낸다** — 이름은 「누구인가」이고
     * 보유 수량은 「얼마까지 보낼 수 있는가」라, 못 받았을 때 사용자가 할 판단이 다르다.
     */
    balancesFailed: '보유 수량을 불러오지 못했습니다. 그 줄의 보유 수량 자리에 사유가 표시됩니다.',
    balancesTruncated:
      '보유 수량 목록이 일부만 왔습니다. 합계가 실제보다 적을 수 있어 그 줄의 상한으로 쓰지 않습니다.',
    /**
     * **막지 않는다는 사실을 밝힌다**(계획 결정 9 · 승인 13-6). 상한은 보조 정보이고 최종
     * 판정은 서버가 한다 — 확인하지 못했다고 막으면 LOT이 많은 창고에서 정당한 반품이
     * 영영 불가능해진다. 초과분은 서버가 400으로 되돌리며 그 실패는 되돌릴 수 있다.
     */
    onHandUnknownNote:
      '재고 수량을 확인하지 못한 줄이 있습니다. 재고보다 많으면 반품이 거절됩니다.',
    /**
     * 거래처(공급사) 목록의 실패·잘림. **한 건을 번호로 받는 경로가 계약에 없어**(실측)
     * 목록이 잘리면 그 공급사를 고를 길이 화면에 없다 — 그 사실을 감추지 않는다(계획 §5.4-7).
     */
    partnersFailed: '공급사 목록을 불러오지 못했습니다. 다시 시도해 주세요.',
    partnersTruncated:
      '공급사 목록이 일부만 왔습니다. 찾는 공급사가 목록에 없으면 담당자에게 알려 주세요 — 없어진 것이 아닙니다.',
  },
  /** 목록 표의 머리글. 열 구성과 폭의 근거는 screens/supplier-return/gr-table.tsx에 있다. */
  table: {
    goodsReceiptNo: '입고번호',
    warehouse: '창고',
    receiptType: '입고 유형',
    receiptDatetime: '입고 일시',
    status: '상태',
    select: '선택',
  },
  /** 라인 표의 머리글과 칸 문구. 폭의 근거는 screens/supplier-return/gr-line-table.tsx에 있다. */
  lineTable: {
    select: '선택',
    itemCode: '품목코드',
    itemName: '품목명',
    lot: '자재 LOT',
    location: '위치',
    receiptQty: '입고 수량',
    onHandQty: '보유 수량',
    returnQty: '반품 수량',
    /** 「100 SAMPLE-EA」 — 단위 열을 따로 두지 않고 수량 표기에 붙인다(W-01-03이 세운 처리). */
    receiptQtyPair: (receiptQty: number, uom: string): string => `${String(receiptQty)} ${uom}`,
    /**
     * 보유 수량 표기. **입고 수량과 글자 모양이 같아도 뜻이 다르다** — 이쪽은 지금 창고에
     * 남아 있는 양이고 반품 수량의 상한이다. 키를 갈라 두면 한쪽 문구만 고칠 수 있다.
     */
    onHandQtyPair: (onHandQty: number, uom: string): string => `${String(onHandQty)} ${uom}`,
    /**
     * 확인 창과 결과 구획이 쓰는 **반품 수량 표기**. 입고·보유 수량과 글자 모양이 같아도 뜻이
     * 다르다 — 이쪽은 **실제로 나가는 양**이다. 키를 갈라 두면 한쪽 문구만 고칠 수 있다.
     */
    returnQtyPair: (issueQty: number, uom: string): string => `${String(issueQty)} ${uom}`,
    /**
     * 표 안 컨트롤의 접근 이름. 보이는 글자가 줄마다 같으므로 **어느 줄인지**를 이름에 넣는다.
     *
     * **표시 순번을 쓴다.** 이 표에는 줄번호 열이 없고(계획 §5.5) 품목·LOT은 이름이 아직
     * 안 풀렸거나 줄끼리 겹칠 수 있어 줄을 가르지 못한다. 내부 번호를 넣지 않는 것은
     * 그것이 화면 밖으로 새는 또 하나의 경로이기 때문이다(#44).
     */
    selectLabel: (ordinal: number): string => `${String(ordinal)}번째 줄 선택`,
    returnQtyLabel: (ordinal: number): string => `${String(ordinal)}번째 줄 반품 수량`,
  },
  /**
   * 고른 줄의 요약. **서버에 보낼 것과 같은 수를 낸다** — 화면이 따로 세면 둘이 갈린다.
   */
  selection: {
    none: '아직 고른 줄이 없습니다.',
    summary: (count: number, totalQty: number, uom: string): string =>
      `고른 ${String(count)}줄 · 반품 수량 합계 ${String(totalQty)} ${uom}`,
    /**
     * **단위가 섞이면 합계를 내지 않는다.** 100 개와 5 상자를 더한 105는 어떤 뜻도 없고,
     * 화면이 확인하지 않은 것을 말하는 것이 된다. 줄 수는 그대로 낸다.
     */
    summaryMixedUom: (count: number): string =>
      `고른 ${String(count)}줄 · 단위가 섞여 합계를 내지 않습니다`,
  },
  /** 고른 입고 전표의 제목줄. */
  summary: {
    label: '고른 입고 전표',
    goodsReceiptNo: '입고번호',
    warehouse: '창고',
    receiptDatetime: '입고 일시',
    receiptType: '입고 유형',
    status: '상태',
  },
  /**
   * 창 둘의 문구. **둘 다 안에 선택칸이 없다** — 창 본문이 펼침 목록을 자르는 결함이 아직
   * 고쳐지지 않았고, 고칠 수 없는 결함은 **걸릴 자리를 만들지 않는 것**으로 피한다.
   */
  dialog: {
    /** 반품 처리 확인 팝업 — 사용자 시안 2026-11-27(#360). */
    submitTitle: '반품을 처리할까요?',
    /** 맨 위 상자 머리. */
    targetHead: (count: number): string => `반품 대상 ${String(count)}건`,
    item: '품목',
    returnQty: '반품 수량',
    /** 2열 작은 상자의 ERP 송신 값. */
    erpPlanned: '송신 예정',
    erpOff: '송신 안 함',
    /** 접힌 나머지 정보. */
    details: '처리 상세',
    /** **파생값임을 밝힌다** — 사용자가 넣은 적 없는 값이 전표에 실리기 때문이다. */
    businessDateDerived: (businessDate: string): string =>
      `${businessDate} (출고 일자에서 나온 값입니다)`,
    /**
     * 되돌릴 수 없다는 **사실을 정확히** 말한다. 「계약에 없다」가 아니다 —
     * 취소 오퍼레이션은 계약에 있고 승인을 타며 다른 화면 소관이다(계획 §5.4-1).
     */
    submitEffects: '반품 전표가 등록되고 재고가 즉시 차감됩니다.',
    submitNoUndoHere: '처리 후에는 이 화면에서 취소할 수 없습니다.',
    /** 착수 이슈 §6 — 「반출됐다고 해제하지 마세요」. 그 사실을 사용자가 확인 창에서 읽는다. */
    submitLotHoldKept: '자재 LOT의 보류 상태는 유지됩니다.',
    /**
     * 상한을 확인하지 못한 줄이 **섞여 있을 때만** 낸다(위험 10). 늘 세워 두면 전부 확인된
     * 화면에서도 사용자가 상한이 없는 줄 안다.
     */
    submitOnHandUnknown:
      '재고 수량을 확인하지 못한 줄이 있습니다. 재고보다 많으면 반품이 거절됩니다.',
    discardTitle: '입력을 지울까요?',
  },
  /**
   * 결과 구획 — **화면이 확인한 것만 말한다**(계획 결정 13).
   *
   * 응답에 수불·잔액 정보가 없고, 목이 `postImmediately: true`에도 `DRAFT`를 되돌려 준다(실측).
   * 그래서 「재고가 차감됐습니다」·「전기 완료」라는 낱말이 이 묶음에 없다.
   */
  result: {
    label: '반품 처리 결과',
    goodsIssueNo: '반품 전표 번호',
    status: '상태',
    lines: '반품한 줄',
    linePair: (item: string, lot: string, qty: string): string => `${item} · ${lot} · ${qty}`,
    created: '반품 전표를 만들고 전기 요청을 함께 보냈습니다.',
    /** **적재이지 전송이 아니다**(계약이 못 박았다). 세 갈래의 문구가 서로 다르다. */
    erpQueued: 'ERP 송신 대기열에 적재했습니다 — 적재이지 전송이 아닙니다.',
    erpNotQueued: 'ERP 송신 대기열에 적재하지 않았습니다.',
    erpUnknown: 'ERP 송신 대기열에 적재됐는지는 응답이 알려 주지 않았습니다.',
    /** **확인하지 않은 것을 밝힌다** — 말하지 않으면 「다 됐다」로 읽힌다. */
    notConfirmed:
      '재고가 얼마나 줄었는지와 전기가 실제로 끝났는지는 이 화면이 확인하지 않았습니다 — 응답에 그 정보가 없습니다.',
  },
  notes: {
    /**
     * 보류 표식이 뜻하는 것. **해제 수단을 두지 않는다** — 보류를 걸고 푸는 것은 품질 쪽
     * 소관이고, 되돌려 보냈다고 보류가 풀리지도 않는다.
     */
    lotHold: '「보류」 표식이 붙은 자재 LOT은 품질 보류 중입니다. 이 화면에서 풀 수 없습니다.',
    /**
     * **응답을 받지 못한 실패에만** 덧붙인다. 공통 문구는 「다시 시도하세요」로 끝나는데,
     * 이 화면에서 확인 없이 다시 보내면 같은 반품이 전표 두 벌로 남는다 — 공통 쓰기 훅이
     * 호출마다 새 멱등 키를 만들어 서버가 재전송으로 보지 못한다.
     */
    submitRecheck:
      '전달됐는지 알 수 없습니다. 목록을 다시 조회해 반품 전표가 생겼는지 확인한 뒤 다시 시도하세요.',
    /**
     * 영업일이 파생값이라는 사실 — 사용자가 넣지 않은 값이 전표에 실린다. 출고 일자 라벨 옆 ⓘ 로
     * 읽힌다(관리웹 정리 시안 A).
     */
    businessDateDerived: '영업일은 출고 일자에서 나온 값으로 함께 보냅니다.',
    /**
     * 대체입고 예정이 뜻하는 것 — **입력만 받아 저장한다**(착수 이슈 §4 미결). 예정 목록으로
     * 넘어가는 링크를 두지 않는다. 체크 옆 ⓘ 로 읽힌다(관리웹 정리 시안 A).
     *
     * ERP 송신 토글 아래 「설정은 이 화면에서 바꿀 수 없습니다」는 걷었다 — 작업자가 할 일이 없는
     * 개발 사정이다(관리웹 정리 시안 A, 2026-11-20).
     */
    replacementExpectedNote:
      '대체입고 예정은 전표에 표시로만 남습니다. 입하 예정 목록으로 이어지지 않습니다.',
  },
  /**
   * 구조 코드 둘의 이름 — 계약이 공통코드 그룹으로 받지 말라고 적은 값이라(A-10 · A-16) 계약 설명의
   * 이름을 쓴다: 원천 문서 유형 `GOODS_RECEIPT` = 입고 전표, 도착지 유형 `PARTNER` = 거래처. 보내는 값은 코드다.
   */
  codeNames: {
    sourceDocumentType: { GOODS_RECEIPT: '입고 전표' },
    destinationType: { PARTNER: '거래처' },
  },
  values: {
    /** 이름 목록에 그 번호가 없다. **값이 잘못됐다는 뜻이 아니다** — 목록이 잘렸을 수도 있다. */
    unknown: '알 수 없음',
    referenceLoading: '이름 불러오는 중',
    referenceFailed: '이름 불러오기 실패',
    /**
     * 보유 수량의 두 갈래. **이름 참조의 문구를 돌려쓰지 않는다** — 「알 수 없음」은
     * *값이 잘못됐다*는 신호로 이 화면이 이미 정의해 두었는데, 보유 수량을 못 구한 것은
     * 값이 잘못된 것이 아니라 **화면이 확인하지 못한 것**이다.
     */
    onHandLoading: '불러오는 중',
    onHandUnknown: '확인하지 못함',
    /*
     * 「값이 없는 자리」 표기(「—」)를 두지 않는다 — 이 화면이 그리는 값에 nullable이 하나도
     * 없다. 계획 §4.1의 PR ②·③ 표에도 그런 자리가 없다. 쓰이지 않는 문구를 미리 두면
     * 나중에 「없음」과 「못 풀었음」이 같은 글자로 뭉개진다.
     */
    inactiveSuffix: ' (미사용)',
    /** 자재 LOT이 보류 중임을 밝히는 표식. **색에만 기대지 않는다** — 글자로 낸다. */
    lotHeld: '보류',
    /**
     * 확인 창이 참·거짓을 글자로 낸다. **체크 표시만으로 내지 않는다** — 되돌릴 수 없는
     * 조작을 확인하는 자리라 「켜져 있음」이 눈에 읽혀야 한다.
     */
    yes: '예',
    no: '아니요',
    /** 값이 없는 칸. 비워 두면 빠뜨린 것인지 없는 것인지 구분되지 않는다. */
    empty: '없음',
  },
  pageNav: {
    label: '쪽 이동',
    range: (from: number, to: number, total: number): string =>
      `${String(from)}–${String(to)} / 전체 ${String(total)}건`,
    totalOnly: (total: number): string => `전체 ${String(total)}건`,
  },
} as const;
