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
    defects: '불합격 사유',
    defectsOptional: '선택',
    defectCode: '불량 코드',
    defectQty: '개수',
    defectAdd: '사유 추가',
    defectRemove: '사유 빼기',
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
    defects: '불합격 사유는 불량 코드와 개수를 함께 넣어 주세요',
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

  saved: {
    ACCEPTED: (item: string): string => `${item} 합격으로 저장했습니다`,
    REJECTED: (item: string): string => `${item} 불합격으로 저장했습니다`,
    HELD: (item: string): string => `${item} 보류로 저장했습니다`,
    nonconformance: (no: string): string =>
      `부적합 번호 ${no}. 관리웹에서 재작업 W/O를 낼 수 있습니다.`,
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
    done: (item: string): string => `${item} 판정을 취소했습니다`,
    doneWithNonconformance: (item: string, no: string): string =>
      `${item} 판정과 부적합(${no})을 취소했습니다`,
    blockedTitle: '판정을 취소할 수 없습니다.',
    blocked: {
      ALREADY_CANCELLED: '이미 취소된 판정입니다.',
      NOT_POP_RESULT: 'POP에서 저장한 판정만 취소할 수 있습니다.',
      NOT_LAST_JUDGMENT: '그 뒤에 다시 판정한 LOT입니다. 마지막 판정만 취소할 수 있습니다.',
      LOT_SPLIT: '판정한 뒤에 나눈 LOT입니다.',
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
