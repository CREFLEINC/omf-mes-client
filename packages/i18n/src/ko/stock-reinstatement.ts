export const stockReinstatement = {
  title: '재고 재등록',
  breadcrumbRoot: '영업 / 출하 관리',
  /** 「재등록 입력」 제목 옆 ⓘ — 재등록이 LOT 을 새로 만들지 않는다는 규칙(관리웹 정리 시안 A). */
  scopeNotice: '재등록해도 새 LOT을 만들지 않습니다. 원 LOT과 반품 이력이 그대로 이어집니다.',
  panes: {
    candidates: '재등록 대기',
    detail: '선택한 LOT',
    history: '판정 이력',
    form: '재등록 입력',
  },
  fields: {
    sourceWarehouse: '현재 창고',
    /** 재고를 옮겨 갈 창고 — 서버 toWarehouseId(사용자 지시 2026-12-02 「이동할 창고」). */
    targetWarehouse: '이동할 창고',
    /** 재등록 창의 출발 위치 — 그 LOT 의 보류 재고가 있는 창고 · 위치(읽기 전용). */
    sourceLocation: '출발 위치',
    targetLocation: '대상 위치',
    completedOnly: '판정 완료만',
    lot: '제품 LOT',
    /** omf-all-around#207 — LOT 칸 이름은 LOT 종류로 고른다(처분 유형과 무관). */
    materialLot: '자재 LOT',
    productionLot: '생산 LOT',
    /** 목록 머리 — 제품·자재 LOT 이 함께 나온다(처분 유형과 LOT 종류는 따로 움직인다). */
    anyLot: 'LOT',
    itemCode: '품목코드',
    itemName: '품목명',
    qty: '수량',
    disposition: '처분',
    decidedAt: '판정일시',
    expiry: '유효기간',
    hold: '해제할 보류',
    releaseReason: '해제 사유',
    reason: '재등록 사유',
    remarks: '비고',
  },
  actions: {
    selectRow: (lotNo: string): string => `${lotNo} 선택`,
    prevPage: '이전',
    nextPage: '다음',
    confirm: '재등록 확인',
    submit: '재등록 확정',
    keepEditing: '계속 입력',
    close: '닫기',
  },
  accessibility: {
    candidateLoading: '재등록 대기 목록 불러오는 중',
    pagination: '재등록 대기 목록 쪽 이동',
  },
  filters: {
    allWarehouses: '전체 불량창고',
    noWarehouse: '불량창고 선택지를 불러오지 못했습니다. 창고 조건 없이 조회합니다.',
  },
  values: {
    normal: '정상',
    rework: '재작업 완료',
    concession: '특채',
    /** omf-all-around#207 — 특채는 보류·해제 사유를 묻지 않는다. */
    concessionNote:
      '특채 재고입니다. 보류는 특채 적용 때 이미 닫혔고, 불량창고 재고만 고른 창고로 옮겨 정상·가용으로 등록합니다.',
    empty: '—',
    noExpiry: '없음',
    remainingDays: (days: number): string => `잔여 ${String(days)}일`,
    expiredDays: (days: number): string => `${String(days)}일 경과`,
    holdingQty: (qty: number): string => `현재 보유 ${String(qty)}`,
    partial: (qty: number): string => `${String(qty)}가 불량창고에 남습니다.`,
    full: '현재 보유 수량 전부를 재등록합니다.',
    page: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / 전체 ${String(total)}건`,
  },
  history: {
    opened: '부적합 등록',
    held: '반품 LOT 보류',
    decided: '처분 판정',
    noSource: '판정 이력을 불러올 수 없습니다.',
  },
  form: {
    warehouseRequired: '대상 창고를 선택하세요.',
    locationRequired: '이 창고는 재고를 둘 위치가 여럿입니다. 대상 위치를 선택하세요.',
    holdRequired: '해제되지 않은 보류를 선택하세요.',
    qtyRequired: '수량을 1 이상 입력하세요.',
    qtyExceeded: (qty: number): string => `현재 보유 ${String(qty)}를 넘을 수 없습니다.`,
    releaseReasonRequired: '해제 사유를 선택하세요.',
    releaseReasonUnavailable: '해제 사유 목록을 불러오지 못해 확정할 수 없습니다.',
    optionalReasonEmpty: '등록된 재등록 사유가 없습니다. 선택 항목이므로 확정을 막지 않습니다.',
    selectPlaceholder: '선택하세요',
    /** 열린 보류가 없을 때 「해제할 보류」 칸 안내(사용자 지시 2026-12-02). */
    noReleasableHold: '해제할 보류 수량이 없습니다.',
    noStockableLocation: '이 창고에는 재고를 둘 수 있는 위치가 없습니다. 다른 창고를 선택하세요.',
    /** omf-all-around#375 — 품목유형에 맞는 창고(자재 → 자재창고 · 제품 → 제품창고)가 하나도 없다. */
    noTargetWarehouse:
      '이 품목을 옮길 수 있는 창고가 없습니다. 창고 관리에서 창고를 먼저 등록하세요.',
  },
  warning: {
    title: '재등록하면 이 LOT이 출하 가능해집니다',
    transition: 'Lot Status: Hold → Release',
    /** 대상 창고는 품목유형에 따라 다르다(omf-all-around#375) — 고르기 전에는 「대상 창고」. */
    stock: (target: string, qty: number): string => `재고: 불량창고 → ${target} ${String(qty)}`,
    /** omf-all-around#207 — 특채는 LOT 이 이미 정상이라 상태 전이 줄이 없다. */
    concessionTitle: '재등록하면 이 특채 재고를 다른 재고와 똑같이 쓸 수 있습니다',
    concessionStock: (qty: number): string =>
      `재고: 불량창고 → 고른 창고 ${String(qty)} (정상·가용)`,
    noUndo: '되돌리기 버튼은 없습니다. 다시 막으려면 판정·보류 절차를 거쳐야 합니다.',
    shelfLife: (days: number): string =>
      days < 0
        ? `유효기간이 ${String(Math.abs(days))}일 지났습니다. 출하 전에 유효기간 정책을 확인하세요.`
        : `잔여 ${String(days)}일입니다. 고객의 최소 잔여 유효기간보다 짧으면 출하할 수 없습니다.`,
  },
  confirm: {
    /** 제목이 묻는 말 — 본문에 질문을 되풀이하지 않는다(사용자 개선안 · #360). */
    title: '재고를 재등록할까요?',
    /** 재등록 위치 — 대상 창고와 위치를 한 묶음으로. */
    targetPlace: '재등록 위치',
    after: '재등록하면 지정한 위치에서 가용 재고로 사용할 수 있습니다.',
    irreversible:
      '확정 후에는 이 화면에서 되돌릴 수 없습니다. 사용을 다시 제한하려면 판정·보류 절차를 거쳐야 합니다.',
  },
  success: (qty: number): string => `${String(qty)} 재고를 재등록했습니다.`,
  /** 입력 창 단추 왼쪽의 경고 안내(omf-all-around#375). */
  irreversibleNote: '확정하면 취소할 수 없습니다.',
  empty: {
    title: '재등록 대기 건이 없습니다',
    description: '정상 판정 또는 재작업 완료 후속 처리가 남은 건만 표시됩니다.',
    selectionTitle: '선택한 LOT이 없습니다',
    selectionDescription: '왼쪽 목록에서 재등록할 LOT을 선택하세요.',
    selectionLoading: '선택한 LOT 정보 불러오는 중',
    selectionLoadError: '선택한 LOT의 최신 정보를 불러오지 못했습니다. 잠시 후 다시 시도하세요.',
    relatedLoadError:
      '재등록에 필요한 최신 정보를 모두 불러오지 못했습니다. 정보가 확인될 때까지 확정할 수 없습니다.',
  },
  conflict: {
    already: '이미 재등록된 판정입니다. 대기 목록을 다시 불러왔습니다.',
    released: '보류가 다른 경로에서 먼저 해제되었습니다. 대기 목록을 다시 확인하세요.',
    notEligible: '현재 판정은 재등록할 수 없습니다. 대기 목록을 다시 확인하세요.',
    /*
     * ⛔ `version`(낙관적 잠금 경합 전용 문구)은 더 두지 않는다 — 통보 221로 이 오퍼레이션의
     * 모든 409에 `conflictCause`가 실려 `VERSION_CONFLICT`는 이제 공용 `SaveErrorBanner`가
     * `messages.conflict.user`·`erpSync`·`workerLease`로 원인별로 말한다(화면의 `conflictMessage`
     * 참고). 한 문구로 셋을 뭉뚱그리지 않기 위해 공용 문구에 자리를 넘긴다.
     */
  },
} as const;
