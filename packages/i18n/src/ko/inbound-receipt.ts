export const inboundReceipt = {
  title: '입하',
  scan: {
    label: '자재 관리 LOT 라벨',
    prompt: '자재 관리 LOT 라벨을 스캔해 주세요',
    results: '스캔 결과',
    dismiss: '알림 지우기',
  },
  last: {
    ok: '등록되었습니다',
    undo: '스캔 취소',
    dismiss: '닫기',
    undoLabel: (lotNo: string) => `${lotNo} 스캔 취소`,
    loading: '품목 정보를 불러오는 중입니다',
    autoClosed: '지난 날짜의 입하는 자동으로 마감되었습니다',
    over: (qty: string) => `발주 초과 ${qty}`,
    rejected: '등록되지 않았습니다',
    duplicate: '이미 스캔한 라벨입니다',
    offline: '전송 대기 중입니다',
    offlineBody: '연결되면 자동으로 등록됩니다',
    closed: '등록되지 않았습니다',
    closedBody: '이미 마감된 입하입니다',
  },
  reject: {
    refused: '등록할 수 없는 라벨입니다',
    voided: '폐기된 라벨입니다',
    alreadyReceived: '이미 입하된 라벨입니다',
    alreadyReceivedIn: (receiving: boolean): string =>
      receiving ? '다른 기기에서 입하 중입니다' : '입하 마감이 완료되었습니다',
    notMaterialLot: '자재 관리 LOT 라벨이 아닙니다',
    poFullyReceived: '이 라벨의 발주는 이미 모두 입하되었습니다',
    poFullyReceivedIn: (purchaseOrderNo: string) => `${purchaseOrderNo} 입하 완료`,
    alreadyQueued: '이미 전송 대기 중인 라벨입니다',
    failed: '등록하지 못했습니다. 잠시 후 다시 스캔해 주세요.',
  },
  offline: {
    title: (count: number) => `전송 대기 ${count}건`,
    flushed: (count: number, registered: number, rejected: number) =>
      rejected === 0
        ? `전송 대기 ${count}건을 등록했습니다`
        : `전송 대기 ${count}건 중 ${registered}건을 등록했고, ${rejected}건은 등록되지 않았습니다`,
    queueFailed: '전송 대기에 저장하지 못했습니다. 다시 스캔해 주세요.',
  },
  tally: {
    here: '이 기기',
    elsewhere: '다른 기기',
    total: (count: number) => `${count}건 Scan`, // ui-check-ignore: C-13 사용자 지시 표기 「N건 Scan」(2026-11-23)
    empty: '아직 스캔한 라벨이 없습니다',
    tabs: { label: '입하 목록', open: '입하 중', done: '입하 마감' },
    emptyOpen: '입하 중인 품목이 없습니다',
    emptyDone: '마감을 취소할 수 있는 품목이 없습니다',
    columns: {
      no: 'No',
      scannedAt: '스캔 시각',
      closedAt: '마감 시각',
      item: '품목',
      count: '개수',
      qty: '수량',
    },
    closed: '입하 마감된 품목입니다',
    over: (qty: string) => `초과 ${qty}`,
    open: (itemCode: string, itemName: string) => `${itemCode} ${itemName} LOT 보기`,
    loadFailed: '입하 목록을 불러오지 못했습니다',
    retry: '다시 불러오기',
  },
  lots: {
    label: '자재 관리 LOT 목록',
    loading: '입하 품목을 불러오는 중입니다',
    title: '입하 품목',
    fields: { itemCode: '품목코드', itemName: '품목명', supplier: '공급사', received: '수량' },
    summary: (count: number, total: string) => `${count}개 ${total}`,
    columns: { no: 'No', lotNo: '번호', qty: '수량', supplierLot: '공급사 LOT' },
    package: (uomCode: string, count: number) => ` · ${uomCode} ${String(count)}`, // ui-check-ignore: C-13 설계 확정 표기 「1,000 EA · 봉지 10」(screens/M-01-01.md)
    noSupplierLot: '없음',
    editSupplierLot: (lotNo: string) => `${lotNo} 공급사 LOT 번호 수정`,
    unregister: '해제',
  },
  close: {
    allShort: '전체 마감',
    all: (items: number, lots: number) => `전체 마감 (${items}품목 ${lots}개)`,
    one: (lots: number) => `이 품목만 마감 (${lots}개)`,
    blockedOffline: '연결되면 마감할 수 있습니다',
    blockedPending: (count: number) => `전송 대기 ${count}건을 전송한 후 마감할 수 있습니다`,
  },
  reopen: {
    column: '마감 취소',
    button: '취소',
    label: (itemCode: string, itemName: string) => `${itemCode} ${itemName} 마감 취소`,
    blockedOffline: '연결되면 마감을 취소할 수 있습니다',
  },
  unregistered: {
    done: (itemCode: string, itemName: string) => `${itemCode} ${itemName} 등록을 취소했습니다`,
  },
  closeDialog: {
    summaryAll: (items: number, lots: number) => `${items}품목 ${lots}개 입하 마감합니다.`,
    titleOne: (itemName: string) => `${itemName} 입하를 마감할까요?`,
    summaryOne: (count: number, total: string) => `${count}개 ${total}`,
    others: (items: number) => `다른 기기에서 입하한 ${items}품목은 제외됩니다.`,
    openPo: (qty: string) => `발주 잔량 ${qty}`,
    over: (qty: string) => `초과 ${qty}`,
    overNote: '초과분은 P/O 없음으로 남습니다.',
    overAll: (items: number) => `${items}품목은 발주보다 많아 초과분이 P/O 없음으로 남습니다.`,
    cancel: '취소',
    confirm: '마감',
    toastOne: (itemCode: string, itemName: string, inspectionRequired: boolean) =>
      inspectionRequired
        ? `${itemCode} ${itemName} 입하를 마감했습니다. 수입검사 판정이 나면 적치할 수 있습니다`
        : `${itemCode} ${itemName} 입하를 마감했습니다. 바로 적치할 수 있습니다`,
    toastAll: (items: number) =>
      `${items}품목 입하를 마감했습니다. 검사할 품목은 수입검사 판정이 나면 적치할 수 있습니다`,
  },
  failures: {
    conflict: '다른 기기에서 먼저 수정했습니다. 목록을 다시 불러왔습니다.',
    stateLocked: '그사이 입하 상태가 변경되었습니다. 목록을 다시 불러왔습니다.',
    failed: '저장하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.',
  },
  noPlant:
    '이 기기의 공장을 알 수 없어 다른 기기의 입하를 불러올 수 없습니다. 기기 등록을 확인해 주세요.',
  unregisterDialog: {
    title: '자재 관리 LOT 등록을 해제할까요?',
    body: (qty: string) => `입하 수량에서 ${qty}만큼 차감됩니다.`,
    last: '마지막 자재 관리 LOT입니다. 해제하면 입하가 취소됩니다.',
    cancel: '취소',
    proceed: '해제',
  },
  reopenDialog: {
    title: '마감을 취소할까요?',
    effect: {
      NO_IQC_RESULT: (iqcNo: string) =>
        `IQC 요청(${iqcNo})이 취소되고 입하 LOT가 입하 중 상태로 돌아갑니다. 자재 관리 LOT는 검사 대기나 보류 상태 그대로입니다.`,
      INSPECTION_NOT_REQUIRED: () =>
        'IQC 검사 생략 기록이 취소되고 입하 LOT가 입하 중 상태로 돌아갑니다. 자재 관리 LOT는 정상 그대로입니다(검사 불필요 품목).',
    },
    cancel: '닫기',
    proceed: '마감 취소',
    done: (itemCode: string, itemName: string) => `${itemCode} ${itemName} 마감을 취소했습니다`,
  },
  blockedDialog: {
    title: '마감을 취소할 수 없습니다',
    openReceipt: '같은 품목을 입하 중이라 마감 취소할 수 없습니다.',
    openReceiving: '입하 중 열기',
    codes: {
      IQC_RECORDED: '그사이 IQC 결과가 기록되었습니다.',
      GOODS_RECEIVED: '그사이 자재 관리 LOT가 입고되었습니다.',
      INBOUND_LOT_FINALIZED: '관리자가 최종 마감했습니다.',
      LEGACY_INBOUND_LOT: '이전 데이터 입하라 마감을 취소할 수 없습니다.',
    } as Record<string, string | undefined>,
    other: '지금은 마감을 취소할 수 없습니다. 목록을 다시 불러왔습니다.',
    close: '닫기',
  },
  sheet: {
    title: '공급사 LOT 번호',
    label: '공급사 LOT 번호 (선택)',
    applyRest: (count: number) => `이 품목의 나머지 자재 관리 LOT ${count}개에도 같은 번호 적용`,
    applyRestNote: (count: number) => `다른 번호가 입력된 ${count}개도 함께 변경됩니다`,
    cancel: '취소',
    save: '저장',
    tooLong: '공급사 LOT 번호는 100자까지 입력할 수 있습니다',
    saved: (no: string, count: number) => `공급사 LOT 번호를 저장했습니다 (${no}, ${count}개)`,
    cleared: (count: number) => `공급사 LOT 번호를 삭제했습니다 (${count}개)`,
    failed: '저장하지 못했습니다. 다시 시도해 주세요.',
  },
  itemPicker: {
    title: '품목 선택',
    searchLabel: '품목 검색',
    searchPlaceholder: '품목코드나 품목명을 입력해 주세요',
    more: (rest: string) => `더보기 (+${rest})`,
    loading: '품목을 찾는 중입니다',
    empty: '검색된 품목이 없습니다',
    failed: '품목을 불러오지 못했습니다. 연결을 확인해 주세요.',
    cancel: '선택하지 않고 돌아가기',
    toTop: '맨 위로',
  },
} as const;
