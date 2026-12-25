export const productLotSplit = {
  title: '생산 LOT 분리',

  work: {
    title: '분리하기',
    scanLabel: '생산 LOT 스캔',
    manualLabel: 'LOT 번호',
    looking: 'LOT을 조회하는 중입니다.',
    notFound: (lotNo: string) => `이 공장에 없는 LOT입니다 (${lotNo}). 라벨을 확인해 주세요.`,
    lookupFailed: 'LOT을 조회하지 못했습니다. 연결을 확인하고 다시 스캔해 주세요.',
    idleHint: '생산 LOT 라벨을 스캔하면 위치와 수량을 입력할 수 있습니다.',
  },

  lot: {
    label: '스캔한 LOT',
    item: '품목',
    lotNo: 'LOT',
    status: '상태',
    workOrder: 'W/O',
    labelQty: 'LOT 수량',
    statuses: {
      INSPECTION_PENDING: '검사 대기',
      HOLD: '보류',
      DEFECTIVE: '불량',
      SCRAPPED: '폐기',
      VOIDED: '무효',
    } as Record<string, string | undefined>,
    queued: '확인 대기',
  },

  location: {
    label: '분리할 제품이 있는 위치',
    warehouse: (warehouseCode: string) => `${warehouseCode} 창고`,
    many: (count: number, total: string) =>
      `이 LOT이 이송되어 ${String(count)}개 위치에 있습니다. 실물을 분리할 위치를 선택해 주세요. 원래 LOT 라벨에는 ${total}에서 분리한 수량을 뺀 값이 인쇄됩니다.`,
    blocked: {
      PUTAWAY_PENDING: '적치 대기',
      NOT_PRODUCT_WAREHOUSE: '제품 창고 아님',
      MIXED_STOCK_STATUS: '상태 혼재',
    } as Record<string, string | undefined>,
    none: '분리할 수 있는 위치가 없습니다. 이 LOT이 제품 창고에 있는지 확인해 주세요.',
  },

  qty: {
    title: '분리할 수량',
    here: (qty: string) => `이 위치 수량 ${qty}`,
    awaiting: '생산 LOT을 스캔하고 위치를 선택하면 수량을 입력할 수 있습니다.',
    label: '분리할 수량(새 LOT)',
    badTitle: '수량을 확인해 주세요',
    bad: (max: string) => `1 이상, 이 위치 수량(${max})보다 작게 입력해 주세요.`,
    badInteger: '이 단위는 정수로 입력해 주세요.',
  },

  preview: {
    label: '분리 후 라벨 2장',
    parent: '원래 LOT',
    parentAction: '원래 라벨을 떼고 새로 부착',
    child: '새 LOT',
    childAction: '분리한 제품에 부착',
  },

  blocked: {
    SEMI_FINISHED_LOT: {
      title: '반제품 LOT 은 분리할 수 없습니다',
      body: '다음 공정 POP에서 자재 투입해 주세요.',
    },
    NOT_PRODUCTION_LOT: {
      title: '생산 LOT 만 분리할 수 있습니다',
      body: '자재 LOT은 이 화면에서 분리할 수 없습니다. 제품 창고의 생산 LOT 라벨을 스캔해 주세요.',
    },
    SPLIT_SERIAL_LOT: {
      title: '시리얼 관리 품목은 분리할 수 없습니다',
      body: '시리얼이 LOT에 연결되어 있어 분리하면 시리얼 조회가 맞지 않습니다. 전량 출하해 주세요.',
    },
    INVALID_STATE: {
      title: (state: string) => `분리할 수 없는 상태입니다(${state})`,
      titleNoState: '분리할 수 없는 상태입니다',
      body: '보류, 불량, 폐기, 무효 LOT은 분리할 수 없습니다. 품질 처리가 완료된 뒤 다시 스캔해 주세요.',
    },
    LOT_SPLIT_UNCONFIRMED: {
      title: '분리 확인을 먼저 해 주세요',
      body: (at: string) =>
        `이 LOT은 ${at}에 분리한 뒤 아직 PDA에서 LOT 분리 확인을 하지 않았습니다. 확인 대기 목록에서 라벨을 다시 출력할 수 있습니다.`,
      bodyNoTime:
        '이 LOT은 분리한 뒤 아직 PDA에서 LOT 분리 확인을 하지 않았습니다. 확인 대기 목록에서 라벨을 다시 출력할 수 있습니다.',
    },
    LOT_ALREADY_RESERVED: {
      title: '분리할 수 없습니다. 다른 작업에 예약된 LOT입니다',
      body: (requestNo: string) =>
        `출하 요청서 ${requestNo}에 피킹된 수량이 있습니다. 피킹을 취소하거나 출하가 완료된 뒤 다시 스캔해 주세요.`,
      bodyNoRequest:
        '예약 또는 피킹된 수량이 있습니다. 해당 작업을 해제하거나 완료한 뒤 다시 스캔해 주세요.',
    },
    PUTAWAY_PENDING: {
      title: '적치를 먼저 완료해 주세요',
      body: '적치 대기 위치에 있거나 이 위치에서 출발하는 적치 요청이 진행 중입니다. 적치를 완료한 뒤 분리해 주세요.',
    },
    NOT_PRODUCT_WAREHOUSE: {
      title: '제품 창고 위치가 아닙니다',
      body: '제품 창고(불량 창고 제외)에 있는 수량만 분리할 수 있습니다.',
    },
    MIXED_STOCK_STATUS: {
      title: '재고 상태가 섞인 위치입니다',
      body: '이 위치에 상태가 다른 재고가 섞여 있어 분리할 수 없습니다. 관리자에게 문의해 주세요.',
    },
    unknown: {
      title: '분리하지 못했습니다',
      body: '다시 스캔해 상태를 확인해 주세요.',
    },
    states: {
      HOLD: '보류',
      DEFECTIVE: '불량',
      SCRAPPED: '폐기',
      VOIDED: '무효',
    } as Record<string, string | undefined>,
  },

  queue: {
    title: '확인 대기',
    label: '확인 대기 분리',
    waiting: (count: number) => `PDA 확인 전 ${String(count)}건`,
    failedLabel: (which: string) => `${which} 인쇄 실패`,
    parentQty: '원래',
    choose: (lotNo: string) => `${lotNo} 분리 선택`,
    newTag: '신규',
    emptyTitle: '확인 대기 분리가 없습니다',
    emptyBody: '분리한 LOT은 PDA 확인 전까지 여기에 표시됩니다.',
    loadFailedTitle: '확인 대기 목록을 불러오지 못했습니다',
    loadFailedBody: '연결을 확인한 뒤 다시 불러와 주세요.',
    retry: '다시 불러오기',
  },

  bar: {
    label: '분리 작업',
    split: '분리하고 라벨 2장 출력',
    splitQty: (qty: string) => `${qty} 분리하고 라벨 2장 출력`,
    lead: {
      worker: '작업자 사번을 확인해 주세요.',
      scan: '분리할 생산 LOT을 스캔해 주세요.',
      blocked: '이 LOT은 분리할 수 없습니다.',
      location: '분리할 제품이 있는 위치를 선택해 주세요.',
      qty: '분리할 수량을 입력해 주세요.',
      badQty: '분리할 수량을 확인해 주세요.',
      ready: '위치와 수량을 확인해 주세요.',
      reprint: (itemName: string) => `${itemName} 분리 라벨 선택`,
    },
    reprint: '선택한 분리 라벨 2장 다시 출력',
    splitting: '분리 중',
  },

  dialog: {
    splitTitle: '라벨 2장 출력 (원래 LOT은 새 수량 라벨로 교체)',
    reprintTitle: '재출력 사유',
    parentCaption: (seq: number) => `원래 LOT 재발행 #${String(seq)} (사유 LOT 분리 자동 지정)`,
    parentFirstCaption: (seq: number) => `원래 LOT 첫 발행 #${String(seq)}`,
    childCaption: (seq: number) => `새 LOT 첫 발행 #${String(seq)}`,
    parentReprint: '원래 LOT 다시 출력',
    childReprint: '새 LOT 다시 출력',
    oldLabel: (qty: string) => `원래 상자의 이전 라벨(수량 ${qty})은 제거해 주세요.`,
    close: '닫기',
    print: '2장 인쇄',
    reasonLabel: '사유',
    reasonNeed: '사유를 선택해 주세요',
    labelName: (lotNo: string) => `라벨 ${lotNo}`,
  },

  result: {
    split: (childLotNo: string) => `분리했습니다. 새 LOT ${childLotNo}`,
    printedTitle: '라벨 2장을 출력했습니다',
    printedBody:
      '실물을 나눠 라벨을 부착한 뒤 PDA의 LOT 분리 확인에서 두 라벨을 스캔해 주세요. 확인 전에는 두 LOT 모두 출하 피킹할 수 없습니다.',
    reprinted: '라벨 2장을 다시 출력했습니다',
    failedTitle: (count: number, which: string) =>
      `${String(count)}장을 인쇄하지 못했습니다(${which})`,
    failedBody: '분리는 완료되었습니다. 확인 대기 목록에서 해당 분리를 선택해 다시 출력해 주세요.',
    whichParent: '원래 LOT 라벨',
    whichChild: '새 LOT 라벨',
    whichBoth: '두 라벨',
    shellUnavailable: '이 단말에서 인쇄할 수 없습니다. 확인 대기 목록에서 다시 출력해 주세요.',
    reportFailed: '라벨은 인쇄되었지만 인쇄 결과를 전송하지 못했습니다. 연결을 확인해 주세요.',
    notPrinted:
      '분리는 완료되었고 라벨은 출력하지 않았습니다. 확인 대기 목록에서 해당 분리를 선택해 출력해 주세요.',
    splitFailed: '분리하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
    reprintFailed: '라벨을 다시 발행하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
    forbidden: '이 단말에는 라벨 출력 권한이 없습니다. 관리자에게 문의해 주세요.',
  },

  pc: {
    lotNo: 'LOT 번호',
    scanPlaceholder: '생산 LOT 번호 스캔',
    lotTitle: '분리할 LOT',
    labelQty: (qty: string): string => `라벨 수량 ${qty}`,
    pick: '선택',
    pickLocation: (code: string): string => `${code} 선택`,
    warehouse: '창고',
    locationCode: '위치 코드',
    onHand: '보유',
    selectable: '분리 가능',
    canSplit: '가능',
    awaitingLot: '생산 LOT 번호를 스캔하면 위치가 표시됩니다.',
    qtyTitle: '분리 수량',
    childQty: '새 LOT 수량',
    parent: '기존 LOT',
    child: '새 LOT',
    queueTitle: 'PDA 확인 대기',
    rows: (count: number): string => `${count.toLocaleString('ko-KR')}건`,
    reprint: '라벨 재출력',
    splitAt: '분리 일시',
    parentLotNo: '기존 LOT 번호',
    parentQty: '기존 수량',
    childLotNo: '새 LOT 번호',
    newQty: '새 수량',
    worker: '작업자',
    label: '라벨 출력',
    printed: '성공',
    notPrinted: '미출력',
    parentFailed: '기존 LOT 실패',
    childFailed: '새 LOT 실패',
    bothFailed: '실패',
  },
};
