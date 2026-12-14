export const expeditedShipment = {
  title: '긴급 직행 출하 처리',
  breadcrumbRoot: '영업 / 출하 관리',
  panes: {
    lot: '대상 제품 LOT',
    target: '출하 대상',
    loading: '상차 정보',
    reason: '사유',
    outcome: '확정하면 일어나는 일',
  },
  lot: {
    label: '생산 완료분',
    placeholder: '생산 완료분을 선택하세요',
    empty: '출하할 수 있는 생산 완료분이 없습니다',
    truncated: '생산 완료분이 많아 앞쪽만 보입니다. 품목으로 좁혀 주세요.',
    loading: '생산 완료분 불러오는 중',
    loadFailed: '생산 완료분 목록을 불러오지 못했습니다',
    fields: {
      lotNo: 'LOT',
      itemCode: '품목코드',
      itemName: '품목명',
      qty: '수량',
      status: 'Lot Status',
    },
    unreceivedNotice: '이 LOT은 완제품 창고에 입고되지 않은 상태입니다.',
  },
  release: {
    heldTitle: '보류 중인 LOT입니다',
    held: '보류를 풀어야 출하할 수 있습니다. 보류 해제는 담당자에게 문의하세요.',
    inspectionPendingTitle: '아직 검사 대기 상태입니다',
    inspectionPending: 'OQC 판정이 나면 진행할 수 있습니다.',
    serverDecides: '출하할 수 있는지는 확정할 때 다시 확인합니다.',
    unknown: '상태를 알 수 없음',
  },
  target: {
    label: '출하작업지시',
    placeholder: '출하작업지시를 선택하세요',
    empty: '고른 LOT의 품목과 맞는 출하작업지시가 없습니다',
    filteredByItem: '고른 LOT의 품목과 맞는 지시만 보입니다.',
    period: '출하일',
    periodNote: '이 기간 안의 출하작업지시만 조회합니다.',
    periodInvalid: '시작일이 종료일보다 뒤입니다. 두 날짜를 바꿔 주세요',
    selectLotFirst: '먼저 대상 제품 LOT을 선택하세요',
    loading: '출하작업지시 불러오는 중',
    loadFailed: '출하작업지시를 불러오지 못했습니다',
    noLine: '이 지시에 고른 품목의 라인이 없습니다',
    fields: {
      shipmentRequestNo: '출하작업지시번호',
      requestedShipDateFrom: '출하 시작일',
      requestedShipDateTo: '출하 종료일',
      allocatedQty: '배정',
      remainingQty: '배정 잔여',
      qty: '수량',
    },
  },
  qty: {
    required: '수량을 입력하세요',
    notNumber: '수량은 숫자로 입력하세요',
    tooSmall: '수량은 0보다 커야 합니다',
    tooLong: '수량이 너무 깁니다. 정수 12자리·소수 6자리까지 입력하세요',
    overLimit: (lotQty: string, remainingQty: string): string =>
      `LOT 수량 ${lotQty} / 배정 잔여 ${remainingQty}을 넘을 수 없습니다`,
    limitNote: (lotQty: string, remainingQty: string): string =>
      `LOT 수량 ${lotQty} · 배정 잔여 ${remainingQty} 이하로 입력하세요`,
  },
  loading: {
    vehicleNo: '차량번호',
    driverName: '운전자명',
    sealNo: '봉인번호',
    optional: '선택 입력입니다',
    warehouse: '출하 창고',
    warehouseNote: '장부상 입고 창고입니다. 물건은 이 창고를 거치지 않습니다.',
    warehouseAmbiguous:
      '활성 창고가 여러 곳이라 화면이 고르게 두었습니다. 어디로 기록할지 고르세요.',
    warehouseNone:
      '위치를 고르지 않고 쓸 수 있는 창고가 없어 진행할 수 없습니다. 창고 기준정보를 확인하세요.',
    warehouseFailed: '창고 목록을 불러오지 못했습니다',
    warehouseLoading: '창고 불러오는 중',
  },
  reason: {
    label: '긴급 사유',
    help: '왜 정상 흐름을 건너뛰는지 남기세요. 뒤에서 읽고 판단할 사람이 있습니다.',
    required: '긴급 사유를 입력하세요',
    tooLong: '긴급 사유가 너무 깁니다. 500자까지 입력하세요',
  },
  outcome: {
    irreversible: '되돌릴 수 없습니다.',
    /** ⭐ 「장부상」을 반드시 넣는다 — 안 적으면 창고 담당이 물건을 찾으러 간다(§5-4). */
    receipt:
      '제품 입고 전표를 만듭니다 — 완제품 창고 입고는 장부상 기록이고, 물건은 창고를 거치지 않습니다.',
    shipment:
      '출하 전표를 만들고 배분한 LOT만큼 재고를 차감합니다. 그 LOT의 genealogy가 종결됩니다.',
    unconfirmed:
      '출하는 미확정으로 남습니다. 확정과 취소는 출하 내역에서 합니다.',
    rollback: '하나라도 실패하면 전부 되돌아갑니다. 일부만 처리된 상태는 남지 않습니다.',
    skipped: '창고 경유와 피킹을 건너뜁니다.',
    qualityGate:
      '품질 판정은 건너뛰지 않습니다. LOT 상태가 출하할 수 없는 상태면 진행할 수 없습니다.',
  },
  submit: '직행 출하 확정',
  lock: {
    selectLot: '대상 제품 LOT을 선택하세요',
    selectTarget: '출하작업지시를 선택하세요',
    notReleasable: '출하할 수 있는 Lot Status가 아닙니다',
    qty: '수량을 올바르게 입력하세요',
    reason: '긴급 사유를 입력하세요',
    warehouse: '출하 창고를 정해야 합니다',
    saving: '직행 출하를 처리하는 중입니다',
  },
  confirm: {
    title: '직행 출하 확정',
    question: '직행 출하하시겠습니까?',
    irreversible: '되돌릴 수 없습니다 — 제품 입고와 출하 전표가 함께 만들어지고 재고가 차감됩니다.',
    unconfirmedNote: '처리 후에도 출하는 미확정 상태입니다. 확정은 별도 화면에서 진행합니다.',
    cancel: '취소',
    confirm: '직행 출하 확정',
  },
  success: '직행 출하를 미확정 상태로 만들었습니다.',
} as const;
