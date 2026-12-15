export const toolUsage = {
  title: '툴 사용실적 입력',

  band: {
    title: '작업지시 (W/O)',
    process: '공정',
    item: '품목',
    planQty: '계획 수량',
  },

  pad: {
    title: '입력',
    unit: (uom: string) => `단위 ${uom}`,
  },

  scan: {
    sectionLabel: '툴 스캔',
    inputLabel: '금형 코드',
    cavity: '캐비티',
    mold: '금형 코드',
    moldName: '금형명',
    empty: '금형 QR을 스캔해 주세요',
    nextHint: '다음 실적은 금형 QR을 먼저 스캔해 주세요.',
    notFound: '이 코드의 툴이 없습니다. 코드를 다시 확인해 주세요.',
    disposed: '폐기된 툴입니다. 다른 툴을 스캔해 주세요.',
  },

  shot: {
    sectionLabel: '타발수 입력',
    inputLabel: '타발수',
    unit: '회',
    convertedLabel: '생산 수량으로 타발수 계산',
    baseQtyLabel: '생산 수량',
    convertedExpression: (baseQty: string, ratio: string, shots: string) =>
      `수량 ${baseQty} × ${ratio} = ${shots} 회, 소수점은 반올림`,
    conversionUnavailable: '환산 비율이 설정되어 있지 않습니다.',
    conversionLoading: '환산 비율을 불러오는 중입니다.',
    conversionOff: '이 범위는 환산을 사용하지 않습니다. 타발수를 직접 입력해 주세요.',
  },

  cumulative: {
    sectionLabel: '누계',
    guaranteed: '적정타수',
    current: '현재 누계',
    increment: '이번 입력',
    projected: '저장 후 예상 누계',
    available: '잔여 타발수',
    asOf: (time: string) => `${time} 기준`,
    usageLabel: '적정타수 대비 사용률',
    usageBarLabel: '사용률',
    guaranteedMissing: '적정타수가 등록되지 않아 사용 가능 타수를 산출할 수 없습니다.',
    offlineBase: '이후 다른 단말 입력분이 반영되지 않았습니다.',
    offlineProjection: '연결 후 확인',
    overSuffix: '(초과)',
  },

  actions: {
    save: '실적 저장',
    confirm: '확인',
    reset: '입력 초기화',
  },

  actionReasons: {
    saving: '저장하는 중입니다.',
    noShot: '타발수를 1 이상 입력해 주세요.',
    noEntry:
      '작업지시와 사번이 있어야 저장할 수 있습니다. 작업지시 목록에서 작업지시를 선택해 주세요.',
    offline: '연결이 끊겨 저장할 수 없습니다. 연결된 후 다시 저장해 주세요.',
  },

  save: {
    successTitle: '실적을 저장했습니다.',
    failTitle: '실적을 저장하지 못했습니다',
    rejected:
      '입력값이 업무 규칙에 맞지 않아 저장되지 않았습니다. 값을 확인한 뒤 다시 저장해 주세요.',
    forbidden: '이 단말에서는 툴 사용실적을 입력할 수 없습니다. 담당자에게 문의해 주세요.',
  },
} as const;
