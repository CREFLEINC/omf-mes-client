const finalOf = (word: string): number => {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  if (code >= 0 && code <= 11171) return code % 28;
  return /[013678LMNRlmnr]/.test(last) ? (/[178lLrR]/.test(last) ? 8 : 1) : 0;
};
const withTopic = (word: string): string => `${word}${finalOf(word) === 0 ? '는' : '은'}`;
const withTo = (word: string): string =>
  `${word}${finalOf(word) === 0 || finalOf(word) === 8 ? '로' : '으로'}`;

export const workOrderClose = {
  title: 'W/O 마감',
  breadcrumbRoot: '생산 관리',
  menuPath: '생산 관리 › W/O 마감',
  detailSummary: {
    pane: '작업지시 마감 상세 요약',
    closedPane: '마감된 작업지시 상세',
    cancelledPane: '취소된 작업지시 상세',
    loading: '작업지시 마감 상세를 불러오는 중입니다.',
    selection: {
      title: '마감할 MES W/O를 선택해 주세요.',
      description: '목록에서 MES W/O를 선택하면 마감 내용이 표시됩니다.',
      closedTitle: 'MES W/O를 선택해 주세요.',
      closedDescription: '목록에서 MES W/O를 선택하면 마감 결과와 자재 정산 내용이 표시됩니다.',
    },
    fields: {
      workOrderNo: 'MES W/O 번호',
      statusCode: '상태',
      itemCode: '품목코드',
      itemName: '품목명',
      productionOrder: 'ERP W/O',
      productionLine: '생산라인',
      plannedPeriod: '계획 기간',
      orderQty: '지시 수량',
      goodQty: '양품',
      defectQty: '불량',
      holdQty: '보류',
      scrapQty: '스크랩',
      reworkQty: '재작업',
      achievementRate: '달성률',
      varianceQty: '차이 수량',
      shortfallQty: '미달 수량',
      overageQty: '초과 수량',
      judgment: '판정',
      voidedLots: '폐번될 선발행 LOT',
      progress: '생산 실적',
    },
    judgments: { UNDER: '미달', NORMAL: '정상', OVER: '초과' },
    values: { notConfirmed: '미확정', unitNotConfirmed: '단위 미확정', blank: '' },
    units: { percent: '%', count: '건' },
  },
  candidateList: {
    pane: '마감 후보 작업지시 목록',
    mixedPane: '작업지시 목록',
    fields: {
      workOrderNo: 'MES W/O 번호',
      plannedStart: '계획 시작',
      item: '품목',
      itemCode: '품목코드',
      itemName: '품목명',
      status: '상태',
      quantity: '지시 수량',
      goodQty: '양품',
      achievementRate: '달성률',
      judgment: '판정',
      autoSettle: '자동 정산',
    },
    actions: { select: (workOrderNo: string): string => `${workOrderNo} 선택` },
    finalizeChips: { finalized: '정산 완료', notFinalized: '정산 전' },
    consumptionChips: {
      ISSUE_CANCEL_PENDING: '출고 취소 대기',
      CONSUMPTION_MISMATCH: '소모 불일치',
      INPUT_UNCONFIRMED: '투입 미확인',
      RETURN_NOT_RECEIVED: '반납 미수령',
      WIP_INPUT_SHORTAGE: '반제품 투입 부족',
    },
    values: { missingItem: '품목명 없음', unknown: '' },
    loading: '마감 후보 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '마감 후보 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 조회해 주세요.',
      beyondTitle: '현재 쪽에 마감 후보 작업지시가 없습니다.',
      beyondDescription: '첫 쪽이나 이전 쪽으로 이동해 주세요.',
    },
  },
  batch: {
    checkAll: '이 쪽 전체 선택',
    check: (workOrderNo: string): string => `${workOrderNo} 체크`,
    checkedCount: (count: number): string => `${String(count)}건 선택`,
    pane: (count: number): string => `선택한 작업지시 ${String(count)}건`,
    columns: { workOrderNo: 'MES W/O 번호', judgment: '판정', needs: '필요한 입력', state: '확인' },
    needs: { NORMAL: '없음', UNDER: '변동 사유, 잔량 처리', OVER: '변동 사유' },
    clear: '선택 해제',
    close: (count: number): string => `${String(count)}건 마감`,
    dialogTitle: (count: number): string => `작업지시 ${String(count)}건 마감`,
    question: '선택한 작업지시를 마감할까요?',
    commonInput: (under: number, over: number): string =>
      under > 0 && over > 0
        ? `미달 ${String(under)}건, 초과 ${String(over)}건에 함께 적용`
        : under > 0
          ? `미달 ${String(under)}건에 함께 적용`
          : `초과 ${String(over)}건에 함께 적용`,
    remainderNote: '미달 작업지시에만 적용',
    states: {
      checking: '확인 중',
      ready: '마감 가능',
      working: '작업 중이라 제외',
      unknown: '확인하지 못해 제외',
    },
    excluded: (count: number): string =>
      `${String(count)}건은 작업 중이거나 확인하지 못해 이번 마감에서 제외됩니다.`,
    nothing: '마감할 수 있는 작업지시가 없습니다.',
    cancel: '취소',
    running: (done: number, total: number): string => `마감 중 (${String(done)}/${String(total)})`,
    resultTitle: '마감 결과',
    resultDone: '마감 완료',
    resultFailed: '마감 실패',
    count: (count: number): string => `${String(count)}건`,
    resultColumns: { workOrderNo: 'MES W/O 번호', result: '결과' },
    done: '마감했습니다.',
    failed: {
      conflict: '다른 사용자가 먼저 수정해 마감하지 못했습니다.',
      judgmentChanged: '판정이 변경되어 마감하지 못했습니다. 상세 화면에서 마감해 주세요.',
      network: '서버에 연결하지 못해 마감하지 못했습니다.',
      other: '마감하지 못했습니다.',
    },
    failedNote: '마감하지 못한 작업지시는 목록에서 선택된 상태로 유지됩니다.',
    ok: '확인',
  },
  closedCandidateList: {
    pane: '마감된 작업지시 목록',
    loading: '마감된 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '마감된 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 조회해 주세요.',
      beyondTitle: '현재 쪽에 마감된 작업지시가 없습니다.',
      beyondDescription: '첫 쪽이나 이전 쪽으로 이동해 주세요.',
    },
  },
  notFinalizedCandidateList: {
    pane: '자재 정산 전 작업지시 목록',
    loading: '자재 정산 전 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '자재 정산 전 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 조회해 주세요.',
      beyondTitle: '현재 쪽에 자재 정산 전 작업지시가 없습니다.',
      beyondDescription: '첫 쪽이나 이전 쪽으로 이동해 주세요.',
    },
  },
  consumptionMismatchCandidateList: {
    pane: '정산 대기 (소모 불일치) 작업지시 목록',
    loading: '소모 불일치 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '소모 불일치 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 조회해 주세요.',
      beyondTitle: '현재 쪽에 소모 불일치 작업지시가 없습니다.',
      beyondDescription: '첫 쪽이나 이전 쪽으로 이동해 주세요.',
    },
  },
  candidateReferences: {
    item: {
      loading: '품목명을 확인하는 중입니다.',
      unknown: '품목명을 확인할 수 없습니다.',
      failed: '품목명을 불러오지 못했습니다.',
    },
    uom: {
      loading: '단위를 확인하는 중입니다.',
      unknown: '단위를 확인할 수 없습니다.',
      failed: '단위를 불러오지 못했습니다.',
      truncated: '단위 목록을 일부만 불러와 단위를 확인할 수 없습니다.',
    },
  },
  filter: {
    pane: '마감 후보 조회 조건',
    productionOrder: 'ERP W/O',
    itemQ: '품목코드',
    itemQPlaceholder: '품목코드를 입력하세요',
    plannedStartFrom: '계획 시작일(부터)',
    plannedStartTo: '계획 시작일(까지)',
    status: '마감 상태',
    judgment: '판정',
    settlement: '자재 정산',
    autoSettle: '자동 정산',
    notFinalized: '자재 정산 전',
    consumptionMismatch: '정산 대기 (소모 불일치)',
    all: '전체',
    search: '조회',
    reset: '초기화',
    chipJudgment: (value: string): string => `판정: ${value}`,
    chipSettlement: (value: string): string => `자재 정산: ${value}`,
    chipAutoSettle: (value: string): string => `자동 정산: ${value}`,
    statusRequired: '마감 상태를 선택해 주세요.',
    dateRange: '계획 시작일은 종료일보다 늦을 수 없습니다.',
    statusLookupLoading: '마감 상태 목록을 불러오는 중입니다.',
    statusLookupFailed: '마감 상태 목록을 불러오지 못했습니다.',
    statusLookupEmpty: '사용 가능한 마감 상태가 없습니다.',
    statusLookupTruncated: '마감 상태 목록을 일부만 불러와 조회할 수 없습니다.',
    inProgressStatusMissing:
      '진행 상태를 확인할 수 없어 조회할 수 없습니다. 새로고침해도 같으면 시스템 관리자에게 문의해 주세요.',
  },
  confirm: {
    title: '작업지시 마감',
    question: '작업지시를 마감하시겠습니까?',
    workOrderNo: '작업지시 번호',
    irreversible:
      '마감 후에는 작업지시 마감을 취소할 수 없고 실적을 추가하거나 수량을 정정할 수도 없습니다. 수량 정정은 마감 전에 POP 생산 작업 화면에서 해 주세요.',
    erp: {
      queued: '마감하면 생산실적이 ERP 송신 대기 상태로 등록됩니다.',
      menu: 'ERP 연동 현황·이력',
    },
    fields: {
      judgment: '판정',
      remainder: '잔량 처리',
      reason: '변동 사유',
      remarks: '소멸 사유(비고)',
    },
    voidedSlots: (count: number): string =>
      `실적이 없는 선발행 LOT ${String(count)}건은 마감과 함께 폐번됩니다.`,
    openLots: (count: number, lotNos: string): string =>
      `마감되지 않은 LOT ${String(count)}건(${lotNos})은 미마감 상태로 유지됩니다.`,
    openLotsHeading: (count: number): string => `미마감 LOT ${String(count)}건`,
    openLotsNote: '작업지시를 마감해도 아래 LOT는 미마감 상태로 유지됩니다.',
    openLotsChecking: '진행 중인 LOT 을 확인하는 중입니다. 확인이 완료되면 마감할 수 있습니다.',
    openLotsUnknown:
      '진행 중인 LOT 을 확인하지 못했습니다. 마감해도 진행 중인 LOT 은 그대로 유지됩니다.',
    uncheckedLots: (count: number): string =>
      `확인하지 못한 미완료 LOT ${String(count)}건이 더 있습니다. 마감해도 해당 LOT 은 그대로 유지됩니다.`,
    cancel: '취소',
    confirm: '작업지시 마감',
  },
  closeSuccess: (workOrderNo: string, menuPath: string): string =>
    `${workOrderNo} 마감을 완료했습니다. ERP 송신 결과는 ${menuPath}에서 확인해 주세요.`,
  readState: {
    progressUnavailable:
      '생산 실적 판정을 불러오지 못해 마감할 수 없습니다. 다시 시도해 주세요. 계속 실패하면 시스템 관리자에게 문의해 주세요.',
    openSessionFailed:
      '종료되지 않은 작업 세션이 있는지 확인하지 못해 마감할 수 없습니다. 다시 시도해 주세요. 계속 실패하면 시스템 관리자에게 문의해 주세요.',
    reasonFailed:
      '변동 사유 목록을 불러오지 못해 마감할 수 없습니다. 다시 시도해 주세요. 계속 실패하면 시스템 관리자에게 문의해 주세요.',
    reasonTruncated:
      '변동 사유 목록을 일부만 불러와 선택할 수 없습니다. 시스템 관리자에게 사유 목록 확인을 요청해 주세요.',
  },
  status: {
    pane: '작업지시 마감 입력 상태',
    sessions: {
      label: '종료되지 않은 작업 세션',
      terminal: '단말',
      worker: '작업자',
      startedAt: '시작',
      state: '상태',
      RUNNING: '진행',
      STOPPED: '중단',
      unknown: '확인할 수 없음',
      workerValue: (name: string, workerNo: string): string => `${name}(${workerNo})`,
      action: (holdScreen: string): string =>
        `해당 단말의 POP ${holdScreen} 화면에서 작업을 종료한 뒤 다시 확인해 주세요. 해당 단말에서 종료할 수 없으면 강제 종료해 주세요.`,
      actions: '조치',
      forceEnd: '강제 종료',
      forceEndFor: (terminal: string): string => `${terminal} 세션 강제 종료`,
      recheck: '다시 확인',
    },
    loading: '마감 조건을 확인하는 중입니다.',
    notClosable:
      '이 작업지시는 지금 상태에서 마감할 수 없습니다. 진행, 중단, 완료 상태인 작업지시만 마감할 수 있습니다.',
  },
  todo: {
    pane: '마감 전 할 일',
    remaining: (count: number): string => `미완료 ${String(count)}건`,
    allDone: '모두 완료',
    done: '완료',
    pending: '미완료',
    session: {
      title: '작업 세션 종료',
      none: '종료되지 않은 작업 세션 없음',
      unlisted: '종료되지 않은 작업 세션이 있습니다.',
      startedAt: (at: string): string => `${at} 시작`,
    },
  },
  actionBar: {
    ready: '마감할 수 있습니다',
    checking: '마감 조건을 확인하는 중입니다',
  },
  input: {
    remainder: {
      legend: '잔량 처리',
      CARRY_OVER: '이월',
      WRITE_OFF: '소멸',
      carryOverNote: (menuPath: string): string =>
        `이월 MES W/O는 자동으로 생성되지 않습니다. ${menuPath}에서 새로 편성해 주세요.`,
    },
    reason: {
      label: '변동 사유',
      placeholder: '사유를 선택해 주세요.',
      empty:
        '선택할 수 있는 변동 사유가 없어 마감할 수 없습니다. 시스템 관리자에게 사유 등록을 요청해 주세요.',
      prefilled: 'LOT 마감 때 선택한 사유입니다. 변경할 수 있습니다.',
      suggested: '수량과 날짜로 고른 사유입니다. 변경할 수 있습니다.',
    },
    remarks: {
      label: '소멸 사유(비고)',
      placeholder: '잔량 소멸 사유를 입력하세요',
      help: '소멸 처리는 별도 전표를 생성하지 않습니다. 입력한 사유는 마감 비고로 저장됩니다.',
    },
  },
  /** 관리웹에서 열린 세션을 닫는 주의 창 — 그 단말에 무엇이 일어나는지 누르기 전에 알린다. */
  forceEnd: {
    title: '작업 세션을 강제 종료할까요?',
    effectBefore: '작업 세션은 즉시 종료됩니다. 작업을 이어가려면 해당 단말에서 ',
    effectAction: '작업 시작',
    effectAfter: '을 다시 눌러야 합니다.',
    effectKept: '입력한 실적과 자재 투입 내역은 전송 전 내역까지 보존됩니다.',
    notify: '종료 전에 해당 단말의 작업자에게 알려 주세요.',
    startedAt: '시작 일시',
    RUNNING: '진행 중',
    reason: '강제 종료 사유',
    reasonPlaceholder: '종료 사유를 입력해 주세요',
    reasonHelp: '처리자와 종료 사유가 이력에 남습니다.',
    reasonRequired: '강제 종료 사유를 입력해 주세요.',
    reasonTooLong: (max: number): string =>
      `강제 종료 사유는 ${String(max)}자 이하로 입력해 주세요.`,
    cancel: '취소',
    confirm: '강제 종료',
    done: (terminal: string): string => `${terminal} 단말의 작업 세션을 강제 종료했습니다.`,
    alreadyEnded: (terminal: string): string =>
      `${terminal} 단말의 작업 세션은 이미 종료되었습니다. 마감 조건을 다시 확인했습니다.`,
  },
  dailyResults: {
    pane: '일자별 실적',
    loading: '일자별 실적을 불러오는 중입니다.',
    lead: '이 MES W/O의 실적을 작업일, 교대별로 집계했습니다. 작업일은 교대 시작일 기준이고, 수량은 정정을 반영한 값입니다.',
    loadFailedTitle: '일자별 실적을 불러오지 못했습니다',
    loadFailed: '마감 입력은 계속할 수 있습니다. 다시 시도해 주세요.',
    refetchFailed:
      '일자별 실적을 새로 불러오지 못해 이전 조회 결과를 표시하고 있습니다. 다시 시도해 주세요.',
    workDateHint:
      '교대 시작일 기준입니다. 자정을 넘긴 교대의 새벽 실적은 전날 실적으로 집계됩니다.',
    workDateHintLabel: '작업일 기준 안내',
    fields: {
      workDate: '작업일',
      shift: '교대',
      goodQty: '양품',
      defectQty: '불량',
      holdQty: '보류',
      scrapQty: '스크랩',
      reworkQty: '재작업',
      resultCount: '건수',
      corrected: '정정',
    },
    values: {
      total: '합계',
      orderQty: '지시 수량',
      unit: '단위',
      shiftCount: (count: number): string => `교대 ${String(count)}개`,
      corrected: (count: number): string => `${String(count)}건`,
      correctedPrefix: '정정된 실적',
    },
    actions: {
      expand: (workDate: string): string => `${workDate} 교대별 펼치기`,
      collapse: (workDate: string): string => `${workDate} 교대별 접기`,
    },
    empty: '등록된 생산 실적이 없습니다.',
  },
  closeResult: {
    pane: '마감 결과',
    loading: '마감 결과를 불러오는 중입니다.',
    loadFailed: '마감 결과를 불러오지 못했습니다. 다시 시도해 주세요.',
    fields: {
      closedAt: '마감 일시',
      closedBy: '마감자',
      closedByNo: '사번',
      closedVia: '마감 경로',
      judgment: '판정',
      disposition: '잔량 처리',
      reason: '변동 사유',
      voidedLots: '폐번된 LOT',
    },
    values: {
      none: '없음',
      unknown: '확인할 수 없음',
      pop: 'POP',
      web: '관리웹',
    },
  },
  autoSettle: {
    reasons: {
      ISSUE_CANCEL_PENDING: '출고 취소 대기',
      CONSUMPTION_SURPLUS: '자재 잔량',
      CONSUMPTION_SHORTAGE: '자재 부족',
      UOM_UNCONVERTIBLE: '단위 환산 불가',
      INPUT_UNCONFIRMED: '투입 미확인',
      RETURN_NOT_RECEIVED: '반납 미수령',
      WIP_INPUT_SHORTAGE: '반제품 투입 부족',
      OPEN_SESSION: '작업 미종료',
    },
    filterStates: {
      BLOCKED: '정산 불가 전체',
      ERROR: '정산 오류',
      SCHEDULED: '정산 예정',
      NEXT_RUN: '다음 자정 정산',
      OFF: '자동 정산 사용 안 함',
    },
    filterReason: (reason: string): string => `정산 불가: ${reason}`,
    itemCount: (label: string, count: number): string => `${label} ${String(count)}품목`,
    andMore: (text: string, count: number): string => `${text} 외 ${String(count)}건`,
    lotCount: (label: string, count: number): string => `${label} LOT ${String(count)}건`,
    dueOn: (date: string): string => `${date} 예정`,
    nextRun: '다음 자정 예정',
    error: '정산 오류',
    off: '사용 안 함',
    lastBlocked: (at: string, reasons: string): string =>
      `최근 자동 정산(${at})에서 제외되었습니다. 사유: ${reasons}`,
    lastLocked: (at: string): string =>
      `최근 자동 정산(${at})에서 제외되었습니다. 사유: 다른 작업에서 처리 중`,
    lastError: (at: string, message: string): string =>
      message === ''
        ? `최근 자동 정산(${at})에서 오류가 발생했습니다.`
        : `최근 자동 정산(${at})에서 오류가 발생했습니다. ${message}`,
  },
  finalClose: {
    pane: '자재 정산',
    loading: '자재 정산 미리보기를 불러오는 중입니다.',
    loadFailed: '자재 정산 미리보기를 불러오지 못했습니다. 다시 시도해 주세요.',
    chips: {
      notFinalized: '자재 정산 전',
      finalized: '정산 완료',
      notReconciled: '대조 안 함',
      scanProcess: '자재 투입 스캔 공정',
    },
    lead: '자재 정산을 하면 자재 LOT 과 생산 LOT 이 연결되고, 이 작업지시는 더 이상 수정할 수 없습니다.',
    columns: {
      itemCode: '자재코드',
      itemName: '자재명',
      unit: '단위',
      expected: '표준 소모',
      issued: '출고',
      transferredIn: '이관 받음',
      transferredOut: '이관 보냄',
      returned: '반납',
      scrapped: '폐기',
      filled: '채움',
      actual: '실제 소모',
      diff: '차이',
    },
    lotColumns: {
      lot: '자재 LOT',
      issued: '출고',
      transferredIn: '이관 받음',
      transferredOut: '이관 보냄',
      fieldReturn: '현장 반납',
      warehouseReturn: '창고 반납',
      scrapped: '폐기',
      remaining: '잔량',
      input: '투입',
      actions: '처리',
    },
    judgements: {
      MATCH: '일치',
      SURPLUS: (qty: string): string => `잔량 ${qty}`,
      SHORTAGE: (qty: string): string => `부족 ${qty}`,
      SHORTAGE_WITHIN_TOLERANCE: (qty: string): string => `허용 범위 내 부족 ${qty}`,
      UOM_UNCONVERTIBLE: '환산 불가',
      NOT_RECONCILED: '반제품 · 대조 안 함 (자재 투입 스캔 기준)', // ui-check-ignore: C-13 승인 시안 문구(020 mockups ② · 018 시안 ② 이름 바꿈)
    },
    inputStates: { SCANNED: '스캔', CONFIRMED: '관리자 확인', FILLED: '채움', NONE: '미확인' },
    toggle: {
      expand: (item: string): string => `${item} 자재 LOT 펼치기`,
      collapse: (item: string): string => `${item} 자재 LOT 접기`,
    },
    methods: { INPUT: '투입 스캔 순서', ISSUE: '출고 순서' },
    values: {
      qty: (qty: string, uom: string): string => `${qty} ${uom}`,
    },
    reconcileBlockers: {
      issueCancelTitle: '취소를 기다리는 출고가 있습니다',
      issueCancelDetail: (lotNos: string): string =>
        lotNos === ''
          ? '물류 전표 조회·취소에서 출고 취소를 실행하거나 취소 요청을 회수한 뒤 자재 정산을 해 주세요.' // ui-check-ignore: C-13 메뉴 이름 「물류 전표 조회·취소」 그대로
          : `물류 전표 조회·취소에서 출고 취소를 실행하거나 취소 요청을 회수한 뒤 자재 정산을 해 주세요. (${lotNos})`, // ui-check-ignore: C-13 메뉴 이름 「물류 전표 조회·취소」 그대로
      mismatchTitle: '자재 수량이 실적과 맞지 않습니다',
      mismatchDetail:
        '남은 자재는 창고 반납 입고, 현장 반납 또는 사용 후 폐기로, 부족한 자재는 채움으로 수량을 맞춰 주세요.',
      unconvertible: (item: string): string =>
        `품목 ${item}의 BOM 단위를 재고 단위로 환산할 수 없습니다. 품목 단위 환산을 먼저 등록해 주세요.`,
      returnTitle: '창고에서 아직 받지 않은 반납이 있습니다',
      returnDetail: (lotNos: string): string =>
        lotNos === ''
          ? '창고에서 반납 입고를 하거나 현장 반납 기록을 취소해 주세요.'
          : `창고에서 반납 입고를 하거나 현장 반납 기록을 취소해 주세요. (${lotNos})`,
      inputTitle: '투입 미확인 자재 LOT 이 있습니다',
      inputDetail: (lotNos: string): string =>
        lotNos === ''
          ? '사용하지 않은 LOT 은 반납하거나 폐기하고, 사용한 LOT 은 투입 확인해 주세요.' // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
          : `사용하지 않은 LOT 은 반납하거나 폐기하고, 사용한 LOT 은 투입 확인해 주세요. (${lotNos})`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
    },
    cancelled: {
      nothing: '정산할 자재가 없습니다.',
      leftoverTitle: '취소된 작업지시에 남은 자재가 있습니다',
      leftoverDetail:
        '출고된 자재를 창고 반납 입고, 현장 반납 또는 사용 후 폐기로 모두 처리해 주세요.',
      lead: '자재 정산을 하면 반납과 폐기 수량이 확정되고, 이 작업지시는 더 이상 수정할 수 없습니다. 작업지시는 취소 상태로 유지됩니다.',
    },
    notTarget: {
      legacy: '이전 방식으로 배포된 작업지시라 소모를 대조하지 않습니다.',
      tracking: '추적 시스템과 연동된 작업지시라 소모를 대조하지 않습니다.',
    },
    auto: (days: number, date: string): string =>
      `마감 후 ${String(days)}일이 지나 ${date}에 자동으로 정산됩니다.`,
    autoDateOnly: (date: string): string => `${date}에 자동으로 정산됩니다.`,
    autoBlocked: (date: string): string => `수량을 맞추지 않으면 ${date} 자동 정산에서 제외됩니다.`,
    autoBlockedReturn: (date: string): string =>
      `창고에서 반납을 받지 않으면 ${date} 자동 정산에서 제외됩니다.`,
    autoBlockedIssueCancel: (date: string): string =>
      `출고 취소가 끝나지 않으면 ${date} 자동 정산에서 제외됩니다.`,
    autoBlockedSession: (date: string): string =>
      `단말 작업을 종료하지 않으면 ${date} 자동 정산에서 제외됩니다.`,
    autoBlockedWip: (date: string): string =>
      `수량을 맞추지 않거나 반제품 투입이 부족하면 ${date} 자동 정산에서 제외됩니다.`,
    blockers: {
      openSession: (count: number): string =>
        `종료되지 않은 작업(중단 포함)이 ${String(count)}건 있어 자재 정산을 할 수 없습니다. 해당 단말에서 작업을 종료한 뒤 다시 확인해 주세요.`,
    },
    action: '자재 정산',
    noPermission: '자재 정산 권한이 없습니다. 관리자에게 권한을 요청해 주세요.',
    rowActions: {
      fieldReturn: '현장 반납',
      scrap: '사용 후 폐기',
      inputConfirm: '투입 확인',
      lotReturn: '되돌림',
      fill: (qty: string): string => `채움 ${qty}`,
      on: (action: string, target: string): string => `${target} ${action}`,
    },
    plan: {
      title: '조정안',
      note: '선택한 행을 한 번에 등록합니다. 한 행이라도 실패하면 전체가 등록되지 않습니다.',
      columns: {
        check: '선택',
        kind: '처리',
        itemCode: '자재코드',
        lot: '자재 LOT',
        qty: '수량',
        detail: '재고 · 사유', // ui-check-ignore: C-13 조정 기록 칸과 같은 모양
      },
      kinds: { FILL: '채움', INPUT_CONFIRM: '투입 확인' },
      available: (qty: string): string => `가용 ${qty}`,
      stockUnconfirmed: '재고 미확인',
      stockUnconfirmedNote: '재고 미확인 행은 재고를 차감하지 않고 기록만 남깁니다.',
      checkAll: '조정안 전체 선택',
      checkRow: (kind: string, lot: string): string => `${lot} ${kind} 선택`,
      leftoverTitle: '잔량',
      leftover: (itemCode: string, qty: string, lotCount: number): string =>
        `${itemCode} 잔량 ${qty} · 반납 입고 전 LOT ${String(lotCount)}`, // ui-check-ignore: C-13 서버 조정안 문구
      leftoverNote:
        '창고로 보낸 자재는 창고 PDA에서 반납 입고해야 정산에 반영됩니다. 창고로 보내지 않는 자재는 위 LOT 행에서 현장 반납 또는 사용 후 폐기로 처리해 주세요.',
      apply: '조정안 적용',
      applyCount: (count: number): string => `${String(count)}건`,
      applying: '적용 중',
      applied: (count: number): string => `조정안 ${String(count)}건을 등록했습니다.`,
      failed: '조정안을 적용하지 못했습니다. 다시 시도해 주세요.',
      failedRow: (row: number, kind: string, lot: string, message: string): string =>
        `${String(row)}행 ${lot} ${kind}: ${message}`,
    },
    records: {
      title: '조정 기록',
      count: (count: number): string => `${String(count)}건`,
      loading: '조정 기록을 불러오는 중입니다.',
      loadFailed: '조정 기록을 불러오지 못했습니다.',
      columns: {
        kind: '종류',
        lot: '자재 LOT',
        qty: '수량',
        detail: '사유 · 재고', // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
        created: '등록',
        actions: '처리',
      },
      kinds: {
        FIELD_RETURN: '현장 반납',
        SCRAP: '사용 후 폐기',
        FILL: '채움',
        INPUT_CONFIRM: '투입 확인',
        PRODUCTION_LOT_RETURN: '생산 LOT 되돌림',
        TRANSFER: '이관',
      },
      kindReceived: '이관 받음',
      transferTo: (workOrderNo: string): string => `받은 작업지시 ${workOrderNo}`,
      transferFrom: (workOrderNo: string): string => `보낸 작업지시 ${workOrderNo}`,
      empty: '등록된 기록이 없습니다.',
      cancelled: '취소됨',
      stockPosted: '재고 차감',
      stockPostedAt: (location: string): string => `재고 차감 · ${location}`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
      stockUnconfirmed: '재고 미확인',
      pop: (terminal: string, worker: string): string =>
        worker === '' ? `POP ${terminal}` : `POP ${terminal} · ${worker}`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
      withReason: (reason: string, detail: string): string => `${reason} · ${detail}`, // ui-check-ignore: C-13 기존 조정 기록 칸과 같은 모양
      createdBy: (at: string, by: string): string => (by === '' ? at : `${at} · ${by}`), // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
      cancel: '취소',
      cancelOf: (kind: string, lot: string): string => `${lot} ${kind} 기록 취소`,
    },
    adjust: {
      workOrder: '작업지시',
      material: '자재',
      lot: '자재 LOT',
      process: '공정',
      remark: '비고',
      reason: '사유',
      submit: '등록',
      cancel: '취소',
      materialValue: (code: string, name: string): string => `${code} ${name}`,
      qtyRequired: '0보다 큰 수량을 입력해 주세요.',
      reasonRequired: '사유를 입력해 주세요',
      reasonTooLong: '사유는 500자까지 입력할 수 있습니다.',
      over: (qty: string): string =>
        `이 W/O 로 나간 양보다 많이 반납·폐기할 수 없습니다 (가능 ${qty})`, // ui-check-ignore: C-13 계약 §3 서버 문구와 같은 글
      failed: '등록하지 못했습니다. 다시 시도해 주세요.',
      availableValue: (qty: string, issued: string, returned: string, scrapped: string): string =>
        `${qty} (출고 ${issued} − 반납 ${returned} − 폐기 ${scrapped})`,
      fieldReturn: {
        title: '현장 반납 등록',
        available: '반납 가능 수량',
        qty: (uom: string): string => `반납 수량 (${uom})`,
        hint: '재고는 변경되지 않고, 이 작업지시 소모 계산에서만 반납으로 처리됩니다. 자재를 창고로 보내면 창고에서 반납 입고합니다.',
      },
      scrap: {
        title: '사용 후 폐기 등록',
        available: '폐기 가능 수량',
        qty: (uom: string): string => `폐기 수량 (${uom})`,
        reasonHint: '500자까지 입력할 수 있습니다. 예: 공정 중 오염, 시험 가공 사용',
        ledgerNote: '재고 수불에는 반영되지 않습니다. 재고는 출고 때 이미 차감되었습니다.',
      },
      fill: {
        title: '채움 등록',
        materialValue: (code: string, name: string, shortage: string): string =>
          `${code} ${name} · 부족 ${shortage}`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ③)
        lotPlaceholder: '자재 LOT 번호를 스캔하거나 입력해 주세요',
        lotHint: '같은 품목의 자재 LOT 만 입력할 수 있습니다.',
        lotFind: 'LOT 확인',
        stockLots: '같은 품목 재고 LOT',
        noStockLots: '사용 가능한 같은 품목 재고 LOT 이 없습니다.',
        lotNotFound: '해당 번호의 LOT 이 없습니다.',
        lotLookupFailed: 'LOT 을 확인하지 못했습니다. 다시 시도해 주세요.',
        lotRequired: '자재 LOT 을 확인해 주세요.',
        balance: '차감 창고',
        balanceAvailable: (qty: string): string => `가용 ${qty}`,
        balanceHint: '선택하지 않으면 생산 창고 재고부터 차감합니다.',
        balanceUnknown: '창고 미확인',
        noBalance: '이 LOT 의 재고가 없습니다. 등록할 때 재고 확인 창이 한 번 더 표시됩니다.',
        qty: (uom: string): string => `채움 수량 (${uom})`,
        qtyHint: (qty: string): string => `부족 수량 ${qty}까지`,
        over: (qty: string): string => `모자란 양(${qty})보다 많이 채울 수 없습니다`,
      },
      lotReturn: {
        title: '생산 LOT 되돌림 등록',
        material: '반제품',
        lot: '생산 LOT',
        available: '되돌릴 수 있는 수량',
        qty: (uom: string): string => `되돌림 수량 (${uom})`,
        over: (qty: string): string => `되돌릴 수 있는 수량을 초과했습니다 (가능 ${qty})`,
        destination: '되돌릴 창고',
        inProcess: '재공창고',
        warehouse: (name: string): string => `원래 창고 (${name})`,
        inProcessOnly: '원래 창고가 지정되지 않아 재공창고로만 되돌릴 수 있습니다.',
        hint: '되돌린 수량은 이 작업지시 소모에서 제외되고 재고로 돌아갑니다.',
        loading: '되돌릴 수 있는 수량을 불러오는 중입니다.',
        loadFailed: '되돌릴 수 있는 수량을 불러오지 못했습니다.',
      },
      inputConfirm: {
        title: '투입 확인 등록',
        processValue: '자재 투입 스캔',
        remaining: '잔량',
        remainingValue: (qty: string): string => `${qty} · 투입 스캔 없음`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ③)
        reasonHint:
          '이 LOT 을 실제로 사용했을 때만 등록해 주세요. 사용하지 않았으면 반납하거나 사용 후 폐기해 주세요. 스캔 기록과 구분해 저장되고, 재고는 변경되지 않습니다.',
      },
      stockConfirm: {
        title: '재고 확인',
        body: '실제 재고가 확인되지 않습니다. 그래도 등록하시겠습니까?',
        detail: (lot: string, available: string, qty: string): string =>
          `${lot} 가용 ${available}, 채움 ${qty}. 등록하면 재고를 차감하지 않고(가용 수량만큼도 차감하지 않음) 재고 미확인으로 기록만 남깁니다.`,
        detailUnknown: (lot: string, qty: string): string =>
          `${lot} 채움 ${qty}. 등록하면 재고를 차감하지 않고 재고 미확인으로 기록만 남깁니다.`,
        cancel: '취소',
        confirm: '등록',
      },
      cancelRecord: {
        title: (kind: string): string => `${kind} 기록을 취소할까요?`,
        fillPosted: (qty: string): string =>
          `차감한 재고 ${qty}만큼 되돌립니다. 원래 업무일로 기록됩니다.`,
        fillUnconfirmed: '재고 미확인 채움은 기록만 취소합니다.',
        keep: '취소한 기록은 삭제되지 않고 취소됨으로 표시됩니다.',
        close: '닫기',
        confirm: '기록 취소',
        failed: '기록을 취소하지 못했습니다. 다시 시도해 주세요.',
      },
      saved: (kind: string, lot: string): string => `${lot} ${kind} 기록을 등록했습니다.`,
      cancelled: (kind: string, lot: string): string => `${lot} ${kind} 기록을 취소했습니다.`,
    },
    done: {
      finalizedAt: '정산 일시',
      finalizedBy: '정산자',
      method: '정산 방식',
      linkMethod: '연결 방식',
      by: { AUTO: '자동', TRACKING: '연동', LEGACY: '이전 방식 마감' },
      byMethod: { MANUAL: '관리웹', AUTO: '자동', TRACKING: '연동', LEGACY: '이전 방식 마감' },
      unknown: '확인할 수 없음',
    },
    dialog: {
      title: (workOrderNo: string): string => `${workOrderNo} 자재 정산을 할까요?`,
      summary: (method: string, lotCount: number, productionLots: string): string =>
        `${withTo(method)} 자재 LOT ${String(lotCount)}개를 생산 LOT ${productionLots}에 연결합니다.`,
      noProductionLots: '생산 LOT 이 없어 연결할 자재 LOT 이 없습니다.',
      nothingToLink: (productionLots: string): string =>
        `생산 LOT ${productionLots}에 연결할 자재 LOT 이 없습니다.`,
      semi: (item: string): string =>
        `${withTopic(item)} 앞 공정 반제품이라 투입 스캔 기록으로 연결합니다.`,
      previewUnavailable: '미리보기를 불러오지 못해 연결할 LOT 수를 표시할 수 없습니다.',
      cancel: '취소',
      confirm: '자재 정산',
    },
    success: (workOrderNo: string): string => `${workOrderNo} 자재 정산을 완료했습니다.`,
    wipReconcile: {
      title: '반제품 대조',
      lead: '앞 공정 반제품은 실적만큼 투입되어야 합니다.',
      notReconciled: '대조 안 함',
      columns: {
        source: '앞 공정 반제품',
        produced: '실적',
        input: '반제품 투입',
        shortage: '부족',
        actions: '처리',
      },
      sourceDetail: (itemName: string, operation: string, uom: string): string =>
        `${itemName}, 공정 ${operation}, 단위 ${uom}`,
      shortage: (qty: string): string => `부족 ${qty}`,
      match: '일치',
      over: (qty: string): string => `일치 (투입 +${qty})`,
      unconvertible: '단위를 환산할 수 없는 투입이 있습니다',
      notTarget: {
        legacy:
          '이전 방식으로 배포된 작업지시라 반제품 투입을 대조하지 않습니다. 자재 정산 때 앞 공정 반제품을 생산 순서대로 연결합니다.',
        tracking:
          '추적 시스템과 연동된 작업지시라 반제품 투입을 대조하지 않습니다. 마감 보고를 받으면 자재 정산까지 자동으로 처리됩니다.',
      },
      blockerTitle: (qty: string): string => `반제품 투입 부족 ${qty}`,
      blockerDetail: (qty: string): string =>
        `반제품 투입이 실적보다 ${qty} 부족합니다. 반제품 투입 확인으로 부족분을 채운 뒤 자재 정산을 해 주세요.`,
      confirmAction: '반제품 투입 확인',
      dialog: {
        title: '반제품 투입 확인',
        workOrder: '작업지시',
        workOrderValue: (workOrderNo: string, process: string): string =>
          process === '' ? workOrderNo : `${workOrderNo}, 공정 ${process}`,
        source: '반제품',
        sourceValue: (item: string, operation: string): string => `${item}, 앞 공정 ${operation}`,
        reconcile: '대조',
        reconcileValue: (produced: string, input: string, shortage: string): string =>
          `실적 ${produced}, 반제품 투입 ${input}, 부족 ${shortage}`,
        sort: '정렬',
        sortDesc: '생산일 최근 순',
        sortAsc: '오래된 순',
        producedOn: '생산일',
        producedOnAll: '전체',
        count: (count: number): string => `${String(count)}건`,
        columns: {
          lot: '반제품 LOT',
          producedOn: '생산일',
          workOrder: 'W/O (생산계획)',
          remaining: '잔량',
        },
        pickLot: (lotNo: string): string => `${lotNo} 선택`,
        loading: '반제품 후보를 불러오는 중입니다.',
        loadFailed: '반제품 후보를 불러오지 못했습니다.',
        empty: '투입할 수 있는 반제품이 없습니다',
        emptyDay: (day: string): string =>
          `${day}에 생산한 반제품이 없습니다. 생산일을 비우면 전체가 표시됩니다.`,
        truncated: '200건까지만 표시됩니다. 생산일을 지정해 주세요.',
        pickFirst: '반제품 LOT 을 선택해 주세요.',
        qty: (uom: string): string => `투입 수량 (${uom})`,
        qtyHint: (remaining: string, shortage: string): string =>
          `잔량 ${remaining}까지, 부족 ${shortage}`,
        over: (remaining: string): string => `잔량을 초과했습니다 (잔량 ${remaining})`,
        reason: '사유',
        reasonHint:
          '이 LOT 을 실제로 이 작업지시에 투입했을 때만 등록해 주세요. 500자까지 입력할 수 있습니다.',
        reasonTooLong: '사유는 500자까지 입력할 수 있습니다.',
        reasonRequired: '사유를 입력해 주세요',
        nextNote: '다음 단계에서 한 번 더 확인합니다',
        cancel: '취소',
        next: '다음',
      },
      recheck: {
        title: '이대로 등록할까요?',
        lot: '반제품 LOT',
        producedOn: '생산일, W/O',
        producedOnValue: (day: string, workOrderNo: string): string => `${day}, ${workOrderNo}`,
        qty: '투입 수량',
        qtyValue: (qty: string, before: string, after: string): string =>
          `${qty} (잔량 ${before} → ${after})`,
        shortage: '반제품 부족',
        shortageValue: (before: string, after: string): string => `${before} → ${after}`,
        reason: '사유',
        irreversibleTitle: '등록하면 취소할 수 없습니다.',
        irreversible:
          '잘못 투입했으면 LOT 현황에서 해당 반제품 LOT 을 조정해 주세요. 이 작업지시의 계보에는 기록이 남습니다.',
        back: '뒤로',
        submit: '등록',
      },
      saved: (lotNo: string, qty: string): string => `${lotNo} ${qty} 반제품 투입을 등록했습니다.`,
      failed: '반제품 투입을 등록하지 못했습니다. 다시 시도해 주세요.',
    },
    errors: {
      ALREADY_FINALIZED: '이미 자재 정산을 마친 작업지시입니다.',
      OPEN_SESSION_EXISTS: '종료되지 않은 작업이 있어 자재 정산을 할 수 없습니다.',
      FINAL_CLOSE_BLOCKED:
        '자재 수량이 맞지 않거나 투입 미확인 자재 LOT 또는 창고에서 받지 않은 반납이 있어 자재 정산을 할 수 없습니다.',
      failed: '자재 정산을 하지 못했습니다. 다시 시도해 주세요.',
    },
  },
} as const;
