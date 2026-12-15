export const handoverAlertSettings = {
  panes: {
    types: '인계 작업',
    setting: (typeName: string): string => `${typeName} 알림 설정`,
  },
  fields: {
    plant: '공장 선택',
    plantPlaceholder: '공장을 선택하세요',
    when: '알림 시점',
    where: '처리 화면',
    enabled: '알림 사용',
    zalo: 'Zalo 발송',
    recipients: (count: number): string => `수신자 ${String(count)}명`,
  },
  columns: {
    type: '작업명',
    enabled: '알림',
    zalo: 'Zalo',
    recipients: '수신자',
  },
  values: {
    on: 'ON',
    off: 'OFF',
    notConnected: '미연결',
    noPhone: '전화번호 없음',
    inactive: '미사용',
    noPhoneCount: (count: number): string => `전화번호 없는 수신자 ${String(count)}명`,
    recipientCount: (count: number): string => `${String(count)}명`,
  },
  actions: {
    add: '수신자 추가',
    remove: '제거',
    revert: '취소',
    save: '저장',
    reload: '다시 불러오기',
    openConnection: 'Zalo 연결 설정',
  },
  state: {
    noPlants: '선택할 수 있는 공장이 없습니다.',
    noTypes: '설정할 인계 작업이 없습니다.',
    noRecipients: '지정한 수신자가 없습니다.',
    limitReached: (max: number): string =>
      `최대 ${String(max)}명까지 지정할 수 있습니다. 변경하려면 먼저 한 명을 제거해 주세요.`,
    noPhoneNotice: (count: number): string =>
      `전화번호가 없는 수신자 ${String(count)}명은 알림센터로만 받습니다.`,
    zaloNeedsEnabled: '알림 사용을 ON으로 설정해야 Zalo로 발송할 수 있습니다.',
    zaloNotActive: 'Zalo가 연결되지 않아 Zalo로는 발송하지 않습니다. 알림센터로는 바로 받습니다.',
    zaloQuota:
      '발송 요금은 ZBS 잔액에서 차감됩니다. 일일 발송 한도를 초과한 알림은 다음 날 오전 7시(현장 시간)에 발송됩니다.',
    unsaved: '저장되지 않은 변경 사항',
    saved: '저장했습니다.',
    conflict: '다른 사용자가 먼저 저장했습니다. 다시 불러온 뒤 저장해 주세요.',
  },
  errors: {
    inactiveRecipients: (count: number): string =>
      `미사용 계정 ${String(count)}명이 있습니다. 제거한 뒤 저장해 주세요.`,
  },
  types: {
    IQC_INSPECTION_REQUESTED: {
      when: 'IQC 검사 의뢰가 생성되면 입하 1건마다 한 번 발송하며, 알림에 LOT 수가 표시됩니다.',
      // ui-check-ignore: C-13 메뉴 이름 「검사 조회·판정」 그대로
      where: '품질 관리 › 검사 조회·판정 › IQC',
    },
    IQC_INSPECTION_REJECTED: {
      when: 'IQC 판정이 불합격으로 확정되면 알립니다. 불합격 LOT 1건마다 한 번 발송합니다.',
      where: '모바일 PDA › 창고 › 적치 (PDA 적치로 불량창고에 입고)',
    },
    PUTAWAY_PENDING: {
      when: 'IQC 판정 확정 또는 검사 불필요 입하 마감으로 적치할 LOT이 생기면 알립니다. 입하 1건마다 한 번 발송하며, 알림에 LOT 수가 표시됩니다.',
      where: '모바일 PDA › 창고 › 적치',
    },
    PUTAWAY_REQUESTED: {
      when: '입고 처리로 적치 요청이 생성되면 알립니다. 입고 1건마다 한 번 발송하며, 알림에 적치 요청 수가 표시됩니다.',
      where: '모바일 PDA › 창고 › 적치',
    },
    MATERIAL_PICKING_REQUESTED: {
      when: '출고 요청이 배포되어 피킹 요청이 생성되면 알립니다(출고 작업일 00:00 또는 즉시). 피킹 요청마다 발송합니다.',
      // ui-check-ignore: C-13 메뉴 이름 「자재 출고·피킹」 그대로
      where: '모바일 PDA › 창고 › 자재 출고·피킹',
    },
    STOCK_TRANSFER_ARRIVAL_PENDING: {
      when: '재고 이동이 반출되면 도착 창고가 있는 공장의 수신자에게 알립니다.',
      where: '모바일 PDA › 창고 › 재고 이동(도착)',
    },
    WORK_ORDER_RELEASED: {
      when: '일반 W/O가 배포되면 알립니다.',
      where: 'POP › 작업 시작',
    },
    EMERGENCY_WORK_ORDER_RELEASED: {
      when: '긴급 W/O가 배포되면 알립니다.',
      where: 'POP › 긴급 W/O',
    },
    REWORK_WORK_ORDER_CREATED: {
      when: '부적합 처분으로 재작업 W/O가 생성되면 알립니다.',
      where: 'POP › 재작업 실적 등록',
    },
    OQC_INSPECTION_REQUESTED: {
      when: '출하작업지시 등록으로 OQC 의뢰가 생성되면 알립니다. 출하작업지시 1건마다 한 번 발송하며, 알림에 의뢰 수가 표시됩니다.',
      where: 'POP › OQC 출하검사 판정',
    },
    SHIPMENT_PICKING_REQUESTED: {
      when: '공장이 지정된 출하작업지시가 등록되거나, 출하작업지시에 공장이 처음 지정되면 알립니다.',
      where: '모바일 PDA › 제품 출하 › 제품 출하 피킹',
    },
  },
  workspace: {
    list: '인계 작업 목록',
    search: '작업명 검색',
    searchPlaceholder: '작업명을 입력하세요',
    apply: '조회',
    clear: '초기화',
    selectTypeTitle: '인계 작업을 선택하세요.',
    selectType: '인계 작업을 선택하면 알림 사용, Zalo 발송, 수신자를 설정할 수 있습니다.',
  },
} as const;
