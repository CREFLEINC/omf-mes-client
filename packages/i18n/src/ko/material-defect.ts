export const materialDefect = {
  title: '자재 불량 등록',

  lot: {
    label: '자재 LOT 번호',
    notFound: '이 번호의 LOT이 없습니다. 번호를 다시 확인해 주세요.',
    loadFailed: 'LOT을 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.',
    itemCode: '품목코드',
    itemName: '품목명',
    section: '자재 정보',
    empty: '자재 LOT을 스캔하면 자재 정보가 표시됩니다',
  },

  code: {
    section: '불량 등록',
    placeholder: '선택하세요',
    optional: '(선택)',
    major: '불량 대분류',
    minor: '불량 상세',
    none: '등록된 불량 코드가 없습니다. 관리웹 품질 코드 관리에서 먼저 등록해 주세요.',
    loadFailed: '불량 코드를 불러오지 못했습니다.',
  },

  qty: {
    padTitle: '입력',
    padUnit: (uom: string) => `단위 ${uom}`,
    label: '불량 수량',
    invalid: '0보다 큰 수를 입력해 주세요.',
  },

  description: '불량 내용',

  hold: {
    label: '이 LOT을 보류합니다',
    reason: '보류 사유',
    reasonPlaceholder: '선택하세요',
    releaseCondition: '해제 조건',
    releaseConditionDefault: '품질 판정 후 해제',
    noVersion: 'LOT 정보를 확인하지 못해 보류할 수 없습니다. LOT을 다시 조회해 주세요.',
    webNote: '보류가 필요하면 이 화면의 보류 입력에서 함께 등록해 주세요.',
  },

  submit: '자재 불량 기록',
  reset: '입력 초기화',
  saving: '기록하는 중…',
  recorded: '자재 불량을 기록했습니다.',
  held: 'LOT을 보류했습니다.',
  holdFailed: '불량은 기록했지만 LOT을 보류하지 못했습니다.',
  retryHold: '보류 다시 시도',
  holdFailure: {
    versionConflict:
      '다른 곳에서 LOT 상태가 변경되었습니다. 보류를 다시 시도하면 LOT을 다시 조회한 뒤 보류합니다.',
    alreadyHeld: '이미 전량 보류된 LOT입니다. 다시 보류하지 않아도 됩니다.',
    stateLocked:
      '현재 LOT 상태에서는 보류할 수 없습니다. 의심자재 보류에서 LOT 상태를 확인해 주세요.',
    network: '연결이 끊겨 보류하지 못했습니다. 연결을 확인한 뒤 보류를 다시 시도해 주세요.',
    other: '잠시 후 보류를 다시 시도하거나 의심자재 보류에서 보류해 주세요.',
  },

  blocked: {
    code: '불량 코드를 선택해 주세요.',
    qty: '불량 수량을 입력해 주세요.',
    uom: 'LOT 단위를 확인할 수 없어 등록할 수 없습니다.',
  },

  pane: {
    heading: '자재 불량 기록',
    singleOnly: 'LOT 하나를 선택하면 자재 불량을 등록하고 영향받은 생산 LOT을 확인할 수 있습니다.',
  },

  affected: {
    heading: '영향 생산 LOT',
    caption: '영향 생산 LOT 목록',
    estimate:
      '작업지시 기준 추정입니다. 이 자재가 투입된 작업지시의 생산 LOT 전체라 실제 사용된 LOT보다 많을 수 있습니다.',
    genealogy:
      '투입 시각 기준 추정입니다. 같은 작업지시에서 같은 자재의 다음 LOT을 투입하기 전까지 생산한 LOT입니다.',
    none: '이 자재가 투입된 작업지시가 없습니다.',
    loading: '영향 범위를 불러오는 중입니다.',
    loadFailed: '영향 범위를 불러오지 못했습니다.',
    columns: { lotNo: '생산 LOT', workOrderNo: '작업지시', statusCode: '상태' },
  },
};
