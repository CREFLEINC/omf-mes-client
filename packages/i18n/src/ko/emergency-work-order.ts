export const emergencyWorkOrder = {
  title: '긴급 W/O 발행',
  breadcrumbRoot: '생산실행',

  fixedTerms: {
    title: '긴급 발행 조건',

    type: {
      label: '유형',
      value: '긴급',
    },
    approval: {
      label: '승인',
      value: '없음',
    },
    materialRequest: {
      label: '출고 요청',
      value: '자동 발행하지 않음',
      note: '필요한 자재는 「생산 창고 출고」에서 요청하세요.',
    },
    resource: {
      label: '자원 배정',
      value: '없음',
      note: '자원은 현장에서 배정합니다.',
    },

    materialRequestLink: '생산 창고 출고 화면으로 이동',

    internalOrder: '긴급 W/O 는 ERP P/O 에 연결되지 않고 별도 관리번호로 발행됩니다.',
  },

  form: {
    title: '발행 정보',
    item: '품목',
    itemCode: '품목코드',
    itemName: '품목명',
    orderQty: '수량',
    plannedEnd: '납기',
    reason: '발행 사유',

    itemRequired: '품목을 먼저 선택하세요.',
    qtyRequired: '수량을 입력하세요.',
    qtyNotNumber: '수량은 숫자로 입력하세요.',
    qtyTooLong: '수량은 정수 12자리·소수 6자리까지 입력할 수 있습니다.',
    qtyNotPositive: '수량은 0보다 커야 합니다.',
    dueInvalid: '달력에 없는 날짜입니다. 다시 고르세요.',

    reasonRequired: '발행 사유를 입력하세요.',
    reasonPlaceholder: '긴급 발행 사유를 입력하세요',

    optional: '선택',
  },

  uomUnknown: '단위 확인 중',

  action: '발행·배포',
  actionTitle: '발행 준비',

  expansion: {
    title: '자동 전개',
    bom: 'BOM',
    routing: 'Routing',
    revision: '개정',
    revisionLabel: '어느 Routing 개정으로 발행할지 고르세요',
    operations: '공정',

    columns: {
      seq: '순서',
      operation: '공정',
      qty: '수량',
    },

    selectItem: '품목을 선택하면 BOM과 Routing 정보를 불러옵니다.',
    loading: '전개를 받는 중입니다.',
    loadError: '전개를 받지 못했습니다. 잠시 뒤 다시 시도하세요.',

    revisionStatus: (statusCode: string): string => `상태 ${statusCode}`,

    revisionChoiceReason:
      '자재 명세는 기본으로 지정된 것이 있어 자동으로 골랐습니다. 공정 순서는 기본 지정이 없어 직접 고르셔야 합니다.',

    revisionMultiple: (count: number): string =>
      `지금 쓸 수 있는 개정이 ${String(count)}개입니다. 어느 것으로 발행할지 직접 고르세요 — 화면이 대신 고르지 않습니다.`,

    lotNotice: '지시 수량 전량을 LOT 1개로 배포합니다.',
  },

  handover: {
    title: '배포되지 않은 긴급 W/O',

    tableCaption: '이어받을 지시 목록',

    lead: '만들어졌지만 배포가 끝나지 않은 지시입니다. 발행과 배포는 두 단계라 사이에서 멈출 수 있습니다. 새로 발행하지 마시고 배포만 다시 내세요 — 새로 발행하면 같은 지시가 둘이 됩니다.',

    columns: {
      workOrderNo: 'W/O 번호',
      orderQty: '지시 수량',
      reason: '사유',
    },

    reasonEmpty: '—',

    itemNotShown: '품목명은 이 목록에 나오지 않습니다. W/O 번호와 사유로 확인하세요.',

    retry: '배포 재시도',
    retrying: '배포하는 중입니다.',

    truncated: (shown: number, total: number): string =>
      `${String(total)}건 중 앞의 ${String(shown)}건만 보입니다. 처리한 뒤 다시 열면 나머지가 이어서 보입니다.`,

    loadError: '배포되지 않은 지시가 있는지 확인하지 못했습니다. 잠시 뒤 다시 열어 확인하세요.',

    released: (workOrderNo: string): string => `${workOrderNo} 를 배포했습니다.`,

    notSent: (workOrderNo: string): string =>
      `${workOrderNo} 를 배포하지 못했습니다. 다시 시도하세요.`,

    releaseUnknown: (workOrderNo: string): string =>
      `${workOrderNo} 의 배포가 됐는지 확인되지 않았습니다. 다시 시도해도 이중으로 배포되지 않습니다.`,
  },

  itemPicker: {
    title: '품목 선택',
    label: '품목 검색',
    placeholder: '품목을 고르세요',
    clear: '고른 품목 지우기',
    empty: '찾은 품목이 없습니다. 만들 수 있는 품목(Routing 이 있는 품목)만 보입니다.',
    confirm: '선택',
  },

  outcome: {
    released: (workOrderNo: string): string => `${workOrderNo} 를 발행하고 배포했습니다.`,

    notSent: (workOrderNo: string): string => `${workOrderNo} 가 만들어졌지만 배포되지 않았습니다.`,
    releaseUnknown: (workOrderNo: string): string =>
      `${workOrderNo} 가 만들어졌습니다. 배포까지 됐는지는 확인되지 않았습니다.`,
    retryRelease: '배포 다시 시도',
  },

  lock: {
    issuing: '보내는 중입니다.',

    notSent: (workOrderNo: string): string =>
      `${workOrderNo} 가 만들어졌으나 배포되지 않았습니다. 배포를 다시 시도하세요. 새로 발행하면 같은 지시가 둘이 됩니다.`,
    releaseUnknown: (workOrderNo: string): string =>
      `${workOrderNo} 가 만들어졌습니다. 배포까지 됐는지는 확인되지 않았습니다. 다시 시도해도 이중으로 배포되지 않습니다.`,

    uncertain: '보냈지만 처리됐는지 확인되지 않았습니다. 결과를 확인한 뒤 다시 시도하세요.',

    forbidden: '이 계정에는 긴급 발행 권한이 없습니다. 권한 담당자에게 요청하세요.',

    typeCodeUnknown:
      '긴급 유형 값이 화면에 설정되지 않아 발행할 수 없습니다. 이대로 보내면 양산 작업지시가 만들어집니다. 담당자에게 알려 주세요.',

    notOpenYet:
      '긴급 발행은 아직 사용할 수 없습니다. 준비가 끝나면 안내드립니다. 급한 지시는 「W/O 전개·편성」에서 만들어 주세요.',

    itemNotChosen: '품목을 먼저 선택하세요.',
    expansionLoading: 'BOM·Routing 을 받는 중입니다.',
    expansionError: 'BOM·Routing 을 받지 못했습니다. 다시 시도하세요.',
    revisionNotChosen: '어느 Routing 개정으로 발행할지 고르세요.',
    inputIncomplete: '품목·수량·발행 사유를 채우세요.',

    blocked: {
      bomMissing:
        '이 품목에 지금 쓸 수 있는 BOM 이 없습니다. 등록돼 있어도 폐기됐거나 확정 전이면 쓸 수 없습니다 — 기준정보에서 확인하세요.',
      routingMissing:
        '이 품목에 지금 쓸 수 있는 Routing 개정이 없습니다. 등록돼 있어도 폐기됐거나 확정 전이면 쓸 수 없습니다 — 기준정보에서 확인하세요.',
      bothMissing:
        '이 품목에 지금 쓸 수 있는 BOM 과 Routing 개정이 모두 없습니다. 등록돼 있어도 폐기됐거나 확정 전이면 쓸 수 없습니다 — 기준정보에서 확인하세요.',
      operationsMissing:
        '고른 Routing 개정에 공정이 없습니다. 공정이 있는 개정을 고르거나 기준정보에서 공정을 등록하세요.',
    },
  },
} as const;
