/**
 * W-04-10 제품 폐기 요청.
 *
 * ⭐ **`W-01-06`(자재 폐기 요청)의 대칭이고 골격을 그대로 쓴다** — 요청 → 승인 → 기타출고 3단과
 * 「승인 완료 후에만 출고」 잠금이 같다. 다른 것은 대상이 제품이라는 것과 **처분 결정에서
 * 온다**는 것뿐이다.
 *
 * ⛔ **「품의」가 아니라 「요청」이다**(2026-08-16 개칭 · 확정 DR-009). MES 는 품의서를 기안하지
 * 않는다 — 여기의 상신은 **MES 내부 결재**이고 외부 품의서가 아니다. 외부 품의서 번호·첨부·
 * 승인 확인 게이트를 두지 않는다.
 *
 * ⛔ **폐기 «계정»을 묻지 않는다** — 회계는 이 시스템 밖이다(DR-009 · 회신 E-4 종결).
 * 대신 **「누가 가져갔나」를 적는다** — 자체 폐기 체크 또는 폐기 거래처(DR-013).
 */
export const productDisposalRequest = {
  title: '제품 폐기 요청',
  breadcrumbRoot: '영업 / 출하 관리',
  /**
   * ⛔ 승인·반려는 이 화면에 없다 — 결재함 소관이다(J-10). 어디서 하는지를 「결재선」 · 「결재 진행」 옆
   * ⓘ 로 둔다(관리웹 정리 시안 A — 화면 머리의 설명 띠는 걷었다).
   */
  approvalWhere: '결재는 결재함에서 합니다.',
  panes: {
    targets: '폐기 대상',
    request: '폐기 요청',
    history: '처리 이력',
  },
  targets: {
    loading: '폐기 대상 불러오는 중',
    loadFailed: '폐기 대상을 불러오지 못했습니다',
    empty: '후속 처리가 남은 처분 결정이 없습니다',
    emptyDescription: '처분 판정이 끝나야 여기에 나타납니다.',
    selectAll: '이 쪽의 대상 모두 선택',
    selectRow: (lotNo: string): string => `${lotNo} 선택`,
    fields: {
      lotNo: 'LOT',
      itemCode: '품목코드',
      itemName: '품목명',
      qty: '수량',
      nonconformanceNo: '부적합',
      disposition: '처분',
      decidedAt: '판정일',
      decidedBy: '판정자',
    },
    /**
     * §5-2 — ⛔ **판정 없이 폐기할 수 없다.** 목록에 안 오는 이유를 적지 않으면 「왜 내 LOT이
     * 없지」가 된다.
     */
    judgmentRequired: '판정 없이 폐기할 수 없습니다. 재작업/폐기 판정 의뢰에서 먼저 의뢰하세요.',
    /**
     * ⭐ **값이 닫혀 표시명을 붙인다**(통지 #674). 한때 날코드를 그대로 내보였다 — 값 목록이
     * 없어 이름을 지어낼 수 없었기 때문이고, 이제는 계약이 셋으로 닫았다.
     *
     * ⚠ **질의가 폐기로 좁히지만 세 값을 다 둔다** — 좁힘이 풀리는 날 이 표가 비면 화면에
     * 빈칸이 뜬다. 값 집합을 그대로 덮어 두는 편이 싸다.
     */
    disposition: {
      SCRAP: '폐기',
      REWORK: '재작업',
      NORMAL: '정상',
    },
    selected: (count: number, qty: string): string => `선택 ${String(count)}건 · 합계 ${qty}`,
  },
  request: {
    reasonLabel: '사유',
    /**
     * §5-5 — ⭐ **처분 사유를 인용해 기본값으로 채운다.** 결재함에서 이 문장이 목록 요약을
     * 겸하므로(승인 요청에 업무 값이 사유 하나뿐이다) 인용해 두면 **승인자가 판정 근거를 바로
     * 본다.** ⚠ 편집은 허용한다 — 판정 사유와 폐기 사유가 다를 수 있다.
     */
    reasonHelp: '기존 처분 사유가 자동으로 입력됩니다. 필요한 경우 수정해 주세요.',
    reasonRequired: '사유를 입력하세요',
    reasonTooLong: '사유가 너무 깁니다. 500자까지 입력하세요',
    /** 요청 뒤에는 되돌릴 수 없다는 주의(사용자 지시 2026-12-02). */
    noUndo: '승인 요청시 취소가 불가합니다.',
    qtyLabel: '수량',
    routeLabel: '결재선',
    routeChecking: '결재선 확인 중',
    /** ⚠ 단계 수는 목록 응답에 없다 — 「몇 단계인가」를 지어내지 않는다. */
    routeFound: '확인됨',
    /** §6 — 결재선이 없으면 상신할 곳이 없다. 어디서 정의하는지를 함께 말한다. */
    routeMissing: '폐기 요청 결재선이 없습니다. 결재선 관리에서 먼저 정의하세요.',
    routeFailed: '결재선을 확인하지 못했습니다',
    submit: '승인 요청',
    /**
     * ⭐ **상신 응답은 202 다** — 오프라인 큐가 아니라 **진짜 서버 비동기 결재**다. 「접수됐고
     * 결재선이 돈다」는 뜻이니 화면이 그렇게 말한다.
     */
    submitted: '폐기 요청을 접수했습니다. 결재선을 따라 승인이 진행됩니다.',
    /** omf-all-around#375 — 폐기 처리 탭 목록 위 단추 · 요청 창. */
    open: '폐기 요청',
    close: '닫기',
    /** 현황 관리에서 고른 LOT 의 판정이 처리 대기 폐기 판정에 없다 — 이미 요청했거나 메뉴 범위 밖이다. */
    notPending:
      '이 LOT은 폐기 요청할 판정이 없습니다. 이미 요청했다면 폐기 탭 또는 [일괄 폐기]에서 확인하세요.',
  },
  issue: {
    typeLabel: '출고 유형',
    /**
     * ⭐ DR-013 — 회계 계정은 안 적되 **「누가 가져갔나」는 적는다.** 자체 폐기면 도착지 짝을
     * 통째로 비운다 — 나가서 없어지는 물건에는 도착지가 없다. 체크하면 거래처 칸이 잠기고 비는 것이
     * 눈에 보여 그 설명을 칸 아래에 두지 않는다(관리웹 정리 시안 A).
     */
    selfDisposal: '자체 폐기(외부 업체 없음)',
    /** 폐기 업체가 하나도 없을 때 — 자체 폐기가 켜져 고정된 까닭(사용자 지시 2026-12-02). */
    noPartnerNote: '등록된 폐기 업체가 없어 자체 폐기로 요청합니다.',
    partnerLabel: '폐기 거래처',
    partnerPlaceholder: '폐기 거래처를 선택하세요',
    partnerFailed: '폐기 거래처를 불러오지 못했습니다',
    reasonLabel: '출고 사유',
    /** 흐린 문구(사용자 지시 2026-12-02). */
    reasonPlaceholder: '출고 사유를 선택하세요',
    submit: '기타출고 처리',
    /** ⛔ 전기는 «고른 전표»에 거는 조작이다 — 무엇에 걸지 정해야 열린다. */
    pickRow: '전표를 고르면 출고할 수 있습니다.',
    /**
     * ⛔ **「상신했는가」는 승인 «상태» 파생이 아니다** — 요청 번호가 있는가라는 사실이다.
     * 막지 않으면 화면이 「상신하지 않은 전표입니다」를 띄운 자리에서 전기가 나간다.
     */
    notSubmitted: '아직 상신하지 않은 전표입니다. 승인 요청을 먼저 올리세요.',
    /** ⚠ 목록에 자재 폐기 전표가 섞여 온다 — 남의 화면 업무를 여기서 끝내지 않는다. */
    notOurs: '이 화면이 만든 전표가 아닙니다. 자재 폐기 요청 화면에서 처리하세요.',
    tokenLoading: '전표를 확인하는 중입니다',
    /** ⚠ 「막혔다」가 아니라 「못 물었다」다 — 갈라 적지 않으면 없는 문제를 찾으러 간다. */
    tokenFailed: '전표를 불러오지 못해 출고할 수 없습니다. 다시 불러오세요.',
    posted: '기타출고를 처리했습니다. 재고가 빠졌습니다.',
    /**
     * §5-4 · J-8 — ⭐ **승인은 자물쇠를 풀 뿐이다.** 승인이 끝나도 출고는 «여기서 다시»
     * 눌러야 한다. 안 적으면 승인 났으니 끝난 줄 안다.
     */
    unlockNote: '승인은 자물쇠를 풀 뿐입니다. 출고는 승인 뒤에 여기서 다시 누릅니다.',
    /*
     * ⛔ **「승인 없이 출고할 수 없습니다」를 화면 문구로 두지 않는다.**
     *
     * 그렇게 적으려면 화면이 승인 여부를 «판정»해야 하는데, 상태 값이 계약에서 아직 열린
     * 문자열이라 판정할 수 없다. 앞질러 적으면 승인이 끝난 뒤에도 그 문장이 남는다.
     * 승인 전이라는 사실은 **서버의 400 문구**가 말한다(J-8 · 통지 #674).
     */
  },
  lock: {
    selectNone: '폐기할 대상을 선택하세요',
    reason: '사유를 입력하세요',
    route: '결재선이 있어야 요청할 수 있습니다',
    issueReason: '폐기 사유를 고르세요',
    destination: '폐기 거래처를 고르거나 자체 폐기를 체크하세요',
    saving: '처리하는 중입니다',
  },
  /**
   * 출발 자리를 푸는 말들.
   *
   * ⛔ **전부 「막혔다」이고 사유가 다 다르다.** 한 문구로 뭉치면 사용자가 무엇을 고쳐야 하는지
   * 모른 채 같은 버튼을 다시 누른다.
   */
  placement: {
    noTarget: '폐기할 대상을 선택하세요',
    pending: '재고 위치를 확인하는 중입니다',
    lotMissing: 'LOT 이 실리지 않은 판정 건이 있어 출고 줄을 만들 수 없습니다',
    notFound: '고른 LOT 의 재고 위치를 찾지 못했습니다. 재고 현황에서 확인하세요',
    /** ⚠ 「없다」가 아니라 「못 물었다」다 — 접으면 실패가 영원한 「확인하는 중」이 된다. */
    failed: '재고 위치를 불러오지 못했습니다',
    /**
     * ⛔ **판정 수량이 그 자리의 보유량을 넘으면 막는다.**
     *
     * 넘긴 채 보내면 서버가 400 으로 되돌리는데, 그 실패가 「되돌릴 수 있는 실패」라 해도
     * 사용자는 무엇이 틀렸는지 모른 채 승인까지 올린 뒤에야 안다. ⚠ 상한은 **보유량**이지
     * 가용량이 아니다 — 폐기 대상은 바로 그 보류·차단된 재고일 가능성이 크다.
     */
    overOnHand: (lotNo: string): string => `${lotNo} 의 판정 수량이 그 자리의 보유량보다 많습니다`,
    /** ⛔ 화면이 첫 줄을 고르면 «조용히» 틀린 선반에서 빠진다. 사람이 정할 일이다. */
    split: '고른 LOT 이 여러 위치에 나뉘어 있습니다. 재고를 한 위치로 모은 뒤 요청하세요',
    /** 전표 하나에 출발 창고는 하나다 — 나눠 올릴 일을 한 벌로 접지 않는다. */
    mixedWarehouse: '고른 대상이 서로 다른 창고에 있습니다. 창고별로 나누어 요청하세요',
  },
  history: {
    loading: '처리 이력 불러오는 중',
    loadFailed: '처리 이력을 불러오지 못했습니다',
    emptyTitle: '기타출고 전표가 없습니다',
    /**
     * ⚠ **물러난 수준**(A-11). 목록 질의에 원천 문서 유형 축이 없어 자재 폐기(W-01-06)가 만든
     * 전표가 섞여 온다. ⛔ 화면이 거르지 않는다 — 쪽 단위 목록을 거르면 총 건수와 어긋난다(L-11).
     * 섞인다는 사실을 적고 «원천» 열로 가린다.
     */
    mixedNotice:
      '기타출고 전표를 모두 보입니다. 자재 폐기 전표가 섞여 있으니 원천 열을 확인하세요.',
    sourceProduct: '제품 폐기',
    sourceMaterial: '자재 폐기',
    sourceOther: '그 밖',
    fields: {
      no: '출고번호',
      source: '원천',
      issuedAt: '출고일시',
      status: '상태',
      reason: '사유',
      approval: '결재',
    },
  },
  /**
   * 결재 진행 — **읽기만 한다**(J-10). 승인·반려는 결재함 몫이다.
   */
  approval: {
    title: '결재 진행',
    /** 결재 진행 칸 — 처리 상태 라벨 · 결재 내역(단계 · 승인자 · 결과) 한 줄씩(사용자 지시 · omf-all-around#395). */
    statusLabel: '처리 상태',
    historyLabel: '결재 내역',
    stepNo: (stepNo: number): string => `${String(stepNo)}단계`,
    pickRow: '전표를 고르면 결재 진행을 보입니다.',
    /** ⛔ 「상신 안 함」과 「못 물었다」를 가른다 — 같은 말로 적으면 없는 요청을 찾으러 간다. */
    notSubmitted: '상신하지 않은 전표입니다',
    submitted: '상신됨',
    loading: '결재 진행 불러오는 중',
    loadFailed: '결재 진행을 불러오지 못했습니다',
    approved: '승인',
    /** ⭐ 반려를 승인과 같은 「완료」로 접지 않는다 — 되돌릴 수 없는 폐기 앞의 오독은 비싸다. */
    rejected: '반려',
    /** ⚠ 계약이 「대기」를 값으로 두지 않는다 — 판정의 «부재»가 곧 대기다. */
    waiting: '대기',
    unknownApprover: '승인자를 받지 못했습니다',
  },
  errors: {
    /**
     * ⭐ **전표는 남아 있다는 것을 먼저 말한다.** 「저장 실패」로만 적으면 사용자가 다시 눌러
     * 전표를 한 벌 더 만든다 — 되돌릴 수 없는 폐기 전표다.
     */
    submitTokenMissing:
      '폐기 전표는 만들어졌지만 상신하지 못했습니다. 다시 만들지 말고 결재함에서 이 전표를 확인하세요.',
    /** 409 DISPOSAL_ALREADY_REQUESTED(omf-all-around#375) — 같은 판정은 다시 요청할 수 없다. */
    alreadyRequested: '이 판정은 이미 폐기 요청했습니다. 결재함에서 진행 상황을 확인하세요.',
  },
  /** [일괄 폐기] 팝업의 여러 판정 요청 — 판정마다 전표 하나(omf-all-around#395 · 명세 5-2). */
  batch: {
    title: '일괄 폐기',
    summary: (done: number, failed: number): string =>
      `${String(done)}건 요청 · 실패 ${String(failed)}건`,
    allDone: (count: number): string =>
      `${String(count)}건을 판정마다 전표로 요청했습니다. 결재선을 따라 승인이 진행됩니다.`,
    failedTitle: '요청하지 못한 판정',
    createFailed: '전표를 만들지 못했습니다',
    submitFailed: (no: string): string =>
      `전표 ${no}는 만들어졌지만 상신하지 못했습니다. 처리 이력에서 [재상신]하세요`,
    retryFailed: '실패한 것만 다시 요청',
    running: '요청하는 중입니다',
  },
  /** 처리 이력 검색 — 출고번호 · 출고 기간(omf-all-around#395). 용어는 앱 전체와 같은 「출고번호」(사용자 지시). */
  search: {
    label: '처리 이력 검색',
    /** [일괄 폐기] 팝업 목록 상자 제목(사용자 지시). */
    listTitle: '폐기 전표 목록',
    q: '출고번호 검색',
    qPlaceholder: '출고번호를 입력하세요',
    from: '출고 시작일 선택',
    to: '출고 종료일 선택',
    submit: '조회',
    reset: '초기화',
  },
  /** 전표 상태(명세 5장) — 「폐기」 탭과 팝업이 같은 말을 쓴다. */
  state: {
    notSubmitted: '상신 안 됨',
    loading: '확인 중',
    failed: '확인 못 함',
    waiting: '승인 대기',
    approved: '승인',
    rejected: '반려',
    other: '그 밖',
    posted: '출고 완료',
    notPosted: '출고 전',
  },
  stateNote: {
    notSubmitted: '상신하지 못한 전표입니다. [재상신]으로 이어 가세요',
    waiting: '승인이 끝나면 [기타출고 처리]가 생깁니다',
    rejected: '반려된 전표입니다. [폐기 요청]으로 다시 요청하세요',
    reRequested: '반려된 전표입니다. 이 판정은 이미 다시 요청했습니다',
    failed: '결재 상태를 확인하지 못했습니다',
    other: '이 전표는 여기서 이어 갈 처리가 없습니다',
  },
  /** [기타출고 처리] 확인 창 — 전표 전체 LOT · 수량(명세 4-1 · 5-1). */
  postConfirm: {
    title: '기타출고 처리',
    question: (no: string): string => `전표 ${no}를 출고하시겠습니까?`,
    lot: 'LOT 번호',
    qty: '수량',
    total: (count: number, qty: string): string => `합계 ${String(count)}건 ${qty}`,
    irreversible: '전표 전체가 출고됩니다. 되돌릴 수 없습니다',
    loading: '전표 줄 불러오는 중',
    loadFailed: '전표 줄을 불러오지 못했습니다',
    cancel: '취소',
    submit: '출고',
  },
  /** [재상신] — 상신 안 된 전표를 같은 전표로 결재에 올린다(명세 5-2). */
  resubmit: {
    open: '재상신',
    title: '재상신',
    note: '같은 전표로 결재를 올립니다. 새 전표는 만들지 않습니다.',
    reasonLabel: '상신 사유',
    reasonPlaceholder: '상신 사유를 입력하세요',
    cancel: '취소',
    submit: '상신',
    done: '결재를 다시 올렸습니다. 결재선을 따라 승인이 진행됩니다.',
  },
  /** 현황 관리 상세 박스 「폐기」 탭(omf-all-around#395 · 명세 4장). */
  tab: {
    /* 선택칸은 기타출고 · 폐기 요청을 할 수 있는 전표에만 둔다(사용자 지시 · omf-all-around#395). */
    checkAll: '전체 선택',
    checkRow: (no: string): string => `${no} 선택`,
    checkGuide: '기타출고·폐기 요청할 전표만 체크됩니다. 나머지는 눌러서 정보만 봅니다',
    loading: '폐기 이력 불러오는 중',
    loadFailed: '폐기 이력을 불러오지 못했습니다',
    empty: '폐기 이력이 없습니다',
    locationNotice: '같은 창고 · 품목의 다른 위치 LOT도 함께 보입니다',
    pickTitle: '선택한 전표가 없습니다',
    pickRow: '전표를 고르면 결재 진행과 처리 단추를 보입니다.',
    fields: {
      no: '출고번호',
      lot: 'LOT 번호',
      location: '위치',
      qty: '수량',
      approval: '결재',
      issue: '출고',
      issuedAt: '출고 일시',
    },
  },
  /** 여러 전표를 고르면 — 승인이 끝난 출고 전 전표를 한 번에 기타출고한다(omf-all-around#395). */
  batchPost: {
    selected: (count: number): string => `전표 ${String(count)}건 선택`,
    postable: (count: number): string => `출고할 수 있는 전표 ${String(count)}건`,
    excluded: (count: number): string =>
      `승인이 끝나지 않았거나 이미 출고한 전표 ${String(count)}건은 빼고 출고합니다`,
    nonePostable: '고른 전표 중 출고할 수 있는 전표가 없습니다',
    submit: (count: number): string => `기타출고 처리 (${String(count)}건)`,
    confirmTitle: '기타출고 처리',
    question: (count: number): string => `전표 ${String(count)}건을 출고하시겠습니까?`,
    running: '출고하는 중입니다',
    allDone: (count: number): string => `전표 ${String(count)}건을 출고했습니다`,
    summary: (done: number, failed: number): string =>
      `${String(done)}건 출고 · 실패 ${String(failed)}건`,
    failedTitle: '출고하지 못한 전표',
    retryFailed: '실패한 것만 다시 출고',
  },
  confirm: {
    title: '폐기 요청',
    question: (count: number, qty: string): string =>
      `대상 ${String(count)}건 · 합계 ${qty}을(를) 폐기 요청하시겠습니까?`,
    approvalNote: '요청은 결재선을 따라 올라갑니다. 승인 뒤에 출고할 수 있습니다.',
    irreversible: '요청을 올린 뒤에는 화면에서 철회할 수 없습니다. 번복은 결재함의 반려로 합니다.',
    cancel: '취소',
    submit: '승인 요청',
  },
  /*
   * A-11 — 물러난 수준(폐기 계정은 MES 밖 · 상신 철회 경로 없음)은 화면에 늘 세우지 않는다(관리웹 정리
   * 시안 A). 계정은 묻는 칸이 없을 뿐이고, 철회할 수 없다는 사실은 요청 확인 창(`confirm.irreversible`)이
   * 올리기 전에 말한다.
   */
} as const;
