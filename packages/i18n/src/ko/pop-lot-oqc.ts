export const popLotOqc = {
  title: 'LOT 판정',

  scan: {
    label: 'LOT 라벨',
    hint: 'LOT 라벨을 스캔해 주세요',
    notFound: '이 공장의 LOT이 아닙니다. 라벨을 다시 확인해 주세요.',
    loadFailed: 'LOT을 불러오지 못했습니다.',
    openedRequest: (no: string): string => `출하 피킹된 LOT이라 출하 OQC 의뢰 ${no}를 열었습니다`,
  },

  lot: {
    section: '스캔한 LOT',
    empty: 'LOT 라벨을 스캔하면 검사할 LOT이 나타납니다',
    lotNo: 'LOT',
    stock: '재고',
    stockLine: (warehouse: string, qty: string, uom: string): string =>
      `${warehouse} ${qty} ${uom}`,
    noStock: '없음',
    receivable: '입고 전',
    qtyLine: (qty: string, uom: string): string => `${qty} ${uom}`,
    lastInspected: '마지막 검사',
    lastJudgment: (round: number, judgment: string): string => `${String(round)}차 ${judgment}`,
    lastRemoval: '지난 판정',
  },

  blocked: {
    NOT_PRODUCTION_LOT: {
      title: '제품 LOT이 아닙니다',
      detail: '자재와 공정 반제품 LOT은 판정하지 않습니다.',
    },
    LOT_ALREADY_PICKED: {
      title: '출하 피킹된 LOT입니다',
      detail: '출하작업지시의 OQC 의뢰에서 판정합니다.',
    },
    LOT_DEFECTIVE: {
      title: '불량 처리 중인 LOT입니다',
      detail: '불합격 LOT은 재작업 창고에 도착한 뒤 재검할 수 있습니다.',
    },
    REWORK_NOT_DONE: {
      title: '재작업이 끝나지 않은 LOT입니다',
      detail: '재작업 실적을 처분 수량만큼 모두 등록한 뒤 판정할 수 있습니다.',
    },
    LOT_ON_HOLD: {
      title: '보류 중인 LOT입니다',
      detail: '보류를 푼 뒤 판정할 수 있습니다.',
    },
    PQC_PENDING: {
      title: 'PQC 판정 전인 LOT입니다',
      detail: 'PQC 판정 뒤 검사할 수 있습니다.',
    },
    NO_STOCK: {
      title: '제품 창고 재고와 입고 전 수량이 없습니다',
      detail: '이동 중이면 받은 뒤 검사할 수 있습니다.',
    },
    PLAN_NOT_FOUND: {
      title: '이 품목의 OQC 기준이 없습니다',
      detail: '관리자에게 알려 주세요.',
    },
    other: {
      title: '이 LOT은 판정할 수 없습니다',
      detail: '관리자에게 알려 주세요.',
    },
  },

  entry: {
    section: '검사 항목',
    empty: '다른 LOT을 스캔해 주세요',
    judgment: '판정',
    xrfNotRecorded: (count: number): string =>
      `XRF 항목 ${String(count)}개는 POP에서 입력할 수 없어 기록되지 않습니다. XRF 값을 남기려면 관리웹 OQC에서 판정해 주세요.`,
    reason: '재검사 사유',
    reasonHelp: (judgment: string): string => `직전 판정이 ${judgment}라 필요합니다`,
    reasonPlaceholder: '사유 선택',
    reasonLoadFailed: '재검사 사유를 불러오지 못했습니다.',
    defects: '불량 실적',
    defectsOptional: '선택',
    defectCode: '불량 코드',
    defectQty: '개수',
    defectAdd: '불량 추가',
    defectRemove: '이 줄 지우기',
    defectsLoadFailed: '불량 코드를 불러오지 못했습니다.',
  },

  bar: {
    worker: '사번이 확인되지 않았습니다. 사번을 먼저 입력해 주세요.',
    offline: '연결이 끊겨 판정할 수 없습니다. 연결된 뒤 다시 스캔해 주세요.',
    scan: 'LOT 라벨을 스캔해 주세요',
    loading: 'LOT을 불러오는 중입니다',
    blocked: '이 LOT은 여기서 판정할 수 없습니다',
    measurement: '검사 항목 값을 확인해 주세요',
    judgment: '판정을 골라 주세요',
    reason: '재검사 사유를 골라 주세요',
    defects: '불량 실적은 불량 코드와 개수를 함께 넣어 주세요',
    ready: '판정을 저장할 수 있습니다',
    readyWithMissing: (count: number): string =>
      `OK/NG가 없는 필수 항목 ${String(count)}개는 기록되지 않습니다. 이대로 저장할 수 있습니다`,
    saving: '저장 중입니다',
    reset: '비우기',
    submit: '판정 저장',
  },

  confirm: {
    REJECTED: {
      title: '불합격으로 저장할까요?',
      body: '저장하면 바로 확정됩니다. LOT이 불량으로 바뀌고 부적합이 함께 만들어집니다.',
    },
    HELD: {
      title: '보류로 저장할까요?',
      body: '저장하면 바로 확정됩니다. LOT이 검사 대기로 바뀝니다.',
    },
    submit: '저장',
  },

  removal: {
    title: '불량 제품 빼기와 채우기',
    removedQty: 'LOT에서 뺄 수량',
    removedHint: (total: string): string => `불량 실적 ${total}. 뺄 제품이 없으면 0`,
    location: '뺄 제품이 있는 위치',
    locationPlaceholder: '위치 선택',
    refill: '가져올 LOT',
    refillHint: '제품을 꺼낸 LOT의 라벨을 스캔해 주세요. 채우지 않고 저장해도 됩니다.',
    scan: '꺼낸 LOT 라벨',
    columns: {
      lotNo: 'LOT',
      location: '위치',
      available: '남은 수량',
      qty: '가져올 수량',
    },
    recommended: '추천',
    needsScan: '스캔 전',
    manyLocations: (count: number): string => `${String(count)}곳`,
    qtyOf: (lotNo: string): string => `${lotNo}에서 가져올 수량`,
    locationOf: (lotNo: string): string => `${lotNo} 위치`,
    remove: (lotNo: string): string => `${lotNo} 목록에서 지우기`,
    loading: '가져올 수 있는 LOT을 찾는 중입니다',
    none: '가져올 수 있는 합격 LOT이 없습니다',
    loadFailed: '가져올 LOT 목록을 불러오지 못했습니다. 라벨을 스캔해서 넣을 수 있습니다.',
    notFound: (lotNo: string): string =>
      `이 공장에 없는 LOT입니다 (${lotNo}). 라벨을 다시 확인해 주세요.`,
    findFailed: 'LOT을 확인하지 못했습니다. 다시 스캔해 주세요.',
    already: (lotNo: string): string => `이미 넣은 LOT입니다 (${lotNo})`,
    full: '뺄 수량을 이미 모두 채웠습니다',
    refillFailed: (lotNo: string, reason: string): string => `${lotNo}: ${reason}`,
    result: {
      label: '저장한 뒤 수량',
      before: '지금 LOT 수량',
      removed: '빼는 수량',
      refilled: '가져올 수량',
      after: '합격 수량',
    },
    short: (qty: string, after: string): string =>
      `${qty} 덜 채웁니다. 저장 뒤 LOT 수량은 ${after}입니다`,
    summary: (removed: string, refilled: string): string => `불량 ${removed} 빼고 ${refilled} 채움`,
    ready: (after: string): string => `저장하면 바로 확정됩니다. 합격 수량 ${after}`,
    save: '판정 저장',
    saveAndPrint: '저장하고 라벨 출력',
    saveWithoutRemoval: '빼지 않고 저장',
    blockedTitle: '이 LOT에서는 제품을 뺄 수 없습니다.',
    blocked: {
      SERIAL_LOT: '시리얼 번호로 관리하는 제품입니다.',
      LABEL_NOT_ALLOWED: '이 단말은 생산 LOT 라벨을 출력할 수 없습니다. 관리자에게 알려 주세요.',
      NOT_IN_STOCK: '아직 재고로 잡히지 않은 LOT입니다.',
      IN_TRANSIT: '이동 중인 LOT입니다. 받은 뒤에 뺄 수 있습니다.',
    },
    refillBlocked: {
      SAME_LOT: '지금 판정하는 LOT입니다.',
      NOT_PRODUCTION_LOT: '제품 LOT이 아닙니다.',
      DIFFERENT_ITEM: '품목이 다른 LOT입니다.',
      OQC_NOT_ACCEPTED: 'OQC에 합격한 LOT이 아닙니다.',
      LOT_NOT_NORMAL: '정상 상태인 LOT이 아닙니다.',
      LOT_ON_HOLD: '보류 중인 LOT입니다.',
      LOT_RESERVED: '남은 수량이 모두 출하나 출고에 잡혀 있습니다.',
      IN_TRANSIT: '이동 중인 LOT입니다.',
      NO_STOCK: '남은 재고가 없는 LOT입니다.',
      WAREHOUSE_NOT_ALLOWED: '뺄 제품과 창고가 달라 가져올 수 없습니다.',
      REFILL_QTY_EXCEEDED:
        '그사이 남은 수량이 줄었습니다. 목록에서 지우고 라벨을 다시 스캔해 주세요.',
    },
    problem: {
      qty: 'LOT에서 뺄 수량을 넣어 주세요. 뺄 제품이 없으면 0을 넣습니다',
      integer: '이 단위는 정수로 넣어 주세요',
      overDefects: (total: string): string => `뺄 수량은 불량 실적 ${total}보다 많을 수 없습니다`,
      wholeLot: 'LOT 전체가 불량이면 불합격으로 판정해 주세요',
      location: '뺄 제품이 있는 위치를 골라 주세요',
      overLocation: (qty: string): string => `이 위치에는 ${qty}만 있습니다`,
      refillLocation: (lotNo: string): string => `${lotNo}의 위치를 골라 주세요`,
      refillQty: (lotNo: string): string => `${lotNo}에서 가져올 수량을 넣어 주세요`,
      overSource: (lotNo: string, qty: string): string => `${lotNo}에는 ${qty}만 남아 있습니다`,
      overRemoved: (qty: string): string => `가져올 수량은 뺄 수량 ${qty}보다 많을 수 없습니다`,
    },
  },

  labels: {
    title: '새 라벨을 붙여 주세요',
    columns: { lotNo: 'LOT', qty: '수량', where: '붙일 곳', state: '출력' },
    where: {
      defect: 'LOT에서 뺀 불량 제품',
      source: '제품을 꺼낸 LOT. 이전 라벨은 버립니다',
      restored: '제품을 돌려놓은 LOT. 이전 라벨은 버립니다',
      judged: '판정한 LOT. 이전 라벨은 버립니다',
    },
    state: { waiting: '출력 전', printing: '출력 중', printed: '출력함' },
    voided: (lotNo: string): string =>
      `불량 LOT ${lotNo} 라벨은 이제 쓰지 않습니다. 떼어서 버려 주세요.`,
    failed: (reason: string): string => `라벨을 출력하지 못했습니다. ${reason}`,
    unavailable: '이 기기에서는 라벨을 출력할 수 없습니다. POP 단말에서 출력해 주세요.',
    reportFailed: '라벨은 나왔지만 출력 기록을 남기지 못했습니다.',
    retry: '다시 출력',
    retryReport: '기록 다시 보내기',
    close: '닫기',
  },

  saved: {
    ACCEPTED: (item: string): string => `${item} 합격으로 저장했습니다`,
    REJECTED: (item: string): string => `${item} 불합격으로 저장했습니다`,
    HELD: (item: string): string => `${item} 보류로 저장했습니다`,
    nonconformance: (no: string): string =>
      `부적합 번호 ${no}. 관리웹에서 재작업 W/O를 낼 수 있습니다.`,
    defectLot: (lotNo: string, no: string): string =>
      `불량 LOT ${lotNo}, 부적합 번호 ${no}. 폐기는 관리웹에서 확정합니다.`,
  },

  cancel: {
    button: '판정 취소',
    cancelling: '취소 중',
    close: '닫기',
    title: '이 판정을 취소할까요?',
    item: '품목',
    body: 'LOT이 판정 전 상태로 돌아갑니다. 취소한 뒤 바로 다시 판정할 수 있습니다.',
    bodyRejected:
      'LOT이 판정 전 상태로 돌아가고, 함께 만든 부적합과 불량 기록도 취소됩니다. 취소한 뒤 바로 다시 판정할 수 있습니다.',
    bodyRemoval:
      '뺀 제품은 이 LOT으로, 채운 제품은 가져온 LOT으로 수량이 돌아갑니다. 제품도 원래 자리로 돌려놓아 주세요. 수량이 바뀐 LOT은 라벨을 다시 출력합니다.',
    removed: '뺀 제품',
    refilled: '채운 제품',
    lotQty: (lotNo: string, qty: string): string => `${lotNo}, ${qty}`,
    givenTo: (lotNos: string): string => `제품을 받은 LOT: ${lotNos}`,
    done: (item: string): string => `${item} 판정을 취소했습니다`,
    doneWithNonconformance: (item: string, no: string): string =>
      `${item} 판정과 부적합(${no})을 취소했습니다`,
    blockedTitle: '판정을 취소할 수 없습니다.',
    blocked: {
      ALREADY_CANCELLED: '이미 취소된 판정입니다.',
      NOT_POP_RESULT: 'POP에서 저장한 판정만 취소할 수 있습니다.',
      NOT_LAST_JUDGMENT: '그 뒤에 다시 판정한 LOT입니다. 마지막 판정만 취소할 수 있습니다.',
      LOT_SPLIT: '판정한 뒤에 나눈 LOT입니다.',
      REFILL_GIVEN: '이 LOT의 제품으로 다른 LOT을 채웠습니다. 그 LOT의 판정을 먼저 취소해 주세요.',
      LOT_ALREADY_PICKED: '출하로 피킹된 LOT입니다. 피킹을 먼저 취소해 주세요.',
      DISPOSITION_STARTED: '불량 처리가 시작된 LOT입니다.',
      LOT_STATUS_CHANGED: '판정한 뒤에 LOT 상태가 바뀌었습니다.',
      STOCK_MOVED: '판정한 뒤에 재고를 옮겼거나 출고 요청이 있습니다.',
    },
  },

  errors: {
    reasonRequired: '직전 판정이 보류나 불합격이라 재검사 사유가 필요합니다.',
    changed: '그사이 LOT 상태가 바뀌었습니다. 아래 안내를 확인해 주세요.',
  },
};
