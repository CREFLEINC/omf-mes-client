export const materialIssueStatus = {
  title: '생산 창고 출고',
  breadcrumb: { root: '구매 / 자재 관리', parent: '출고 관리' },
  today: (date: string): string => `오늘 ${date}`,
  listTitle: '생산 창고 출고 요청 목록',
  add: '출고 요청',
  noSelection: {
    title: '출고 요청을 선택해 주세요',
    description: '목록에서 요청을 선택하거나 출고 요청을 새로 등록해 주세요.',
  },
  filters: {
    label: '조회 조건',
    plant: '공장',
    issueWorkDate: '출고 예정일',
    issueCompletedDate: '출고 완료일',
    productionDateFrom: '생산 시작일',
    productionDateTo: '생산 종료일',
    workOrder: 'W/O',
    workOrderPlaceholder: 'W/O 번호',
    datePlaceholder: '날짜 선택',
    sourceWarehouse: '출발 생산 창고',
    all: '전체',
    status: '상태',
    hasShortage: '부족 있는 요청만',
    releaseFailed: '배포 실패만',
    groupByPlan: '계획별 묶음 보기',
    chipPlant: (name: string): string => `공장: ${name}`,
    chipSourceWarehouse: (name: string): string => `출발 생산 창고: ${name}`,
    search: '조회',
    reset: '초기화',
  },
  columns: {
    requestNo: '요청번호',
    workOrder: 'W/O',
    productionLine: '생산라인',
    productionDate: '생산일',
    issueWorkDate: '출고 예정일',
    issueCompletedDate: '출고 완료일',
    sourceWarehouse: '출발 생산 창고',
    destination: '입고지(생산 현장)',
    lineCount: '품목 수',
    status: '상태',
    shortage: '부족',
  },
  sort: {
    issueWorkDate: {
      toDesc: '출고 예정일 내림차순 정렬',
      toAsc: '출고 예정일 오름차순 정렬',
      toNone: '출고 예정일 정렬 해제',
    },
    issueCompletedDate: {
      toDesc: '출고 완료일 내림차순 정렬',
      toAsc: '출고 완료일 오름차순 정렬',
      toNone: '출고 완료일 정렬 해제',
    },
  },
  status: {
    WAITING: '대기',
    RELEASED: '배포',
    IN_PROGRESS: '진행',
    DONE: '완료',
    CANCELLED: '취소',
  },
  closeReasons: {
    WO_CANCELLED: 'W/O 취소',
    WO_CLOSED: 'W/O 마감',
  } as Record<string, string>,
  statusWithReason: (status: string, reason: string): string => `${status}, ${reason}`,
  releaseFailed: '배포 실패',
  shortageChip: (qty: string): string => `부족 ${qty}`,
  planGroup: {
    title: (planNo: string): string => `생산계획 ${planNo}`,
    none: '생산계획 없음',
    meta: (count: number, shortCount: number): string =>
      shortCount > 0
        ? `요청 ${String(count)}장, 부족 ${String(shortCount)}장`
        : `요청 ${String(count)}장`,
  },
  pager: {
    total: (count: number): string => `전체 ${String(count)}건`,
    previous: '이전',
    next: '다음',
  },
  empty: {
    title: '조건에 맞는 출고 요청이 없습니다',
    description: '조회 조건을 줄이거나 초기화한 뒤 다시 조회해 주세요.',
    noPlant: '조회할 공장이 없습니다.',
  },
  detail: {
    label: '출고 요청 상세',
    close: '닫기',
    headLabel: '요청 정보',
    planLabel: '생산계획',
    releaseFailed: (text: string): string =>
      `배포하지 못했습니다. 원인: ${text} 원인이 해결되면 자동으로 다시 배포됩니다.`,
    locked:
      '창고에서 피킹을 시작해 출고 작업일, 출발 생산 창고, 입고지를 변경하거나 요청을 취소할 수 없습니다. 요청 수량은 이미 출고한 수량 이상으로만 변경할 수 있습니다.',
    legacy: '이전 방식으로 등록된 요청이라 수정할 수 없습니다.',
    cancelled: '취소된 요청이라 수정할 수 없습니다.',
    closed: (reason: string, picked: string): string =>
      picked === ''
        ? `${reason} 처리되어 미출고 수량은 더 출고되지 않습니다.`
        : `${reason} 처리되어 미출고 수량은 더 출고되지 않습니다. 이미 피킹한 자재(${picked})는 그대로 남아 있습니다.`,
    issueWorkDate: '출고 작업일',
    changeDate: '변경',
    sourceWarehouse: '출발 생산 창고',
    destination: '입고지',
    hints: {
      WAITING: '출고 작업일 0시에 자동으로 배포됩니다',
      RELEASED: '내일 이후로 미루면 대기 상태로 돌아갑니다',
    } as Record<string, string>,
    lines: {
      label: '요청 품목',
      itemCode: '품목코드',
      itemName: '품목명',
      location: '위치',
      requested: '요청',
      cart: '대차',
      picked: '피킹',
      issued: '출고',
      outstanding: '미출고',
      incoming: '입고 예정',
      transferredIn: '이관 입고',
      shortage: '부족',
      qtyLabel: (item: string): string => `${item} 요청 수량`,
      belowIssued: (item: string, issued: string): string =>
        `${item} 요청 수량은 이미 출고한 수량(${issued})보다 적게 입력할 수 없습니다.`,
    },
    wholeLot: {
      chip: 'LOT 전량',
      planned: '출고 예정',
      issued: '출고',
      excess: '초과',
      lotRowLabel: (lotNo: string): string => `LOT ${lotNo}`,
      noLots: '아직 피킹한 LOT 이 없습니다. PDA 에서 LOT 을 피킹하면 품목 아래에 표시됩니다.',
      issuedChip: '출고됨',
      pickedChip: '피킹',
      locked:
        '창고에서 LOT 피킹을 시작해 수량을 변경할 수 없습니다. PDA 에서 피킹한 LOT 을 모두 취소하면 변경할 수 있습니다.',
      saveLocked:
        '그사이 창고에서 LOT 을 피킹해 수량을 변경할 수 없습니다. PDA 에서 피킹한 LOT 을 모두 취소한 뒤 다시 변경해 주세요.',
      completionTitle: { PICKED: '피킹 출고', UNPICKED: '피킹 없이 완료' },
      completionAction: { PICKED: '완료', UNPICKED: '확인 완료' },
      completionWorker: (name: string, device: string): string =>
        device === '' ? `작업자 ${name}` : `작업자 ${name}(${device})`,
      excessPlanned: (qty: string): string =>
        `LOT 전량을 출고해 요청보다 ${qty} 더 출고될 예정입니다.`,
      excessIssued: (qty: string): string => `LOT 전량을 출고해 요청보다 ${qty} 더 출고되었습니다.`,
    },
    history: '이력',
    itemsTab: '요청 품목',
    historyTab: (count: string): string => (count === '' ? '이력' : `이력 ${count}`),
    historyHead: { at: '일시', actor: '작업자', kind: '구분', content: '내용' },
    eventKinds: {
      CREATED: '생성',
      RELEASED: '배포',
      RELEASE_FAILED: '배포 실패',
      REVERTED_TO_WAITING: '대기로 되돌림',
      ISSUE_DATE_CHANGED: '출고 작업일 변경',
      SOURCE_CHANGED: '출발 생산 창고 변경',
      DESTINATION_CHANGED: '입고지 변경',
      QTY_CHANGED: '요청 수량 변경',
      CANCELLED: '취소',
      CLOSED: '미출고분 마감',
      PLANNED_OVERRIDE: '예정분 가져감',
    },
    revertedDetail: '피킹 요청 취소',
    overrideDetail: (reason: string): string => `다른 W/O 의 출고 예정분, 사유 ${reason}`,
    overrideDetailNoReason: '다른 W/O 의 출고 예정분',
    shortageDetail: (before: string, after: string): string => `부족 ${before} → ${after}`,
    historyFailed: '이력을 불러오지 못했습니다.',
    loadFailed: '출고 요청을 불러오지 못했습니다.',
    notFound: '이 출고 요청을 찾을 수 없습니다. 목록에서 다시 선택해 주세요.',
    noHistory: '이력이 없습니다.',
    systemActor: '자동 배포',
    cancel: '요청 취소',
    revert: '되돌리기',
    save: '저장',
  },
  dateDialog: {
    title: '출고 작업일 변경',
    current: (requestNo: string, date: string): string => `${requestNo}, 현재 ${date}`,
    field: '새 출고 작업일',
    pickFirst: '날짜를 선택해 주세요.',
    releaseNow:
      '오늘 또는 지난 날짜라 저장하면 바로 배포되고, 창고 담당자에게 피킹 요청과 알림이 전달됩니다.',
    backToWaiting: (date: string): string =>
      `${date}로 미루면 대기 상태로 돌아갑니다. 창고에 보낸 피킹 요청도 취소되어 창고 작업 목록에서 사라집니다.`,
    scheduled: (date: string): string => `${date} 0시에 자동으로 배포됩니다.`,
    cancel: '취소',
    submit: '변경',
  },
  holidayDialog: {
    title: '휴일입니다',
    body: (date: string): string =>
      `선택한 날짜(${date})는 이 공장의 휴일입니다. 그래도 이 날을 출고 작업일로 지정할까요?`,
    note: '그날 0시에 배포되고, 생산 창고 담당자에게 작업 알림이 전달됩니다.',
    back: '날짜 다시 선택',
    submit: '그래도 변경',
  },
  cancelDialog: {
    title: (requestNo: string): string => `${requestNo} 요청을 취소할까요?`,
    released:
      '이미 배포된 요청입니다. 취소하면 창고에 보낸 피킹 요청도 함께 취소되고, 잡아 둔 출고 예정 수량이 해제됩니다. 취소한 요청은 되돌릴 수 없습니다.',
    waiting: '취소하면 잡아 둔 출고 예정 수량이 해제됩니다. 취소한 요청은 되돌릴 수 없습니다.',
    reason: '취소 사유',
    reasonPlaceholder: '예: 계획 변경',
    close: '닫기',
    submit: '요청 취소',
  },
  autoRelease: {
    label: '0시 자동 배포',
    info: '켜면 매일 0시에 출고 작업일이 된 대기 요청을 배포합니다. 끄면 출고 작업일이 되어도 대기 상태로 남습니다.',
    on: '켜짐',
    off: '꺼짐',
    fromTomorrow: '내일부터',
    serverOff: '시스템에서 꺼짐',
    switchLabel: (plant: string): string => `${plant} 0시 자동 배포`,
    changed: (when: string, name: string | null): string =>
      name === null ? when : `${when} ${name}`,
    onTitle: (plant: string): string => `${plant} 0시 자동 배포 켜기`,
    onLead: '켜면 매일 0시에 출고 작업일이 된 대기 요청을 배포하고 창고에 피킹 요청을 보냅니다.',
    overdue: (count: number): string =>
      `출고 작업일이 오늘이거나 지난 대기 요청이 ${String(count)}건 있습니다.`,
    noOverdue: '지금 배포할 대기 요청이 없습니다.',
    startLabel: '배포 시작',
    startNow: (count: number): string => `지금 ${String(count)}건을 배포하고 내일부터 0시에 배포`,
    startNowNote: '켜면서 바로 배포하고, 생산 창고 담당자에게 작업 알림이 전달됩니다.',
    startTomorrow: '내일 0시부터 배포',
    startTomorrowNote: (count: number): string =>
      `밀린 ${String(count)}건도 내일 0시에 함께 배포됩니다. 급한 요청은 출고 작업일을 오늘로 변경해 주세요.`,
    offTitle: (plant: string): string => `${plant} 0시 자동 배포 끄기`,
    offLead: '끄면 출고 작업일이 되어도 요청이 대기 상태로 남습니다.',
    offNote:
      '배포하려면 요청 상세에서 출고 작업일을 오늘로 변경해 주세요. 이미 배포된 요청은 그대로 진행됩니다.',
    cancel: '취소',
    confirmOn: '켜기',
    confirmOff: '끄기',
    toastOn: '0시 자동 배포를 켰습니다',
    toastOnTomorrow: '0시 자동 배포를 켰습니다. 내일 0시부터 배포합니다',
    toastReleased: (released: number, failed: number): string =>
      failed === 0
        ? `0시 자동 배포를 켜고 ${String(released)}건을 배포했습니다`
        : `0시 자동 배포를 켜고 ${String(released)}건을 배포했습니다. ${String(failed)}건은 배포하지 못해 배포 실패 상태로 남았습니다`,
    toastOff: '0시 자동 배포를 껐습니다',
    rowLabel: '배포',
    rowOff:
      '0시 자동 배포가 꺼져 있어 출고 작업일이 되어도 배포되지 않습니다. 출고 작업일을 오늘로 변경하면 바로 배포됩니다.',
    rowServerOff:
      '시스템 설정에서 0시 자동 배포가 꺼져 있어 출고 작업일이 되어도 배포되지 않습니다. 출고 작업일을 오늘로 변경하면 바로 배포됩니다.',
    rowFromTomorrow:
      '0시 자동 배포는 내일 0시부터 시작합니다. 출고 작업일이 지난 요청도 그때 함께 배포됩니다.',
  },
  toast: {
    saved: '요청을 저장하고 출고 예정 수량을 반영했습니다',
    releasedNow: (date: string): string => `출고 작업일을 ${date}로 변경하고 바로 배포했습니다`,
    dateChanged: (date: string): string => `출고 작업일을 ${date}로 변경했습니다`,
    cancelled: (requestNo: string): string =>
      `${requestNo} 요청을 취소하고 잡아 둔 출고 예정 수량을 해제했습니다`,
  },
  errors: {
    sourceWarehouseInvalid:
      '출발 생산 창고는 이 W/O 공장의 생산 창고만 선택할 수 있습니다. 다시 불러온 뒤 선택해 주세요.',
    belowIssued: '요청 수량은 이미 출고한 수량보다 적게 입력할 수 없습니다.',
    versionConflict: '다른 사용자가 먼저 이 요청을 수정했습니다. 다시 불러온 뒤 수정해 주세요.',
    stateLocked:
      '그사이 창고에서 피킹을 시작해 저장하지 못했습니다. 최신 내용으로 다시 불러왔습니다.',
    reload: '다시 불러오기',
  },
};
