/**
 * 끝 글자 받침 — apps/web `patterns/josa` 와 같은 판단(숫자는 읽는 소리, 영문 대문자 L·M·N·R 등은 받침 있음).
 * 최종 마감 문구(피처 017)가 W/O 번호·방식 이름 뒤 조사를 스스로 붙인다 — 베트남어 쪽에 조사가 섞이지 않게.
 */
const finalOf = (word: string): number => {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  if (code >= 0 && code <= 11171) return code % 28;
  return /[013678LMNRlmnr]/.test(last) ? (/[178lLrR]/.test(last) ? 8 : 1) : 0;
};
const withObject = (word: string): string => `${word}${finalOf(word) === 0 ? '를' : '을'}`;
const withTopic = (word: string): string => `${word}${finalOf(word) === 0 ? '는' : '은'}`;
const withTo = (word: string): string =>
  `${word}${finalOf(word) === 0 || finalOf(word) === 8 ? '로' : '으로'}`;

export const workOrderClose = {
  title: 'W/O 마감·ERP 실적 송신',
  breadcrumbRoot: '생산 관리',
  /** 메뉴에서 이 화면까지의 경로 — 다른 화면이 「어디로 가라」고 안내할 때 쓴다. 메뉴 라벨과 같아야 한다(app/nav-menu-path.test.ts). */
  menuPath: '생산 관리 › W/O 마감·ERP 실적 송신',
  detailSummary: {
    pane: '작업지시 마감 상세 요약',
    heading: '작업지시 마감 상세',
    loading: '작업지시 마감 상세를 불러오는 중입니다.',
    selection: {
      title: '마감할 W/O를 선택하세요.',
      description: '후보 목록에서 W/O를 선택하면 상세 집계를 확인할 수 있습니다.',
    },
    groups: {
      order: '작업지시 기본 정보',
      progress: '생산 실적 요약',
      preIssuedLots: '선발행 LOT 요약',
    },
    fields: {
      workOrderNo: 'W/O 번호',
      orderQty: '지시 수량',
      goodQty: '양품 수량',
      defectQty: '불량 수량',
      holdQty: '보류량',
      scrapQty: '스크랩 수량',
      reworkQty: '재작업 수량',
      achievementRate: '달성률',
      varianceQty: '차이 수량',
      shortfallQty: '미달 수량',
      overageQty: '초과 수량',
      judgment: '마감 판정',
      slotCount: '선발행 LOT 전체',
      withResultCount: '실적 있음',
      withoutResultCount: '실적 없음',
    },
    judgments: { UNDER: '미달', NORMAL: '정상', OVER: '초과' },
    values: { notConfirmed: '미확정', unitNotConfirmed: '단위 미확정' },
    units: { percent: '%', count: '건' },
    empty: {
      progressTitle: '생산 실적 집계가 미확정입니다.',
      progressDescription: '집계가 확인되면 수량과 마감 판정을 표시합니다.',
      preIssuedLotsTitle: '선발행 LOT 집계가 미확정입니다.',
      preIssuedLotsDescription: '집계가 확인되면 슬롯 건수를 표시합니다.',
    },
  },
  candidateList: {
    pane: '마감 후보 작업지시 목록',
    fields: {
      workOrderNo: 'W/O 번호',
      item: '품목',
      itemCode: '품목코드',
      itemName: '품목명',
      status: '상태',
      quantity: '지시 수량',
      goodQty: '양품',
      achievementRate: '달성률',
      judgment: '판정',
    },
    actions: { select: (workOrderNo: string): string => `${workOrderNo} 선택` },
    /** 마감된 줄의 최종 마감 칩(피처 017). */
    finalizeChips: { finalized: '최종 마감', notFinalized: '최종 마감 전' },
    values: { missingItem: '품목 표시명 없음', unknown: '—' },
    loading: '마감 후보 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '마감 후보 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 확인하세요.',
      beyondTitle: '현재 쪽에 마감 후보 작업지시가 없습니다.',
      beyondDescription: '첫 쪽 또는 이전 쪽으로 이동해 다시 확인하세요.',
    },
  },
  closedCandidateList: {
    pane: '마감된 작업지시 목록',
    loading: '마감된 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '마감된 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 확인하세요.',
      beyondTitle: '현재 쪽에 마감된 작업지시가 없습니다.',
      beyondDescription: '첫 쪽 또는 이전 쪽으로 이동해 다시 확인하세요.',
    },
  },
  /** 「최종 마감 전」 보기(피처 017 FR-010) — 마감됐고 최종 마감되지 않은 W/O. */
  notFinalizedCandidateList: {
    pane: '최종 마감 전 작업지시 목록',
    loading: '최종 마감 전 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '최종 마감 전 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 확인하세요.',
      beyondTitle: '현재 쪽에 최종 마감 전 작업지시가 없습니다.',
      beyondDescription: '첫 쪽 또는 이전 쪽으로 이동해 다시 확인하세요.',
    },
  },
  candidateReferences: {
    item: {
      loading: '품목 표시명을 확인하는 중입니다.',
      unknown: '품목 표시명을 확인할 수 없습니다.',
      failed: '품목 표시명을 불러오지 못했습니다.',
    },
    uom: {
      loading: '단위를 확인하는 중입니다.',
      unknown: '단위를 확인할 수 없습니다.',
      failed: '단위를 불러오지 못했습니다.',
      truncated: '단위 목록 일부만 불러와 단위를 확인할 수 없습니다.',
    },
  },
  filter: {
    pane: '마감 후보 조회 조건',
    productionOrder: 'P/O',
    plannedStartFrom: '계획 시작일(부터)',
    plannedStartTo: '계획 시작일(까지)',
    status: '마감 상태',
    judgment: '판정',
    judgmentUnavailable:
      '마감 또는 취소 상태가 들어간 조회는 판정으로 거르지 않습니다. 판정으로 거르려면 진행, 중단, 완료 중에서 상태를 고르세요.',
    /** 처음 조회하는 진행·중단을 한 선택지로 — 마감할 수 있는 작업지시가 머무는 상태다. */
    closableStatuses: '진행 또는 중단',
    /** 「마감」 아래 합성 보기(피처 017) — 마감 + 최종 마감 없음. 상태 값이 아니다. */
    notFinalized: '최종 마감 전',
    all: '전체',
    search: '조회',
    reset: '초기화',
    /** 「조건 더보기」에 접힌 판정 조건의 칩(C-6). */
    chipJudgment: (value: string): string => `판정: ${value}`,
    statusRequired: '마감 상태를 선택하세요.',
    dateRange: '계획 시작일은 종료일보다 늦을 수 없습니다.',
    statusEmpty: '선택할 마감 상태가 없습니다.',
    statusLookupLoading: '마감 상태 목록을 불러오는 중입니다.',
    statusLookupFailed: '마감 상태 목록을 불러오지 못했습니다.',
    statusLookupEmpty: '사용 가능한 마감 상태가 없습니다.',
    statusLookupTruncated: '마감 상태 목록 일부만 불러와 최초 조회를 시작할 수 없습니다.',
    inProgressStatusMissing:
      '진행 상태를 확인할 수 없어 처음 조회를 시작할 수 없습니다. 새로고침한 뒤에도 같으면 시스템 관리자에게 알리세요.',
  },
  confirm: {
    /* 확인 팝업 시안(#360) — 대상 번호는 제목에 넣지 않고 아래 정보 상자에 한 번만. */
    /* 다른 확인 창(단말 관리 모양)과 같게 — 제목은 짧은 이름, 묻는 말은 본문(사용자 지시 · #360). */
    title: '작업지시 마감',
    question: '작업지시를 마감하시겠습니까?',
    workOrderNo: '작업지시 번호',
    /* 되돌릴 수 없다는 한 줄 — 정정 절차는 이 화면 「생산실적 정정」(원본을 두고 정정 실적을 더한다)이다. */
    irreversible:
      '마감 후에는 작업지시 마감을 취소할 수 없습니다. 실적 정정이 필요하면 생산실적을 정정 처리해 주세요.',
    /* 마감과 함께 송신 대기열에 오를 뿐 보낸 결과는 이 화면에 없다 — 어디서 보는지 메뉴 링크로 함께 말한다. */
    erp: {
      queued: '마감하면 생산실적이 ERP 송신 대기 상태로 등록됩니다.',
      /** 메뉴 이름 그대로(app/nav-tree.ts 「ERP 연동 현황·이력」). */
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
      `마감되지 않은 LOT ${String(count)}건(${lotNos})은 그 상태로 남습니다.`,
    /** 확인 팝업의 남는 LOT 구획 — 번호는 안내 아래 줄마다 하나씩. */
    openLotsHeading: (count: number): string => `미마감 LOT ${String(count)}건`,
    openLotsNote: '작업지시를 마감해도 아래 LOT는 미마감 상태로 남습니다.',
    openLotsChecking: '진행 중인 LOT 을 확인하는 중입니다. 확인이 끝나면 마감할 수 있습니다.',
    openLotsUnknown:
      '진행 중인 LOT 을 확인하지 못했습니다. 마감해도 진행 중인 LOT 은 그 상태로 남습니다.',
    /* 한 쪽만 읽어 진행 여부를 모르는 LOT 이 남았을 때 — 없다고 단정하지 않는다. */
    uncheckedLots: (count: number): string =>
      `확인하지 못한 미완료 LOT ${String(count)}건이 더 있습니다. 마감해도 그 LOT 은 그 상태로 남습니다.`,
    cancel: '취소',
    confirm: '작업지시 마감',
  },
  closeSuccess: (workOrderNo: string, menuPath: string): string =>
    `${workOrderNo} 마감을 마쳤습니다. ERP 송신 결과는 ${menuPath}에서 확인하세요.`,
  readState: {
    progressUnavailable:
      '생산 실적 판정을 불러오지 못해 마감할 수 없습니다. 다시 시도를 누르고, 계속되면 시스템 관리자에게 알리세요.',
    openSessionFailed:
      '열린 작업 세션이 있는지 확인하지 못해 마감할 수 없습니다. 다시 시도를 누르고, 계속되면 시스템 관리자에게 알리세요.',
    reasonFailed:
      '변동 사유 목록을 불러오지 못해 마감할 수 없습니다. 다시 시도를 누르고, 계속되면 시스템 관리자에게 알리세요.',
    reasonTruncated:
      '변동 사유 목록을 일부만 불러와 고를 수 없습니다. 시스템 관리자에게 사유 목록 확인을 요청하세요.',
  },
  status: {
    pane: '작업지시 마감 입력 상태',
    /** 마감을 막는 세션 표 — 어느 단말에서 끝낼지 알리려고 단말·작업자를 보인다. */
    sessions: {
      label: '마감을 막는 작업 세션',
      terminal: '단말',
      worker: '작업자',
      startedAt: '시작',
      state: '상태',
      RUNNING: '진행',
      STOPPED: '중단',
      unknown: '확인할 수 없음',
      workerValue: (name: string, workerNo: string): string => `${name}(${workerNo})`,
      action: (holdScreen: string): string =>
        `위 단말의 POP 「${holdScreen}」에서 세션을 끝낸 뒤 [다시 확인]을 누르세요. 그 단말에서 끝낼 수 없으면 [강제 종료]를 누르세요.`,
      actions: '조치',
      forceEnd: '강제 종료',
      forceEndFor: (terminal: string): string => `${terminal} 세션 강제 종료`,
      recheck: '다시 확인',
    },
    heading: '현재 입력 상태',
    loading: '현재 입력 조건을 확인하는 중입니다.',
    complete: '현재 입력 조건이 모두 갖춰졌습니다.',
    blockers: {
      STATUS_NOT_CLOSABLE:
        '이 작업지시는 지금 상태에서 마감할 수 없습니다. 진행, 중단, 완료 상태인 작업지시만 마감할 수 있으니, 목록의 상태를 확인하세요.',
      OPEN_SESSION: '열린 작업 세션(중단 포함)이 있어 마감할 수 없습니다.',
      REMAINDER_DISPOSITION_REQUIRED:
        '미달이라 잔량 처리를 골라야 마감할 수 있습니다. 위 「잔량 처리」에서 이월 또는 소멸을 고르세요.',
      VARIANCE_REASON_REQUIRED:
        '미달이나 초과라 변동 사유를 골라야 마감할 수 있습니다. 위 「변동 사유」에서 고르세요.',
    },
  },
  input: {
    pane: '작업지시 마감 입력',
    heading: '마감 입력',
    classification: {
      label: '수량 판정',
      SHORTFALL: '미달',
      EXACT: '정상',
      OVERAGE: '초과',
    },
    remainder: {
      legend: '잔량 처리',
      CARRY_OVER: '이월',
      WRITE_OFF: '소멸',
      /* 서버가 이월 W/O 를 만들지 않는다 — 고르기만 하면 잔량이 다시 편성될 것으로 오해한다. */
      carryOverNote: (menuPath: string): string =>
        `이월 W/O 는 자동으로 만들어지지 않습니다 — ${menuPath}에서 새로 편성하세요.`,
    },
    reason: {
      label: '변동 사유',
      placeholder: '사유를 선택하세요.',
      empty:
        '고를 수 있는 변동 사유가 없어 마감할 수 없습니다. 시스템 관리자에게 사유 등록을 요청하세요.',
      prefilled: 'LOT 마감 때 고른 사유입니다. 바꿀 수 있습니다.',
    },
    /** 소멸을 골랐을 때만 — 소멸은 아무 자원도 만들지 않아 이유가 여기와 처분 코드에만 남는다. */
    remarks: {
      label: '소멸 사유(비고)',
      placeholder: '잔량을 소멸 처리하는 이유',
      help: '소멸은 다른 전표를 만들지 않습니다. 이유를 남기면 마감 비고로 저장됩니다.',
    },
  },
  outboundItems: {
    pane: '작업지시 마감 ERP 송신 항목',
    heading: 'ERP 송신 항목',
    group: 'ERP 송신 항목 현황',
    /** 전역 설정이다 — 마감 한 건이 바꾸지 않는다(규범 4: 바꿀 수 없는 것에는 근거가 함께 보인다). */
    lead: '전역 송신 설정입니다. 마감 요청에 싣지 않으며, 바꾸려면 연계 설정 화면에서 합니다.',
    state: {
      on: '송신',
      off: '송신 안 함',
    },
    loading: 'ERP 송신 항목 설정을 불러오는 중입니다.',
    empty: {
      title: '설정된 ERP 송신 항목이 없습니다.',
      description: '설정을 다시 불러와 확인하세요.',
    },
    lockedFallback: '이 송신 항목은 변경할 수 없습니다.',
    sendTiming: (note: string): string => `송신 시점: ${note}`,
  },
  /** 관리웹에서 열린 세션을 닫는 주의 창 — 그 단말에 무엇이 일어나는지 누르기 전에 알린다. */
  forceEnd: {
    /** 제목은 단추 이름과 같은 말(#360). */
    title: '작업 세션을 강제 종료할까요?',
    /** 종료 영향 — 짧은 두 문장(사용자 지시 · #360). 「작업 시작」은 굵게. */
    effectBefore: '작업 세션은 즉시 종료됩니다. 작업을 이어가려면 해당 단말에서 ',
    effectAction: '작업 시작',
    effectAfter: '을 다시 눌러야 합니다.',
    effectKept: '입력한 실적과 자재 투입 내역은 전송 전 내역까지 보존됩니다.',
    notify: '종료 전에 해당 단말의 작업자에게 알려 주세요.',
    /** 이 팝업 정보 상자의 칸 이름 · 상태 이름 — 표의 공용 이름(`status.sessions`)은 그대로 둔다(#360). */
    startedAt: '시작 일시',
    RUNNING: '진행 중',
    reason: '강제 종료 사유',
    /** 칸 안 흐린 안내(사용자 지시 2026-11-26 「흐린 문구 추가」, #360 문구 정정). */
    reasonPlaceholder: '종료 사유를 입력하세요',
    reasonHelp: '처리자와 종료 사유가 이력에 남습니다.',
    reasonRequired: '강제 종료 사유를 입력하세요.',
    reasonTooLong: (max: number): string => `강제 종료 사유를 ${String(max)}자 이하로 줄이세요.`,
    cancel: '취소',
    confirm: '강제 종료',
    done: (terminal: string): string => `${terminal} 의 작업 세션을 강제 종료했습니다.`,
    /* 그사이 그 단말이나 다른 사람이 먼저 끝냈다 — 실패가 아니라 이미 이루어진 일이다. */
    alreadyEnded: (terminal: string): string =>
      `${terminal} 의 작업 세션은 이미 끝나 있었습니다. 마감 조건을 다시 확인했습니다.`,
  },
  /** 일자별 실적 표. 수량은 서버가 정정을 반영해 준 값이고, 작업일은 교대가 시작한 공장 날짜다. */
  dailyResults: {
    pane: '일자별 실적',
    loading: '일자별 실적을 불러오는 중입니다.',
    lead: '이 W/O 실적을 작업일과 교대별로 모았습니다. 작업일은 교대가 시작한 공장 날짜(야간은 전날)이고, 수량은 정정을 반영한 값입니다.',
    loadFailedTitle: '일자별 실적을 불러오지 못했습니다',
    loadFailed: '마감 입력은 그대로 쓸 수 있습니다. 다시 시도를 누르세요.',
    refetchFailed:
      '일자별 실적을 새로 불러오지 못해 이전에 불러온 표를 보이고 있습니다. 다시 시도를 누르세요.',
    workDateHint: '교대가 시작한 날 기준입니다. 자정을 넘긴 교대의 새벽 실적은 전날로 묶입니다.',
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
      /** 칩에는 「N건」만 보이고, 무엇을 센 것인지는 머리 「정정」과 보조기기용 앞말이 말한다(좁은 폭에서 가로 넘침 방지). */
      corrected: (count: number): string => `${String(count)}건`,
      correctedPrefix: '정정된 실적',
    },
    actions: {
      expand: (workDate: string): string => `${workDate} 교대별 펼치기`,
      collapse: (workDate: string): string => `${workDate} 교대별 접기`,
    },
    empty: '등록된 생산 실적이 없습니다.',
  },
  /** 마감된 W/O 의 마감 결과 — 무엇을 어떻게 닫았는지 정정 전에 본다. */
  closeResult: {
    pane: '마감 결과',
    loading: '마감 결과를 불러오는 중입니다.',
    loadFailed: '마감 결과를 불러오지 못했습니다. 다시 시도를 누르세요.',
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
  /**
   * 최종 마감(피처 017 · screens/W-02-05 노트 · 시안 ①②③). 최종 마감하면 자재 LOT ↔ 생산 LOT 매칭을 한 번에 만들고
   * 그 뒤 투입·실적·실적 정정·불량을 받지 않는다. 안내(노랑)는 막지 않고, 막는 것은 승인 대기 정정·열린 세션뿐이다.
   */
  finalClose: {
    pane: '최종 마감',
    loading: '최종 마감 미리보기를 불러오는 중입니다.',
    loadFailed: '최종 마감 미리보기를 불러오지 못했습니다. 다시 시도를 누르세요.',
    chips: { notFinalized: '최종 마감 전', finalized: '최종 마감됨' },
    /** 구역 첫 줄·확인 대화 본문 — 방식이 섞였거나 모를 때(방식 중립). */
    lead: '최종 마감하면 이 작업지시를 더 고칠 수 없고, 자재 LOT 과 생산 LOT 을 잇습니다. 되돌릴 수 없습니다.',
    /** 구역 첫 줄·확인 대화 본문 — 매칭 방식이 하나일 때 그 방식대로(실제 앱 확인 O3). */
    leadBy: {
      INPUT:
        '최종 마감하면 이 작업지시를 더 고칠 수 없고, 투입 기록으로 자재 LOT 과 생산 LOT 을 잇습니다. 되돌릴 수 없습니다.',
      ISSUE:
        '최종 마감하면 이 작업지시를 더 고칠 수 없고, 출고 기록으로 자재 LOT 과 생산 LOT 을 잇습니다. 되돌릴 수 없습니다.',
      WIP_CHAIN:
        '최종 마감하면 이 작업지시를 더 고칠 수 없고, 앞 공정 반제품 LOT 과 생산 LOT 을 잇습니다. 되돌릴 수 없습니다.',
    },
    columns: {
      material: '자재',
      source: '방식',
      issue: '출고',
      input: '투입 스캔',
      returned: '반납',
      used: '쓴 양',
      required: '소요량',
      leftover: '남은 양',
    },
    /** 표 「방식」 칸 — 재료를 어디서 셌는가. */
    sources: { INPUT: '투입 스캔', ISSUE: '출고', WIP_CHAIN: '앞 공정 반제품' },
    /** 매칭 방식 이름 — 추적 화면(W-02-13·W-02-14)과 같은 말. */
    methods: { INPUT: '투입 스캔 순서', ISSUE: '출고 순서', WIP_CHAIN: '앞 공정 반제품' },
    values: {
      scanOff: '스캔 안 함',
      unconvertible: '환산 불가',
      qty: (qty: string, uom: string): string => `${qty} ${uom}`,
    },
    usedNote:
      '쓴 양 = 투입 스캔 사용 공정은 LOT 마다 min(투입 스캔, 출고 − 반납), 스캔 미사용 공정은 출고 − 반납',
    notices: {
      label: '최종 마감 안내',
      summary: (count: number, first: string): string =>
        count === 1
          ? `안내 1건이 있습니다 — ${first}.`
          : `안내 ${String(count)}건이 있습니다 — ${first} 외 ${String(count - 1)}건.`,
      leftover: '반납하지 않은 자재가 있을 수 있습니다',
      leftoverDetail: (item: string, qty: string): string =>
        `${item} ${qty} — 남은 자재가 있으면 최종 마감 전에 반납 입고하세요.`,
      shortage: '투입 스캔이 소요량보다 적습니다',
      shortageDetail: (item: string, qty: string): string => `${item} 모자란 양 ${qty}`,
      noSource: '투입·출고 기록 없음', // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
      /** 출고는 있는데 투입 스캔이 하나도 없는 자재(스캔 사용 공정) — 매칭에서 빠진다(T059). */
      noInputScan: '투입 스캔 없음',
      noInputScanDetail: (item: string): string =>
        `${item} — 출고는 있는데 투입 스캔이 없어 이 자재는 생산 LOT 에 잇지 않습니다.`,
      noSourceDetail: (item: string): string =>
        `${item} — BOM 자재인데 이 작업지시로 출고·투입된 기록이 없어 매칭하지 않습니다.`, // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
      unconvertible: '환산 불가',
      /** BOM 소요량을 재고 단위로 바꿀 수 없다 — 소요량만 비운다(매칭은 그대로). */
      requiredUnconvertibleDetail: (item: string): string =>
        `${item} — 소요량 단위를 재고 단위로 바꿀 수 없어 소요량을 비웁니다.`,
      /** 투입 단위를 LOT 재고 단위로 바꿀 수 없다 — 그 LOT 을 매칭에서 뺀다(H1). */
      lotUnconvertibleDetail: (item: string, lotNos: string): string =>
        `${item} — 투입 단위를 재고 단위로 바꿀 수 없어 ${lotNos} 은 잇지 않습니다.`,
    },
    auto: (days: number, date: string): string =>
      `POP 마감 뒤 ${String(days)}일(공장 설정)이 지나면 ${date} 에 자동으로 최종 마감됩니다.`,
    autoDateOnly: (date: string): string => `${date} 에 자동으로 최종 마감됩니다.`,
    blockers: {
      pendingCorrection: (count: number): string =>
        `승인 대기 중인 실적 정정이 ${String(count)}건 있습니다 — 승인·반려 뒤 최종 마감하세요.`, // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
      openSession: (count: number): string =>
        `열린 작업 세션(중단 포함)이 ${String(count)}건 있어 최종 마감할 수 없습니다. 그 단말에서 세션을 끝낸 뒤 다시 확인하세요.`,
    },
    action: '최종 마감',
    noPermission: '최종 마감 권한이 없습니다. 관리자에게 요청하세요.',
    done: {
      finalizedAt: '최종 마감 일시',
      finalizedBy: '최종 마감한 사람',
      method: '방식',
      /** 한 사람이 없는 최종 마감 — 자동·연동·배포 전. */
      by: { AUTO: '자동', TRACKING: '연동', LEGACY: '배포 전 마감' },
      byMethod: { MANUAL: '관리웹', AUTO: '자동', TRACKING: '연동', LEGACY: '배포 전 마감' },
      unknown: '확인할 수 없음',
      note: (method: string): string =>
        `매칭 방식 ${method} · 정확도 추정. 추적 화면(W-02-13·W-02-14)에서 볼 수 있습니다.`, // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
      after:
        '최종 마감 뒤에는 투입·실적·실적 정정·불량을 받지 않습니다. 늦은 반납은 받지만 이 작업지시에 붙지 않습니다.', // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
    },
    dialog: {
      title: (workOrderNo: string): string => `${withObject(workOrderNo)} 최종 마감할까요?`,
      alsoClose: '마감도 함께 합니다.',
      summary: (method: string, lotCount: number, productionLots: string): string =>
        `${withTo(method)} 자재 LOT ${String(lotCount)}개를 생산 LOT ${productionLots} 에 잇습니다.`,
      /** 앞 공정 반제품 방식 — 잇는 것이 자재 LOT 이 아니라 앞 공정 반제품 LOT 이다. */
      summaryWip: (method: string, lotCount: number, productionLots: string): string =>
        `${withTo(method)} 반제품 LOT ${String(lotCount)}개를 생산 LOT ${productionLots} 에 잇습니다.`,
      mixedMethod: '정해진 순서',
      noProductionLots: '생산 LOT 이 없어 잇는 자재 LOT 이 없습니다.',
      /** 생산 LOT 은 있는데 이을 LOT 이 하나도 없을 때(투입 스캔·기록이 모두 없음) — 「LOT 0개를 잇습니다」 대신. */
      nothingToLink: (productionLots: string): string =>
        `생산 LOT ${productionLots} 에 이을 자재 LOT 이 없습니다.`,
      noSource: (item: string): string => `${withTopic(item)} 기록이 없어 잇지 않습니다.`,
      noInputScan: (item: string): string => `${withTopic(item)} 투입 스캔이 없어 잇지 않습니다.`,
      previewUnavailable: '미리보기를 불러오지 못해 이을 LOT 수를 보일 수 없습니다.',
      cancel: '취소',
      confirm: '최종 마감',
    },
    success: (workOrderNo: string): string => `${withObject(workOrderNo)} 최종 마감했습니다.`,
    closeAndFinalize: '마감하고 최종 마감',
    closeAndFinalizeNote: '최종 마감하면 이 작업지시를 더 고칠 수 없습니다.',
    /** 서버가 문구를 주지 않았을 때만 쓴다 — 있으면 서버 문구를 그대로 보인다. */
    errors: {
      ALREADY_FINALIZED: '이미 최종 마감된 작업지시입니다.',
      APPROVAL_IN_PROGRESS: '승인 대기 중인 실적 정정이 있습니다 — 승인·반려 뒤 최종 마감하세요.', // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
      OPEN_SESSION_EXISTS: '열린 작업 세션이 있어 최종 마감할 수 없습니다.',
      failed: '최종 마감하지 못했습니다. 다시 시도하세요.',
    },
  },
  correction: {
    pane: '생산실적 정정',
    heading: (workOrderNo: string): string => `실적 목록 — ${workOrderNo}`,
    selection: {
      title: '마감된 W/O를 선택하세요.',
      description: '마감된 작업지시를 선택하면 등록된 생산실적을 확인할 수 있습니다.',
    },
    loading: '생산실적을 불러오는 중입니다.',
    loadFailed: '생산실적을 불러오지 못했습니다.',
    truncated: '실적 목록 일부만 불러와 정정을 시작할 수 없습니다.',
    workersUnavailable: '등록자 표시명을 확인할 수 없어 일부 행을 미확인으로 표시합니다.',
    reasonUnavailable: '정정 사유 목록을 확인할 수 없어 저장할 수 없습니다.',
    empty: {
      title: '등록된 생산실적이 없습니다.',
      description: '정정할 원본 실적이 없습니다.',
    },
    fields: {
      sequence: '순번',
      occurredAt: '발생일시',
      goodQty: '양품',
      defectQty: '불량',
      holdQty: '보류',
      scrapQty: '스크랩',
      reworkQty: '재작업',
      worker: '등록자',
      relation: '정정 관계',
      reason: '정정 사유',
      note: '비고',
    },
    /** 정정 창 칸 안 흐린 안내(사용자 지시 2026-11-26 「흐린 문구 추가」). 수량 칸은 필드 이름이 키다. */
    placeholders: {
      goodQty: '양품 수량을 입력하세요',
      defectQty: '불량 수량을 입력하세요',
      holdQty: '보류 수량을 입력하세요',
      scrapQty: '스크랩 수량을 입력하세요',
      reworkQty: '재작업 수량을 입력하세요',
      reason: '정정 사유를 고르세요',
      note: '비고를 입력하세요',
    },
    values: {
      original: '원본',
      correctionOf: (sequence: number | null): string =>
        sequence === null ? '정정 실적' : `순번 ${String(sequence)} 정정`,
      unknownWorker: '등록자 미확인',
    },
    actions: {
      select: (sequence: number): string => `순번 ${String(sequence)} 실적 선택`,
      correct: '정정',
      cancel: '취소',
      save: '정정 저장',
      requestApproval: '상신',
    },
    immutable: '정정 실적도 같은 목록에 추가됩니다. 원본 실적은 삭제하거나 덮어쓰지 않습니다.',
    /** 최종 마감된 W/O — 「정정」 단추를 두지 않는다(피처 017 FR-012). */
    finalizedLocked: '최종 마감된 작업지시라 실적을 정정할 수 없습니다.',
    /** 정정 입력이 틀렸을 때. 어느 칸을 어떻게 채우면 되는지를 적는다. */
    errors: {
      quantity: '0 이상의 수량을 입력하세요.',
      reasonRequired: '정정 사유를 선택하세요.',
    },
    dialog: {
      title: (workOrderNo: string, sequence: number): string =>
        `정정 입력 — ${workOrderNo} 순번 ${String(sequence)}`,
    },
    saved: '정정 실적이 추가되었습니다.',
    approval: {
      title: '생산실적 정정 승인 상신',
      required: '이 정정은 승인이 필요합니다. 승인자가 판단할 수 있도록 변경 사유를 적어 주세요.',
      reason: '상신 사유',
      reasonHint: '무엇을 얼마나 정정하는지 구체적으로 작성하세요.',
      reasonRequired: '상신 사유를 입력하세요.',
      submitted: '승인 요청을 상신했습니다. 승인 완료 후 정정 내용을 다시 입력해 저장하세요.',
    },
  },
} as const;
