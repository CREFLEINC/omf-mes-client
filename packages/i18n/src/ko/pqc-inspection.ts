export const pqcInspection = {
  emptyValue: '—',

  detail: {
    heading: '대상',
    nothingSelected: '작업 화면에서 검사할 대상을 선택해 주세요.',
    loading: '의뢰를 불러오는 중입니다.',
    fields: {
      inspectionRequestNo: '의뢰번호',
      inspectionPlanVersionId: '검사기준 버전',
      lotId: '대상 LOT',
      itemId: '품목',
      workOrderId: 'W/O',
    },

    planLabel: (code: string, version: number): string => `기준 ${code} v${String(version)}`,
    sample: (ratio: number): string => `샘플 ${String(ratio)}%`,
    sampleQty: (qty: number): string => `샘플 ${String(qty)}개`,
  },

  pad: {
    title: '숫자 키패드',
    keypadLabel: '수량 키패드',
    extraKeysLabel: '부호·소수점',
    negative: '음수',
    positive: '양수',
    decimal: '소수점',
    backspace: '한 글자 지우기',
    clear: '모두 지우기',
    noTarget: '입력할 칸을 먼저 선택해 주세요.',
  },

  result: {
    heading: '결과 입력',
    loading: '검사 결과를 불러오는 중입니다.',
    confirmed: '확정된 검사라 수정할 수 없습니다. 다시 검사하려면 재검사를 추가해 주세요.',
    fields: {
      inspectedQty: '검사 수량',
      accepted: '합격',
      rejected: '불합격',
      held: '보류',
    },
    sum: '합계',
    of: (sum: string, inspected: string): string => `${sum} / ${inspected}`,
    matched: '검사 수량과 일치합니다',
    short: (remaining: string): string => `${remaining} 남았습니다`,
    over: (over: string): string => `${over} 초과했습니다`,
    quantityInvalid: '수량은 0 이상, 소수점 6자리까지 입력할 수 있습니다.',
    save: '임시 저장',
    saved: '저장했습니다.',
    saveBlockedByInvalid: '수량을 바르게 입력해야 저장할 수 있습니다.',

    judgment: '종합 판정',
    judgmentPlaceholder: '판정을 선택하세요',
    judgmentUnavailable: '등록된 판정 값이 없습니다',
    judgmentUnknown: (code: string): string => `저장된 판정(${code})이 목록에 없습니다.`,

    confirm: '검사 확정',
    confirmBlockedByTotals: '수량 합계가 검사 수량과 일치해야 합니다.',
    confirmBlockedByJudgment: '최종 판정을 선택해 주세요.',
    confirmBlockedByItems: '검사 항목을 모두 판정해야 확정할 수 있습니다.',
    confirmBlockedByTerminal:
      '이 단말은 이 공정의 검사 입력 권한이 없습니다. 단말 설정에서 권한을 부여해 주세요.',
    confirmSucceeded: '검사를 확정했습니다.',
    noProductionResult: '이 작업지시의 생산 실적이 아직 없습니다. 실적을 먼저 등록해 주세요.',
  },

  panel: {
    noItems: '등록된 검사 항목이 없습니다. 관리자에게 문의하세요.',
    short: (remaining: string): string => `미입력 ${remaining}`,
    over: (over: string): string => `${over} 초과`,
    judgmentPlaceholder: '종합 판정을 선택하세요',
    dispositionNote: '불합격량이 있을 때 선택합니다. 불량창고에 입고되면 확정됩니다.',
    roundLoading: '저장된 검사 결과를 불러오는 중입니다.',
  },

  disposition: {
    heading: '불합격 처분',
    rework: '재작업 가능',
    scrap: '폐기',
    note: '불합격량이 있으면 처분을 선택해 주세요. 불량창고에 입고되면 확정됩니다.',
  },

  noStandard: {
    heading: '검사 판정',
    note: '이 의뢰에는 검사 기준이 없습니다. 판정과 검사 내용을 직접 입력해 주세요.',
    remarks: '검사 내용',
  },

  measurements: {
    heading: '검사 항목',
    progress: (judged: number, total: number): string => `진행 ${judged} / ${total}`,
    judgmentPlaceholder: '판정',
    judgmentUnavailable: '등록된 판정 값이 없습니다',
    judgmentUnknown: (code: string): string => `자동 판정 값(${code})이 판정 목록에 없습니다.`,
    valueInvalid: '숫자로 입력해 주세요.',
    autoJudgmentNoLimits: '규격이 없어 직접 판정해 주세요',
    booleanTrue: '양호',
    booleanFalse: '불량',
    loading: '검사 항목을 불러오는 중입니다.',
    noItems: '이 검사 기준 버전에는 검사 항목이 없습니다. 기준정보 담당자에게 문의해 주세요.',
    columns: {
      item: '항목',
      spec: '규격',
      sample: '샘플',
      value: '측정치',
      judgment: '판정',
    },
    requiredMark: '필수',
    sampleOf: (sampleNo: number, count: number): string => `${count} 중 ${sampleNo}`,
    range: (lower: number, upper: number): string => `${lower} ~ ${upper}`,
    atLeast: (lower: number): string => `${lower} 이상`,
    atMost: (upper: number): string => `${upper} 이하`,
    target: (value: number): string => `목표 ${value}`,
    outOfSpec: '규격 이탈',
  },
} as const;
