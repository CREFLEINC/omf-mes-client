/**
 * 생산창고 출고 — PDA `M-01-16`(피처 021 · omf-all-around#374 · 시안 3판 확정 2026-12-01).
 *
 * 생산 창고에서 W/O 로 나가는 자재를 LOT 통째로 출고한다. 라인을 고르지 않고 LOT 을 스캔해 집고, 출고 지시서 한 장을
 * 「출고 완료」 한 번으로 내보낸다. 피킹을 하나도 안 했으면 추천 LOT 전부가 나가고 알림을 한 번 확인한다.
 *
 * ⚠ 모바일 말 규칙(`apps/mobile/src/app/plain-words.test.ts`)에 따라 시안의 「줄」은 「라인」, 「단말」은 「기기」로 쓴다.
 */
export const productionIssue = {
  title: '생산창고 출고',
  menuDescription: 'W/O 자재를 LOT 통째로 출고',

  list: {
    heading: '출고 지시서',
    loading: '지시서를 불러오는 중입니다.',
    loadFailed: '지시서를 불러오지 못했습니다.',
    none: '출고할 지시서가 없습니다',
    /** 지시서 표 — 자재 출고·피킹과 같은 번호 표(PDA 최근 화면 정돈 2026-12-10). */
    columns: { no: 'No', workOrder: 'W/O', items: '자재', picked: '피킹 LOT' },
    open: (orderNo: string, workOrderNo: string) => `${orderNo} ${workOrderNo} 열기`,
    all: (count: number) => `전체 (${String(count)})`,
    warehouseChip: (warehouse: string, count: number) => `${warehouse} (${String(count)})`,
    chooseWarehouse: '창고 선택',
    noDeviceWarehouse: '기기에 연결된 창고가 없습니다. 선택한 창고는 이 기기에 기억됩니다',
    notProductionTitle: '이 기기에 지정된 창고는 생산 창고가 아닙니다',
    notProductionBody: (warehouse: string) =>
      `지정된 창고는 ${warehouse}입니다. 생산창고 출고는 생산 창고가 지정된 기기에서 할 수 있습니다.`,
  },

  order: {
    /** 작업 카드 「자세히」 — 화면에 띠로 두던 규칙(PDA 최근 화면 정돈 2026-12-10). */
    rule: {
      title: 'LOT 을 통째로 출고합니다',
      scan: '라인을 선택하지 않고 스캔해 주세요.',
      other: '같은 자재면 추천 LOT 이 아니어도 됩니다.',
    },
    scan: '자재 LOT 을 스캔해 주세요',
    scanSub: '라인을 선택하지 않아도 됩니다. LOT 을 통째로 피킹합니다',
    manual: '자재 LOT 번호',
    picking: 'LOT 을 피킹하는 중입니다.',
    loading: '지시서를 불러오는 중입니다.',
    loadFailed: '지시서를 불러오지 못했습니다.',
    change: '다른 지시 선택',
    /** 자재 · LOT 표 — 자재 줄 아래 그 자재의 피킹한 LOT · 추천 LOT 줄. */
    summary: {
      heading: '자재 · LOT',
      item: '자재 · LOT',
      requested: '요청',
      picked: '피킹',
      remaining: '남음',
      fullyPicked: '피킹 완료',
      noLotLeft: '피킹할 LOT 없음',
    },
    picked: {
      mark: '피킹함',
      outside: '추천 LOT 외',
      unpick: '피킹 취소',
      unpickLabel: (lotNo: string) => `${lotNo} 피킹 취소`,
    },
    recommended: {
      rankLabel: (rank: number) => `추천 ${String(rank)}순위`,
    },
    /** LOT 줄을 누르면 올라오는 시트. */
    lotSheet: {
      title: 'LOT',
      open: (lotNo: string) => `${lotNo} 자세히`,
      lotNo: 'LOT 번호',
      item: '자재',
      location: '위치',
      qty: '수량',
      state: '상태',
      close: '닫기',
    },
    allPicked: '모든 자재를 피킹했습니다',
    allPickedBody: '출고 완료를 눌러 주세요',
    allPickedNoLot: '피킹할 LOT 이 없는 자재가 있습니다',
    pickedTitle: (lotNo: string, qty: string) => `${lotNo} 을 피킹했습니다 (${qty})`,
    pickedOutside: '추천 LOT 외',
    pickedFull: (itemName: string, excess: string) => `${itemName} 피킹 완료(초과 ${excess})`,
    pickedNoLot: (itemName: string) => `${itemName} 피킹할 LOT 없음`,
    fifoWarn: '선출 순서가 앞선 LOT 이 남아 있습니다. 피킹할 수는 있습니다.',
    fifoAhead: (lotNo: string) => `앞선 LOT ${lotNo}`,
    alreadyPicked: '이미 피킹한 LOT 입니다',
    notPicked: (lotNo: string) => `${lotNo} · 피킹하지 않았습니다`,
    unpickedTitle: (lotNo: string) => `${lotNo} 피킹을 취소했습니다`,
    unpickFailed: '피킹을 취소하지 못했습니다. 다시 눌러 주세요.',
    offlineTitle: '연결된 뒤 다시 해 주세요',
    offlineBody: 'LOT 통째 지시서의 피킹, 출고 완료는 연결이 있어야 합니다',
    complete: '출고 완료',
  },

  /** 스캔 거절 — 계약 §1 의 코드마다 한 문구. */
  reject: {
    itemNotRequired: '이 지시서에 필요한 자재가 아닙니다',
    noRemainingNeed: '이 자재는 더 피킹할 수량이 없습니다',
    notInWarehouse: '이 생산 창고의 LOT 이 아닙니다',
    lotNotPickable: '피킹할 수 없는 LOT 입니다',
    lotNotPickableWhy: (reason: string) => `피킹할 수 없는 LOT 입니다(${reason})`,
    lotPickedElsewhere: '다른 지시서에서 피킹한 LOT 입니다',
    lotPickedElsewhereAt: (orderNo: string) => `다른 지시서에서 피킹한 LOT 입니다 (${orderNo})`,
    lotNotFound: '없는 LOT 입니다',
    stateLocked: '완료되거나 취소된 지시서입니다',
    failed: 'LOT 을 피킹하지 못했습니다. 다시 스캔해 주세요.',
  },

  /** 피킹할 수 없는 사유 — 계약 §1 「보류·불량·대기·폐기·재고 없음」. 모르는 코드는 코드 그대로 보인다. */
  notPickableReasons: {
    HELD: '보류',
    DEFECTIVE: '불량',
    PENDING: '대기',
    SCRAPPED: '폐기',
    NO_STOCK: '재고 없음',
  },

  complete: {
    title: '출고 완료',
    warn: '피킹 작업 기록이 없습니다. 실제 출고되는 자재를 꼭 확인해 주세요.',
    lotsOut: '아래 LOT 이 통째로 출고됩니다',
    counts: (items: number, lots: number) => `자재 ${String(items)} · LOT ${String(lots)}`,
    foldAll: '모두 접기',
    unfoldAll: '모두 펼치기',
    itemSum: (requested: string, issued: string, excess: string) =>
      `요청 ${requested} · 출고 ${issued} · 초과 ${excess}`,
    shortage: (qty: string) => `부족 ${qty}`,
    cancel: '취소',
    confirm: '확인 완료',
    issue: '출고',
    pickedLots: (lots: number) => `피킹한 LOT ${String(lots)} 개`,
    pickedItem: (itemName: string, requested: string, issued: string, excess: string) =>
      `${itemName} 요청 ${requested} → 출고 ${issued}(초과 ${excess})`,
    leftover: '남는 자재는 현장 반납, 창고 반납, 최종 마감의 사용 후 폐기로 정리합니다',
    blockedTitle: '출고할 수 없습니다',
    incomplete: '피킹을 시작한 지시서는 모든 자재를 피킹해야 출고할 수 있습니다',
    remaining: '피킹할 수량',
    item: '자재',
    nextLot: (lotNo: string, location: string, qty: string) =>
      `추천 LOT: ${lotNo} (${location} · ${qty})`,
    unpickAllHint: '피킹 없이 추천 LOT 으로 내보내려면 피킹한 LOT 을 모두 피킹 취소해 주세요',
    keepPicking: '계속 피킹',
    held: '보류된 LOT 이 있습니다 — 피킹 취소 뒤 다른 LOT 을 피킹해 주세요',
    heldLot: (lotNo: string, reason: string) => `${lotNo} · ${reason}`,
    heldReasonDefault: '보류',
    close: '닫기',
    changedTitle: '출고 목록이 바뀌었습니다',
    changedBody: '확인하는 사이 재고가 바뀌었습니다. 바뀐 목록을 다시 확인해 주세요',
    dropped: (lotNo: string) => `${lotNo} 은 출고 목록에서 빠졌습니다`,
    already: '이미 출고 완료된 지시서입니다',
    alreadyBy: (name: string, time: string) => `${name} · ${time}`,
    toList: '목록으로',
    confirmRequired: '피킹 작업 기록이 없는 출고는 「확인 완료」를 눌러야 합니다',
    failed: '출고하지 못했습니다. 다시 눌러 주세요.',
    previewLoading: '출고 목록을 확인하는 중입니다.',
    previewFailed: '출고 목록을 읽지 못했습니다. 다시 눌러 주세요.',
    noLots: '출고할 LOT 이 없습니다',
  },

  result: {
    title: '출고했습니다',
    summary: (goodsIssueNo: string, lots: number, mode: string) =>
      `${goodsIssueNo} · LOT ${String(lots)} 개 · ${mode}`,
    modePicked: '피킹 출고',
    modeUnpicked: '피킹 없이 완료',
    item: '자재',
    requested: '요청',
    issued: '출고',
    excess: '초과',
    next: '다른 지시 선택',
  },
} as const;
