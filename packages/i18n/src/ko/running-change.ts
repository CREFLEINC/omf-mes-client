export const runningChange = {
  title: '러닝체인지 부품 교체',

  header: {
    workOrderMissing: '작업지시 정보가 없어 현재 투입을 불러올 수 없습니다.',
    unsynced: (count: number) => `미전송 ${count}건`,
  },

  band: {
    title: '작업지시 (W/O)',
    process: '공정',
    item: '품목',
    currentLot: '현재 생산 LOT 번호',
    progress: '양품 수량',
    progressValue: (goodQty: number, targetQty: number) => `${goodQty}/${targetQty}`,
  },

  panes: {
    current: '현재 투입',
    replace: '부품 교체',
  },

  current: {
    loading: '현재 투입을 불러오는 중입니다.',
    empty: '이 작업지시에 투입된 자재가 없어 교체할 대상이 없습니다.',
    noWorkOrderTitle: '작업지시 정보가 없습니다.',
    noWorkOrder: '작업지시를 선택하면 현재 투입이 표시됩니다.',
    occurredAt: '투입일시',
    fourMChangeMark: '4M 변경품',
    moldSectionLabel: '금형 정보',
    moldNoLabel: '금형 코드',
    moldNameLabel: '금형명',
    shotCountLabel: '누계 타발수',
    shotRemainingLabel: '잔여 타발수',
    moldUnknown: '금형을 확인할 수 없습니다',
    moldNone: '이 작업에 쓰는 금형이 없습니다',
    moldNoSession: '진행 중인 작업이 없어 금형을 알 수 없습니다',
    moldShotCount: (current: number) => current.toLocaleString('ko-KR'),
    moldShotRemaining: (remaining: number) => remaining.toLocaleString('ko-KR'),
    moldShotRemainingUnknown: '잔여 산출 불가',
    moldShotExceeded: '적정 타수를 초과했습니다. 담당자에게 확인해 주세요.',
  },

  currentLot: {
    failed: '현재 생산 LOT을 불러오지 못했습니다. 교체 등록은 할 수 있습니다.',
    progressUnknown: (targetQty: number) => `목표 ${targetQty}, 진행 확인 불가`,
  },

  scan: {
    label: '신규 부품 LOT 번호',
    outcomes: {
      partResolved: (code: string, lotNo: string) =>
        `스캔한 코드로 LOT을 찾았습니다 (${code} → ${lotNo})`,
      ambiguous: (count: number) => `LOT이 ${count}건 조회되었습니다. LOT 번호를 스캔해 주세요.`,
      notFound: '이 번호의 LOT이 없습니다. 번호를 다시 확인해 주세요.',
      failed: '조회하지 못했습니다. 다시 스캔해 주세요.',
      offline: '연결이 끊겨 조회할 수 없습니다. 연결된 후 다시 스캔해 주세요.',
    },
  },

  replace: {
    partLabel: '신규 부품',
    statusLoading: '상태를 확인하는 중',
    statusEmpty: '—',
    statusFailed: '상태를 확인하지 못했습니다',
    statusUnknown: (code: string) => `${code} (상태명 없음)`,
    clearPart: '지우기',
    targetLabel: '교체 대상',
    targetPlaceholder: '교체 대상을 선택하세요',
    targetOption: (itemCode: string, lotNo: string) => `${itemCode} (${lotNo})`,
    qtyLabel: '투입 수량',
    qtyProblems: {
      empty: '투입 수량을 입력해 주세요.',
      format: '숫자만 입력해 주세요.',
      notPositive: '투입 수량은 0보다 커야 합니다.',
    },
    reasonLabel: '교체 사유',
    optional: '(선택)',
    reasonPlaceholder: '사유를 선택하세요',
    reasonEmpty: '선택 가능한 교체 사유가 없어 사유 없이 등록됩니다',
    reasonFailed: '교체 사유를 불러오지 못했습니다. 사유 없이 등록됩니다.',
    reasonLoading: '교체 사유를 불러오는 중입니다.',
    submit: '교체 등록',
    reset: '입력 초기화',
    done: '부품 교체를 등록했습니다.',
    rejected: '교체를 등록하지 못했습니다.',
  },

  pad: {
    title: '입력',
    unit: (uom: string) => `단위 ${uom}`,
  },

  disabled: {
    checking: '교체 권한을 확인하는 중입니다.',
    unavailable: '교체 권한을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.',
    unidentified:
      '단말이나 이 작업지시의 공정을 확인하지 못해 교체를 등록할 수 없습니다. 작업지시 목록에서 작업지시를 다시 선택해 주세요.',
  },

  retry: '다시 시도',
} as const;
