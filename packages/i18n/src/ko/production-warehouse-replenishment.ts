/**
 * W-02-12 생산 창고 보충(004 생산 창고 보충, omf-all-around#230). 생산 창고가 자재 창고에 W/O 없이 자재를 요청한다 —
 * 직접 요청 · 진행(취소 · 잔량 마감) · 도착 대기, 그리고 자동 보충 설정 탭(실행 시각 · 실행 결과 · 관리 품목). 004 의 말은 언제나 「창고 보충」이다(R-11).
 */
export const productionWarehouseReplenishment = {
  /* 탭 이름과 같은 글자다(시안 검토 1). */
  /* 탭 이름 — 자재가 나가는 창고(사용자 결정 2026-12-09). 문서는 그대로 「보충 요청」이다. */
  title: '자재 창고 출고',
  breadcrumb: { root: '구매 / 자재 관리', parent: '출고 관리' },
  plant: '공장',
  today: (date: string): string => `오늘 ${date}`,
  noProductionWarehouse: {
    title: '이 공장에는 생산 창고가 없어 쓸 수 없습니다',
    description:
      '창고 유형을 생산창고로 지정하면(기준정보 관리 › 창고·위치) 이 화면에서 자재 창고에 보충을 요청할 수 있습니다. 그동안 출고 요청은 지금처럼 추가 출고 요청 화면에서 냅니다.',
    action: '창고·위치 열기',
  },
  noPlant: '사용 중인 공장이 없습니다.',
  origin: { DIRECT: '직접', AUTO: '자동' },
  /* 상태 이름 정정(사용자 지시 2026-12-08 · #472). */
  status: {
    WAITING: '요청 대기',
    RELEASED: '출고 대기',
    IN_PROGRESS: '보충 진행 중',
    DONE: '보충 완료',
    CLOSED: '잔량 마감',
    CANCELLED: '요청 취소',
  },
  releaseFailed: '배포 실패',
  common: {
    all: '전체',
    search: '조회',
    reset: '초기화',
    close: '닫기',
    cancel: '취소',
    reload: '다시 불러오기',
    none: '—',
    /** 조회 줄 날짜 칸의 흐린 글 — 칸이 좁아(160px) 짧게 쓴다(작업계획 조회 줄과 같은 말). */
    datePlaceholder: '날짜 선택',
  },
  request: {
    /* 작성 · 등록 단추는 「출고 요청」(탭 이름 「자재 창고 출고」와 짝, 사용자 지시 2026-12-09). */
    title: '출고 요청 작성',
    lead: '자재 창고에 W/O 없이 자재를 요청합니다. 만들면 바로 자재 창고 피킹 목록에 나갑니다.',
    productionWarehouse: '생산 창고',
    warehousePlaceholder: '생산 창고를 선택하세요',
    /** 요청 품목이 있는데 생산 창고를 바꿀 때(omf-all-around#474). */
    warehouseChange: {
      title: '생산 창고 변경',
      body: '생산 창고를 변경하면 입력한 요청 품목이 모두 삭제됩니다.',
      question: '생산 창고를 변경하시겠습니까?',
      cancel: '취소',
      confirm: '변경',
    },
    /** 여러 생산 창고에 등록된 품목을 골랐을 때(omf-all-around#474). */
    warehousePick: {
      title: '생산 창고 선택',
      body: (item: string): string =>
        `${item} — 여러 생산 창고의 관리 품목입니다. 보충할 생산 창고를 선택하세요.`,
      cancel: '취소',
      confirm: '선택',
    },
    remarks: '비고',
    linesTitle: '요청 품목',
    linesCount: (count: number): string => `${String(count)}건`,
    cancel: '취소',
    columns: {
      item: '품목',
      source: '출고 창고',
      qty: '요청 수량',
      uom: '단위',
      usable: '생산 창고 가용 수량',
      free: '출고 창고 가용 수량',
      remove: '줄 빼기',
    },
    itemLabel: (row: number): string => `${String(row)}번 줄 품목`,
    sourceLabel: (row: number): string => `${String(row)}번 줄 출고 창고`,
    qtyLabel: (row: number): string => `${String(row)}번 줄 요청 수량`,
    removeLabel: (row: number): string => `${String(row)}번 줄 빼기`,
    itemPlaceholder: '품목을 선택하세요',
    sourcePlaceholder: '창고를 선택하세요',
    sourceRequired: '출고 창고를 선택해주세요.',
    qtyInvalid: '0보다 큰 수량을 입력해주세요.',
    duplicate: '같은 품목, 같은 출고 창고 줄이 이미 있습니다.',
    capped: (free: string, short: string): string =>
      `가용 수량 ${free} 까지만 요청되고 나머지 ${short} 은 부족으로 남습니다.`,
    noFree: '출고 창고 가용 수량이 없어 이 줄은 요청되지 않습니다.',
    addLine: '품목 추가',
    loadBelow: '보충 대상 불러오기',
    loadBelowNone: '보충 기준에 해당하는 품목이 없습니다.',
    loadNoManaged: '등록된 관리 품목이 없습니다.',
    splitNote: '출고 창고가 다른 줄은 요청이 나뉩니다.',
    submit: '출고 요청',
    submitBlocked: '필수 항목을 입력해주세요.',
    conflict:
      '자재 창고에 남은 수량이 없어 요청하지 못했습니다. 다른 생산 창고의 보충 요청이 먼저 잡아 둔 양은 가져가지 않습니다. 양을 돌려야 하면 그 요청을 취소하거나 잔량 마감하세요.',
    result: {
      title: '창고 보충 요청을 보냈습니다',
      created: (count: number): string =>
        `요청 ${String(count)}장을 만들었습니다. 자재 창고 피킹 목록에 나갔습니다.`,
      request: (source: string, no: string, lines: number): string =>
        `${source} 출발 ${no} (${String(lines)}줄)`,
      shortage: (no: string, qty: string): string =>
        `${no}: 자재 창고 남은 수량까지만 요청했고, 나머지 ${qty} 은 부족으로 남았습니다.`,
      skippedTitle: '요청하지 않은 줄',
      skipped: (item: string, qty: string): string =>
        `${item}: 요청 ${qty}, 자재 창고에 남은 수량이 없습니다.`,
      close: '닫기',
      showRequest: '요청 보기',
    },
  },
  progress: {
    filters: {
      label: '조회 조건',
      productionWarehouse: '생산 창고',
      item: '품목',
      origin: '구분',
      status: '상태',
      periodFrom: '요청 시작일',
      periodTo: '요청 종료일',
      unreceived: '도착 대기만',
    },
    columns: {
      requestNo: '요청번호',
      origin: '구분',
      productionWarehouse: '생산 창고',
      source: '출고 창고',
      lineCount: '품목 수',
      requested: '요청',
      issued: '출고',
      closed: '마감',
      shortage: '부족',
      receipt: '수령',
      status: '상태',
      requestedAt: '요청일',
    },
    listLabel: '자재 창고 출고 요청 목록',
    empty: '창고 보충 요청이 없습니다',
    emptyUnreceived: '도착 대기 중인 요청이 없습니다',
    pickLabel: (no: string): string => `${no} 상세 보기`,
    /** 목록 제목 줄 「+ 출고 요청」 — 오른쪽 칸에 작성 양식을 연다. */
    addTarget: '출고 요청',
    itemCount: (count: number): string => `${String(count)}품목`,
    receipt: (received: number, issued: number): string => `${String(received)}/${String(issued)}`,
  },
  detail: {
    label: '창고 보충 요청 상세',
    /** 고르기 전 오른쪽 칸. */
    pickTitle: '요청을 선택하세요',
    head: {
      origin: '구분',
      productionWarehouse: '생산 창고',
      destination: '도착',
      source: '출고 창고',
      requestedAt: '요청',
      remarks: '메모',
    },
    autoActor: '자동 보충',
    lines: {
      label: '요청 줄',
      count: (count: number): string => `${String(count)}건`,
      itemCode: '품목코드',
      itemName: '품목명',
      requested: '요청',
      picked: '집음',
      issued: '출고',
      closed: '마감',
      shortage: '부족',
    },
    goodsIssues: {
      title: '출고 전표',
      label: '출고 전표 목록',
      no: '출고번호',
      issuedAt: '출고일시',
      received: '수령',
      receivedYes: '받음',
      receivedNo: '도착 대기',
      empty: '출고 전표가 없습니다',
      elapsed: '경과',
      action: '처리',
      /** 받지 않은 출고 줄의 예외 수령(PDA 를 쓸 수 없을 때). */
      receive: '수령',
    },
    history: '이력',
    tabs: {
      lines: (count: number): string => `요청 품목 ${String(count)}`,
      issues: (count: number): string => `출고 전표 ${String(count)}`,
      history: (count: string): string => (count === '' ? '이력' : `이력 ${count}`),
    },
    historyHead: { at: '일시', actor: '작업자', kind: '구분' },
    historyFailed: '이력을 불러오지 못했습니다.',
    noHistory: '이력이 없습니다.',
    systemActor: '자동',
    events: {
      CREATED: '요청',
      RELEASED: '배포',
      RELEASE_FAILED: '배포 실패',
      CANCELLED: '취소',
      CLOSED: '잔량 마감',
    } as Record<string, string>,
    closed: (issued: string, closed: string, reason: string): string =>
      `출고 ${issued}, 마감 ${closed}, ${reason}`,
    closedRemark: (remark: string): string => `메모: ${remark}`,
    closedBy: (when: string, who: string): string => `(${when} ${who})`,
    cancelled: '취소한 요청입니다.',
    done: '전량 출고한 요청입니다.',
    pickedNotIssued: (qty: string): string =>
      `집었지만 아직 출고하지 않은 양 ${qty} 이 있습니다. 먼저 출고해야 잔량 마감을 할 수 있습니다.`,
    pickedLock: (qty: string): string => `집은 ${qty} 을 먼저 출고하세요`,
    cancel: '요청 취소',
    closeRemaining: '잔량 마감',
    notFound: '이 요청을 찾지 못했습니다.',
    loadFailed: '요청을 불러오지 못했습니다.',
  },
  cancelDialog: {
    title: (no: string): string => `${no} 요청을 취소할까요?`,
    body: '피킹 지시도 닫힙니다. 자재 창고 출고 예정에서 빠집니다.',
    close: '닫기',
    submit: '요청 취소',
  },
  closeDialog: {
    title: '남은 양 마감',
    question: '남은 양을 마감하시겠습니까?',
    caption: '마감할 요청',
    line: (item: string, requested: string, issued: string, remaining: string): string =>
      `${item}: 요청 ${requested}, 출고 ${issued}, 남은 ${remaining} 을 닫습니다.`,
    body: '자재 창고 출고 예정에서 남은 양이 빠지고, 피킹 지시의 남은 줄도 닫힙니다. 이미 출고한 전표는 그대로 받을 수 있습니다.',
    reason: '마감 사유',
    reasonPlaceholder: '사유를 선택하세요',
    reasonRequired: '마감 사유를 고르세요',
    remark: '메모',
    remarkPlaceholder: '메모를 입력하세요',
    cancel: '취소',
    submit: '마감',
  },
  toast: {
    cancelled: (no: string): string => `${no} 요청을 취소했습니다.`,
    closed: (no: string): string =>
      `${no} 의 남은 양을 마감했습니다. 자재 창고 출고 예정에서 빠졌습니다.`,
    itemSaved: '관리 품목을 저장했습니다.',
    itemDeleted: '관리 품목을 지웠습니다.',
    itemDeletedInProgress: (count: number): string =>
      `관리 품목을 지웠습니다. 진행 중인 창고 보충 요청 ${String(count)}장은 그대로 진행됩니다.`,
    runTimeSaved: '자동 보충 시각을 저장했습니다.',
  },
  errors: {
    versionConflict: '다른 사람이 먼저 이 요청을 바꿨습니다. 다시 불러온 뒤 하세요.',
    stateLocked: '지금 상태에서는 할 수 없습니다. 다시 불러와 상태를 확인하세요.',
    useClose: '이미 출고가 시작된 요청은 취소할 수 없습니다. 잔량 마감을 쓰세요.',
    useCancel: '아직 출고가 없는 요청은 잔량 마감 대신 요청 취소를 쓰세요.',
    pickedFirst: '집은 양을 먼저 출고하세요.',
    range: '보충 기준 수량은 0보다 크고 목표 재고 수량보다 작아야 합니다.',
    duplicateItem: '이 생산 창고에 같은 품목이 이미 관리 품목으로 있습니다.',
    invalid: '고를 수 없는 값이 있습니다. 창고와 품목을 다시 확인하세요.',
  },
  runTime: {
    title: '자동 보충 설정',
    lead: '창고마다 하루 한 번, 공장 현지 시각에 실행합니다.',
    plantDefault: '공장 기본 시각',
    productionWarehouse: '생산 창고',
    warehouseTime: '창고별 실행 시각',
    plantDefaultValue: (time: string): string => `기본 시각 적용 (${time})`,
    warehouseLabel: (name: string): string => `${name} 실행 시각`,
    changedNote: '오늘 이미 실행했으면 내일부터 새 시각에 실행합니다.',
    save: '설정 저장',
    saveBlocked: '바꾼 시각이 없습니다.',
  },
  /* 자동 보충 설정 탭 — 입고 관리 짜임(왼쪽 생산 창고 목록 | 오른쪽 고른 창고 상세, 사용자 결정 2026-12-09 안 A). */
  autoSettings: {
    filterLabel: '자동 보충 설정 조건',
    listLabel: '생산 창고 목록',
    pickLabel: (name: string): string => `${name} 상세 보기`,
    detailLabel: '생산 창고 상세',
    pickTitle: '생산 창고를 고르세요',
    pickHint: '왼쪽 목록에서 생산 창고를 누르면 실행 시각과 관리 품목이 보입니다.',
    managedTitle: '관리 품목',
    save: '저장',
    plantSave: '공장 기본 시각 저장',
    warehouseSave: (name: string): string => `${name} 실행 시각 저장`,
  },
  /* 실행 시각 저장 전 확인 — 오늘 이미 실행했거나, 저장하면 곧바로 실행되는 경우에만 띄운다. */
  runTimeConfirm: {
    title: '실행 시각 저장',
    ranToday: (ranAt: string, next: string): string =>
      `오늘은 ${ranAt}에 이미 실행했습니다. 새 시각(${next})은 내일부터 적용됩니다.`,
    runsSoon: (next: string, now: string): string =>
      `새 시각(${next})이 지금(${now})보다 이릅니다. 저장하면 1분 안에 자동 보충을 실행합니다.`,
    plantRanToday: (count: number): string =>
      `공장 기본 시각을 따르는 창고 중 ${count}곳은 오늘 이미 실행해, 내일부터 적용됩니다.`,
    plantRunsSoon: (count: number, now: string): string =>
      `공장 기본 시각을 따르는 창고 중 ${count}곳은 아직 실행 전이고 새 시각이 지금(${now})보다 일러, 저장하면 1분 안에 실행합니다.`,
    cancel: '취소',
    confirm: '저장',
    saveAndRun: '저장 후 지금 실행',
  },
  /* [지금 실행] — 고른 생산 창고 하나를 지금 돌린다(사용자 결정 2026-12-09 B안). */
  runNow: {
    action: '지금 실행',
    actionLabel: (name: string): string => `${name} 자동 보충 지금 실행`,
    title: '자동 보충 지금 실행',
    lead: (name: string): string => `${name} 자동 보충을 지금 실행합니다.`,
    note: '보충 기준 수량보다 적은 품목만 요청하고, 보충이 진행 중인 품목은 건너뜁니다. 만든 요청은 피킹 전이면 취소할 수 있습니다.',
    cancel: '취소',
    confirm: '실행',
    done: (count: number): string =>
      count === 0
        ? '자동 보충을 실행했습니다. 새로 만든 보충 요청은 없습니다.'
        : `자동 보충을 실행했습니다. 보충 요청 ${String(count)}건을 만들었습니다.`,
    failed: '자동 보충을 실행했지만 실패했습니다. 기록 보기에서 원인을 확인하세요.',
    running: '같은 창고의 자동 보충이 지금 실행 중입니다. 잠시 뒤 결과를 확인하세요.',
  },
  /*
   * 자동 보충 켜고 끄기 — 생산 창고마다(사용자 결정 2026-12-10 · 서버 선행 계약). 켤 때 오늘 시각이 이미 지났으면 두 가지
   * 중 고른다(지금 한 번 실행하고 내일부터 · 내일부터). 서버 비상 스위치(REPLENISHMENT_ENABLED)가 꺼져 있으면 알린다.
   */
  auto: {
    label: '자동 보충',
    on: '켜짐',
    off: '꺼짐',
    fromTomorrow: '내일부터',
    serverOff: '서버에서 꺼짐',
    serverOffBanner:
      '이 서버는 자동 보충이 꺼져 있어 켜 둔 창고도 정해진 시각에 실행하지 않습니다. 서버 관리자에게 알려 주세요. [지금 실행]은 됩니다.',
    switchLabel: (name: string): string => `${name} 자동 보충`,
    changed: (when: string, name: string | null): string =>
      name === null ? when : `${when} ${name}`,
    onTitle: (name: string): string => `${name} 자동 보충 켜기`,
    onLead: (time: string): string => `켜면 매일 ${time}에 자동 보충을 실행합니다.`,
    onToday: (time: string): string => `오늘은 ${time}에 처음 실행합니다.`,
    onPassed: (time: string): string =>
      `오늘 실행 시각(${time})이 이미 지나, 언제부터 실행할지 고릅니다.`,
    startLabel: '실행 시작',
    startNow: (time: string): string => `지금 한 번 실행하고 내일부터 ${time}에 실행`,
    startNowNote: '켜면서 바로 실행합니다. 모자란 품목을 자재 창고에 요청합니다.',
    startTomorrow: (time: string): string => `내일 ${time}부터 실행`,
    startTomorrowNote: '오늘은 실행하지 않습니다. 필요하면 [지금 실행]을 누릅니다.',
    offTitle: (name: string): string => `${name} 자동 보충 끄기`,
    offLead: (time: string): string =>
      `끄면 정해진 시각(${time})에 실행하지 않습니다. [지금 실행]은 그대로 쓸 수 있습니다.`,
    offNote:
      '이미 만든 보충 요청은 그대로 진행됩니다. 필요하면 「자재 창고 출고」 탭에서 취소합니다.',
    cancel: '취소',
    confirmOn: '켜기',
    confirmOff: '끄기',
    toastOn: '자동 보충을 켰습니다.',
    toastOnTomorrow: '자동 보충을 켰습니다. 내일부터 실행합니다.',
    toastOff: '자동 보충을 껐습니다.',
    toastRunSkipped:
      '자동 보충을 켰습니다. 같은 창고의 실행이 돌고 있어 이번에는 실행하지 않았습니다.',
  },
  /* 실행 기록 창 위쪽 — 실행 줄과 설정 줄을 시간 역순으로(서버 선행 계약 12-10 · 서버 PR ②). */
  history: {
    title: '기록',
    listLabel: '실행 · 설정 기록',
    columns: { at: '일시', kind: '구분', content: '내용', user: '한 사람' },
    kinds: { SETTING: '설정', SCHEDULED: '정해진 시각', MANUAL: '수동' },
    autoOn: {
      TODAY: '자동 보충 켬',
      TOMORROW: '자동 보충 켬 · 내일부터',
      NOW: '자동 보충 켬 · 지금 실행',
    },
    autoOff: '자동 보충 끔',
    runTime: (after: string | null): string =>
      after === null ? '실행 시각을 공장 기본으로 바꿈' : `실행 시각 ${after}으로 바꿈`,
    done: (count: number): string =>
      count === 0 ? '완료 · 보충할 품목 없음' : `완료 · 요청 ${String(count)}장`,
    failed: (error: string | null): string => (error === null ? '실패' : `실패 · ${error}`),
    empty: '기록이 없습니다.',
    loadFailed: '켜고 끈 기록을 불러오지 못했습니다.',
    linesTitle: '실행별 품목 결과',
  },
  items: {
    filters: {
      label: '관리 품목 조건',
      productionWarehouse: '생산 창고',
      item: '품목',
      source: '출고 창고',
      belowOnly: '보충 필요 품목만',
    },
    add: '관리 품목 추가',
    addTarget: '관리 품목 등록',
    listLabel: '관리 품목 목록',
    columns: {
      no: 'No.',
      productionWarehouse: '생산 창고',
      itemCode: '품목코드',
      itemName: '품목명',
      point: '보충 기준 수량',
      target: '목표 재고 수량',
      uom: '단위',
      source: '출고 창고',
      available: '현재고 수량',
      planned: '출고 예정 수량',
      usable: '가용 수량',
      inProgress: '보충 진행 수량',
      status: '상태',
      action: '처리',
    },
    /* 2단 머리 묶음(사용자 지시 2026-12-08 · #472). 수량은 모두 생산 창고 기준이다. */
    groups: {
      item: '품목 정보',
      basis: '보충 기준',
      source: '출고 정보',
      stock: '생산 창고 재고 현황',
    },
    edit: '수정',
    editLabel: (itemCode: string): string => `${itemCode} 수정`,
    below: '보충 필요',
    above: '보충 불필요',
    empty: '관리 품목이 없습니다',
    emptyHint: '자동 보충을 쓰려면 [관리 품목 등록]으로 추가하세요.',
    emptyFiltered: '조건에 맞는 관리 품목이 없습니다',
  },
  arrival: {
    elapsed: (days: number): string => `${String(days)}일`,
    /*
     * 「도착 대기만」 · 상세 출고 전표 옆 ⓘ 말풍선(omf-all-around#472 · 사용자 정정 2026-12-08) — 수령은 현장 PDA 가 원칙, 관리 웹은 예외.
     * 한 문장은 한 줄로 보이게 문장 사이를 줄바꿈으로 나눈다.
     */
    pdaNote:
      '수령은 현장 PDA에서 처리합니다.\nPDA 사용이 불가한 경우에만 관리 웹에서 수령해주세요.',
    footNote: '출고 때 재고는 이미 생산 창고에 들어왔습니다.\n수령은 도착을 기록합니다.',
  },
  receiveDialog: {
    /** 창 제목 — 출고번호는 옆에 흐리게 따로 둔다(시안 2026-12-08). */
    title: '자재 수령',
    linesLabel: '수령 줄',
    columns: {
      itemCode: '품목코드',
      itemName: '품목명',
      lot: 'LOT',
      issued: '출고 수량',
      received: '수령 수량',
      reason: '차이 사유',
    },
    receivedLabel: (item: string): string => `${item} 수령 수량`,
    reasonLabel: (item: string): string => `${item} 차이 사유`,
    reasonPlaceholder: '사유를 선택하세요',
    receivedPlaceholder: '수량을 입력하세요',
    /** 관리웹 수령은 예외(omf-all-around#472). */
    exceptionTitle: '관리 웹 수령 안내',
    exceptionWarning:
      'PDA를 사용할 수 없는 경우에만 수령 처리할 수 있습니다. 실제 수령한 수량을 입력하세요.',
    exceptionConfirm: 'PDA 사용이 불가하여 관리 웹에서 수령합니다.',
    exceptionRequired: '관리 웹에서 수령하려면 확인 칸을 체크하세요.',
    qtyInvalid: (item: string, issued: string): string =>
      `${item}: 수령 수량은 0 이상, 출고 수량 ${issued} 이하로 넣으세요.`,
    reasonRequired: (item: string): string => `${item}: 수령 수량이 다르면 차이 사유를 선택하세요.`,
    shortage: (qty: string): string => `${qty} 부족`,
    diffNoticeTitle: '수량 차이 처리 안내',
    diffNotice:
      '수량 차이는 수령 이력에 기록되며, 재고 수량에는 반영되지 않습니다. 재고 조정을 통해 차이를 반영해주세요.',
    cancel: '취소',
    submit: '수령 확정',
    already: '이 출고는 그사이 이미 받았습니다. 목록을 다시 불러옵니다.',
  },
  receiveToast: {
    received: (no: string): string => `${no} 을 받았습니다.`,
    putaway: (no: string, count: number): string =>
      `${no} 을 받았습니다. 적치 지시 ${String(count)}건이 생겼습니다(모바일 적치).`,
  },
  runs: {
    title: '자동 보충 실행',
    listLabel: '자동 보충 실행 표',
    columns: {
      warehouse: '생산 창고',
      runTime: '실행 시각',
      lastRun: '마지막 실행',
      result: '결과',
      action: '기록',
    },
    never: '실행 전',
    failed: '실패',
    created: (count: number): string => (count > 0 ? `요청 ${String(count)}장` : '요청 없음'),
    skipped: (count: number, detail: string): string => `건너뜀 ${String(count)}(${detail})`,
    skippedPart: (name: string, count: number): string => `${name} ${String(count)}`,
    /* 관리 품목도, 3근무일 안 W/O 출고 예정 품목도 없을 때(서버 #1315). */
    noItems: '대상 품목 없음',
    allAbove: '보충할 품목 없음',
    showLog: '기록 보기',
    showLogLabel: (name: string): string => `${name} 실행 기록 보기`,
    loadFailed: '실행 기록을 불러오지 못했습니다.',
  },
  runLog: {
    title: (name: string): string => `실행 기록 · ${name}`,
    empty: '최근 실행 기록이 없습니다.',
    head: (when: string, status: string): string => `${when} ${status}`,
    statusDone: '완료',
    statusFailed: '실패',
    checked: (checked: number, below: number): string =>
      `대상 품목 ${String(checked)} 중 보충 필요 ${String(below)}`,
    failedText: (error: string): string => `실행 중 오류: ${error}`,
    noRerun: '정해진 시각 실행은 오늘 다시 돌지 않습니다. 필요하면 [지금 실행]을 누르세요.',
    widthGrip: '실행 기록 창 폭 조절',
    manualShort: '수동',
    manual: (name: string | null): string => (name === null ? '수동 실행' : `수동 실행 · ${name}`),
    scheduled: '정해진 시각',
    linesLabel: (when: string): string => `${when} 실행 결과`,
    columns: {
      itemCode: '품목코드',
      itemName: '품목명',
      result: '결과',
      usable: '가용 수량',
      requested: '요청',
      shortage: '부족',
      requestNo: '요청번호',
      /* 왜 본 품목인가(서버 `basisCode`) · 3근무일 안 W/O 가 이 생산 창고에서 가져갈 양(`demandQty`). */
      basis: '구분',
      demand: 'W/O 출고 예정',
    },
    basis: {
      MANAGED: '관리 품목',
      DEMAND: 'W/O',
      BOTH: '관리 품목 · W/O',
    },
    results: {
      CREATED: '요청함',
      SHORTAGE: '일부만 요청(자재 창고 부족)',
      IN_PROGRESS: '진행 중 요청 있음',
      NO_SOURCE_STOCK: '자재 창고 재고 없음',
      SOURCE_INACTIVE: '출고 창고 사용 안 함',
    },
    close: '닫기',
  },
  itemDialog: {
    addTitle: '관리 품목 등록',
    editTitle: '관리 품목 수정',
    productionWarehouse: '생산 창고',
    item: '품목',
    itemCode: '품목코드',
    itemName: '품목명',
    point: '보충 기준 수량',
    target: '목표 재고 수량',
    source: '출고 창고',
    /** 칸 안 흐린 안내(사용자 지시 2026-11-26 「흐린 문구 추가」). 고르는 칸은 이 화면의 「… 고르기」를 따른다. */
    productionWarehousePlaceholder: '생산 창고를 선택하세요',
    pointPlaceholder: '보충 기준 수량을 입력하세요',
    targetPlaceholder: '목표 재고 수량을 입력하세요',
    help: '생산 창고 가용 수량(현재고 수량 − 출고 예정 수량)이 보충 기준 수량보다 작아지면, 실행 시각에 「목표 재고 수량 − 가용 수량」을 요청합니다.',
    required: '빈 칸을 채우세요',
    delete: '삭제',
    cancel: '취소',
    save: '저장',
    deleteTitle: '관리 품목을 지웁니다',
    deleteBody: (item: string, inProgress: boolean): string =>
      inProgress
        ? `${item} 을 관리 품목에서 뺍니다. 진행 중인 창고 보충 요청은 그대로 진행됩니다.`
        : `${item} 을 관리 품목에서 뺍니다. 자동 보충에서 빠집니다.`,
    deleteConfirm: '삭제',
  },
};
