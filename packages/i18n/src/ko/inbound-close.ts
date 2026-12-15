export const inboundClose = {
  title: '입하 마감',
  tabsLabel: '입하 마감 목록',
  open: {
    heading: '입하 중',
    empty: '마감할 입하 LOT가 없습니다',
    closeAll: '전체 마감',
    closeAllLabel: (items: number, lots: number) =>
      `이 기기에서 스캔한 ${items}품목 ${lots}개 전체 마감`,
    closeAllNone: '이 기기에서 스캔한 입하가 없습니다',
  },
  done: {
    heading: '입하 완료',
    empty: '마감 취소할 수 있는 건이 없습니다',
    reopen: '취소',
    reopenLabel: (itemCode: string, itemName: string) => `${itemCode} ${itemName} 마감 취소`,
  },
  closeAllDialog: {
    title: '스캔한 품목을 모두 마감할까요?',
    summary: (items: number, lots: number) =>
      `이 기기에서 스캔한 ${items}품목 ${lots}개를 마감합니다.`,
    others: (items: number) => `다른 기기에서 받은 ${items}품목은 남습니다.`,
    body: '마감하면 더 받거나 해제할 수 없고, 검사가 필요한 품목은 IQC 요청이 생깁니다.',
    cancel: '취소',
    proceed: '전체 마감',
    done: (items: number) => `${items}품목 마감`,
  },
  list: {
    open: (itemCode: string, itemName: string) => `${itemCode} ${itemName} 열기`,
  },
  sheet: {
    title: '입하 품목',
    fields: {
      itemCode: '품목코드',
      itemName: '품목명',
      supplier: '공급사',
      qty: '수량',
      closedAt: '마감 시각',
    },
    summary: (count: number, total: string) => `${String(count)}개 ${total}`,
  },
  detail: {
    lotCount: 'LOT 수',
    lots: (count: number) => `자재 관리 LOT ${count}`,
    columns: { no: '번호', qty: '수량', registered: '등록' },
    unregister: '해제',
    package: (unit: string, count: number) => ` · ${unit} ${String(count)}`, // ui-check-ignore: C-13 설계 확정 표기 「1,000 EA · 봉지 10」(screens/M-01-01.md)
    close: '마감',
    loading: '입하 LOT를 불러오는 중입니다',
    gone: '이 입하 LOT는 이미 마감됐거나 없어졌습니다. 목록으로 돌아가 주세요.',
  },
  unregisterDialog: {
    title: '자재 관리 LOT 등록을 해제할까요?',
    body: (qty: string) => `입하 수량에서 ${qty}만큼 빠집니다.`,
    last: '마지막 자재 관리 LOT입니다. 해제하면 입하 취소됩니다.',
    cancel: '취소',
    proceed: '해제',
    done: (tail: string) => `등록 해제 — …|${tail}`,
    lastDone: (no: string) => `${no} 입하 취소 — 마지막 자재 관리 LOT 해제`,
  },
  closeDialog: {
    title: (no: string) => `${no} 를 마감할까요?`,
    total: (count: number, qty: string) => `자재 관리 LOT ${count}개 · ${qty}.`, // ui-check-ignore: C-13 설계 확정 확인 문구(screens/M-01-03.md)
    withIqc: 'IQC 요청이 생기고',
    withoutIqc: '검사 불필요 품목이라 IQC는 「검사 생략」으로 남고',
    withoutIqcRecord: '검사 불필요 품목이라 IQC 기록이 생기지 않고',
    rest: ', 더 받거나 해제할 수 없습니다.',
    over: (qty: string) => `발주보다 ${qty} 많아 초과분은 P/O 없음으로 남습니다.`,
    cancel: '취소',
    proceed: '마감',
  },
  result: {
    withIqc: (no: string) =>
      `입하를 마감했습니다. IQC 요청 ${no} 이 생겼고, 판정이 나면 적치할 수 있습니다.`,
    withIqcNoNumber: '입하를 마감했습니다. IQC 요청이 생겼고, 판정이 나면 적치할 수 있습니다.',
    noInspection: '입하를 마감했습니다. 검사가 필요 없는 품목이라 바로 적치할 수 있습니다.',
  },
  reopenDialog: {
    title: '마감을 취소할까요?',
    effect: {
      NO_IQC_RESULT: (iqcNo: string) =>
        `IQC 요청(${iqcNo})이 취소되고 입하 LOT가 「입하 중」으로 돌아갑니다. 자재 관리 LOT는 검사 대기나 보류 상태 그대로입니다.`,
      INSPECTION_NOT_REQUIRED: () =>
        'IQC 「검사 생략」 기록이 취소되고 입하 LOT가 「입하 중」으로 돌아갑니다. 자재 관리 LOT는 정상 그대로입니다(검사 불필요 품목).',
    },
    cancel: '닫기',
    proceed: '마감 취소',
    done: (itemCode: string, itemName: string) => `${itemCode} ${itemName} 마감 취소`,
  },
  blockedDialog: {
    title: '마감을 취소할 수 없습니다',
    openReceipt: '같은 품목을 입하 중이라 마감 취소할 수 없습니다.',
    openReceiving: '입하 중 열기',
    codes: {
      IQC_RECORDED: '그사이 IQC 결과가 기록됐습니다.',
      GOODS_RECEIVED: '그사이 자재 관리 LOT가 입고됐습니다.',
      INBOUND_LOT_FINALIZED: '관리자가 최종 마감했습니다.',
      LEGACY_INBOUND_LOT: '이전 데이터 입하라 마감을 취소할 수 없습니다.',
    } as Record<string, string | undefined>,
    other: '지금은 마감을 취소할 수 없습니다. 목록을 다시 불러왔습니다.',
    close: '닫기',
  },
  errors: {
    conflict: '다른 기기에서 먼저 바꿨습니다. 목록을 다시 불러왔습니다.',
    stateLocked: '이 입하 LOT는 그사이 상태가 바뀌었습니다. 목록을 다시 불러왔습니다.',
    failed: '저장하지 못했습니다. 연결을 확인한 뒤 다시 해 주세요.',
    loadFailed: '입하 LOT 목록을 불러오지 못했습니다.',
    retry: '다시 불러오기',
  },
  offline: '오프라인 — 입하 마감·해제·마감 취소는 연결된 뒤에 할 수 있습니다', // ui-check-ignore: C-13 동작 이름 나열(screens/M-01-03.md 「온라인에서만」)
  noWorker: '사번을 확인한 뒤 할 수 있습니다',
  noPlant: '이 기기의 공장을 알 수 없어 목록을 불러오지 않습니다. 기기 등록을 확인해 주세요.',
} as const;
