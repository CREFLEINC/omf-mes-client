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
  /* 메뉴 이름과 같다 — 「W/O 마감·ERP 실적 송신」에서 줄였다(사용자 지시 2026-12-05). */
  title: 'W/O 마감',
  breadcrumbRoot: '생산 관리',
  /** 메뉴에서 이 화면까지의 경로 — 다른 화면이 「어디로 가라」고 안내할 때 쓴다. 메뉴 라벨과 같아야 한다(app/nav-menu-path.test.ts). */
  menuPath: '생산 관리 › W/O 마감',
  detailSummary: {
    pane: '작업지시 마감 상세 요약',
    loading: '작업지시 마감 상세를 불러오는 중입니다.',
    selection: {
      title: '마감할 MES W/O를 선택해 주세요.',
      description: '목록에서 MES W/O를 선택하면 마감 내용이 표시됩니다.',
    },
    fields: {
      workOrderNo: 'MES W/O 번호',
      statusCode: '상태',
      itemCode: '품목코드',
      itemName: '품목명',
      /* ERP 에서 받은 생산 오더 — 생산 관리에서는 「ERP W/O」라 부른다(사용자 지시 2026-12-08, 구매 발주 P/O 와 겹치지 않게). */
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
      /** 실적 없는 선발행 LOT — 마감과 함께 폐번된다. 0 이면 칸을 두지 않는다. */
      voidedLots: '폐번될 선발행 LOT',
      progress: '생산 실적',
    },
    judgments: { UNDER: '미달', NORMAL: '정상', OVER: '초과' },
    values: { notConfirmed: '미확정', unitNotConfirmed: '단위 미확정', blank: '' },
    units: { percent: '%', count: '건' },
  },
  candidateList: {
    pane: '마감 후보 작업지시 목록',
    fields: {
      workOrderNo: 'MES W/O 번호',
      /* 첫 열(사용자 지시 2026-12-10) — W/O 진행현황과 같은 이름. MES W/O 번호 열은 뺐다. */
      plannedStart: '계획 시작',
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
    /** 「최종 마감 대기 · 소모 불일치」 까닭 칩(피처 020 시안 ①) — 소모 불일치가 먼저. */
    consumptionChips: {
      CONSUMPTION_MISMATCH: '소모 불일치',
      INPUT_UNCONFIRMED: '투입 확인 안 됨',
      /** 반제품 투입 합이 실적 합보다 적다(피처 018 FR-005 · 시안 ② 목록 칩). */
      WIP_INPUT_SHORTAGE: '반제품 투입 부족',
    },
    values: { missingItem: '품목 표시명 없음', unknown: '' },
    loading: '마감 후보 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '마감 후보 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 조회해 주세요.',
      beyondTitle: '현재 쪽에 마감 후보 작업지시가 없습니다.',
      beyondDescription: '첫 쪽이나 이전 쪽으로 이동해 주세요.',
    },
  },
  /**
   * 일괄 마감(사용자 결정 2026-12-10 안 B). 목록에서 체크한 작업지시를 확인 창에서 한 번에 마감한다. 미달과 초과는 변동 사유,
   * 미달은 잔량 처리를 한 번만 골라 모두에 적용한다. 작업 중인 작업지시는 확인 창에서 빠진다.
   */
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
      `${String(count)}건은 작업 중이거나 확인하지 못해 이번 마감에서 빠집니다.`,
    nothing: '마감할 수 있는 작업지시가 없습니다.',
    cancel: '취소',
    running: (done: number, total: number): string => `마감하는 중 (${String(done)}/${String(total)})`,
    resultTitle: '마감 결과',
    resultDone: '마감 완료',
    resultFailed: '마감 못 함',
    count: (count: number): string => `${String(count)}건`,
    resultColumns: { workOrderNo: 'MES W/O 번호', result: '결과' },
    done: '마감했습니다.',
    failed: {
      conflict: '그사이 다른 곳에서 바뀌어 마감하지 못했습니다.',
      judgmentChanged: '판정이 바뀌어 마감하지 못했습니다. 상세에서 마감해 주세요.',
      network: '서버에 연결하지 못해 마감하지 못했습니다.',
      other: '마감하지 못했습니다.',
    },
    failedNote: '마감하지 못한 작업지시는 목록에 선택된 채 남습니다.',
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
  /** 「최종 마감 전」 보기(피처 017 FR-010) — 마감됐고 최종 마감되지 않은 W/O. */
  notFinalizedCandidateList: {
    pane: '최종 마감 전 작업지시 목록',
    loading: '최종 마감 전 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '최종 마감 전 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 조회해 주세요.',
      beyondTitle: '현재 쪽에 최종 마감 전 작업지시가 없습니다.',
      beyondDescription: '첫 쪽이나 이전 쪽으로 이동해 주세요.',
    },
  },
  /** 「최종 마감 대기 · 소모 불일치」 보기(피처 020 FR-018) — 마감됐고 최종 마감되지 않았으며 소모가 맞지 않거나 투입 확인 안 된 W/O. */
  consumptionMismatchCandidateList: {
    pane: '최종 마감 대기 · 소모 불일치 작업지시 목록', // ui-check-ignore: C-13 승인 시안 문구(020 mockups ①)
    loading: '소모 불일치 작업지시 목록을 불러오는 중입니다.',
    empty: {
      title: '소모가 맞지 않는 작업지시가 없습니다.',
      description: '조회 조건을 바꿔 다시 조회해 주세요.',
      beyondTitle: '현재 쪽에 소모가 맞지 않는 작업지시가 없습니다.',
      beyondDescription: '첫 쪽이나 이전 쪽으로 이동해 주세요.',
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
    /* ERP 에서 받은 생산 오더(사용자 지시 2026-12-08). */
    productionOrder: 'ERP W/O',
    plannedStartFrom: '계획 시작일(부터)',
    plannedStartTo: '계획 시작일(까지)',
    status: '마감 상태',
    judgment: '판정',
    /** 처음 조회하는 진행·중단을 한 선택지로 — 마감할 수 있는 작업지시가 머무는 상태다. */
    closableStatuses: '진행 또는 중단',
    /** 「마감」 아래 합성 보기(피처 017) — 마감 + 최종 마감 없음. 상태 값이 아니다. */
    notFinalized: '최종 마감 전',
    consumptionMismatch: '최종 마감 대기 · 소모 불일치', // ui-check-ignore: C-13 승인 시안 문구(020 mockups ①)
    all: '전체',
    search: '조회',
    reset: '초기화',
    /** 「조건 더보기」에 접힌 판정 조건의 칩(C-6). */
    chipJudgment: (value: string): string => `판정: ${value}`,
    statusRequired: '마감 상태를 선택해 주세요.',
    dateRange: '계획 시작일은 종료일보다 늦을 수 없습니다.',
    statusLookupLoading: '마감 상태 목록을 불러오는 중입니다.',
    statusLookupFailed: '마감 상태 목록을 불러오지 못했습니다.',
    statusLookupEmpty: '사용 가능한 마감 상태가 없습니다.',
    statusLookupTruncated: '마감 상태 목록 일부만 불러와 최초 조회를 시작할 수 없습니다.',
    inProgressStatusMissing:
      '진행 상태를 확인할 수 없어 처음 조회를 시작할 수 없습니다. 새로고침한 뒤에도 같으면 시스템 관리자에게 문의해 주세요.',
  },
  confirm: {
    /* 확인 팝업 시안(#360) — 대상 번호는 제목에 넣지 않고 아래 정보 상자에 한 번만. */
    /* 다른 확인 창(단말 관리 모양)과 같게 — 제목은 짧은 이름, 묻는 말은 본문(사용자 지시 · #360). */
    title: '작업지시 마감',
    question: '작업지시를 마감하시겠습니까?',
    workOrderNo: '작업지시 번호',
    /* 되돌릴 수 없다는 한 줄 — 마감한 W/O 는 서버가 실적 추가·수량 정정을 거절한다. 정정은 마감 전 POP 에서만 한다. */
    irreversible:
      '마감 후에는 작업지시 마감을 취소할 수 없고 실적을 추가하거나 수량을 정정할 수도 없습니다. 수량 정정은 마감 전에 POP 생산 작업 화면에서 해 주세요.',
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
    `${workOrderNo} 마감을 마쳤습니다. ERP 송신 결과는 ${menuPath}에서 확인해 주세요.`,
  readState: {
    progressUnavailable:
      '생산 실적 판정을 불러오지 못해 마감할 수 없습니다. 다시 시도해 주세요. 계속 안 되면 시스템 관리자에게 문의해 주세요.',
    openSessionFailed:
      '열린 작업 세션이 있는지 확인하지 못해 마감할 수 없습니다. 다시 시도해 주세요. 계속 안 되면 시스템 관리자에게 문의해 주세요.',
    reasonFailed:
      '변동 사유 목록을 불러오지 못해 마감할 수 없습니다. 다시 시도해 주세요. 계속 안 되면 시스템 관리자에게 문의해 주세요.',
    reasonTruncated:
      '변동 사유 목록을 일부만 불러와 고를 수 없습니다. 시스템 관리자에게 사유 목록 확인을 요청해 주세요.',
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
        `해당 단말의 POP ${holdScreen} 화면에서 작업을 종료한 뒤 다시 확인해 주세요. 그 단말에서 종료할 수 없으면 강제 종료해 주세요.`,
      actions: '조치',
      forceEnd: '강제 종료',
      forceEndFor: (terminal: string): string => `${terminal} 세션 강제 종료`,
      recheck: '다시 확인',
    },
    loading: '마감 조건을 확인하는 중입니다.',
    notClosable:
      '이 작업지시는 지금 상태에서 마감할 수 없습니다. 진행, 중단, 완료 상태인 작업지시만 마감할 수 있습니다.',
  },
  /**
   * 마감 전 할 일(사용자 결정 2026-12-08 안 A) — 막힘과 입력을 한 목록으로. 막힘 하나가 한 줄이고, 그 줄에서 바로 고른다.
   * 끝낸 줄에는 ✓ 가 붙는다. 막힘 문구가 다른 곳(「위 잔량 처리」)을 가리키지 않게 줄 이름이 곧 할 일이다.
   */
  todo: {
    pane: '마감 전 할 일',
    remaining: (count: number): string => `남은 일 ${String(count)}개`,
    allDone: '모두 끝남',
    done: '끝남',
    pending: '남음',
    session: {
      title: '작업 세션 종료',
      none: '열린 작업 세션 없음',
      /** 막힘은 있는데 세션 목록을 받지 못했을 때. */
      unlisted: '열린 작업 세션이 있습니다.',
      startedAt: (at: string): string => `${at} 시작`,
    },
  },
  /** 상세 창 아래 붙은 단추 줄의 왼쪽 글. 남은 일이 있으면 `todo.remaining`. */
  actionBar: {
    ready: '마감할 수 있습니다',
    checking: '마감 조건을 확인하는 중입니다',
  },
  input: {
    remainder: {
      legend: '잔량 처리',
      CARRY_OVER: '이월',
      WRITE_OFF: '소멸',
      /* 서버가 이월 W/O 를 만들지 않는다 — 고르기만 하면 잔량이 다시 편성될 것으로 오해한다. */
      carryOverNote: (menuPath: string): string =>
        `이월 MES W/O 는 자동으로 만들어지지 않습니다. ${menuPath}에서 새로 편성해 주세요.`,
    },
    reason: {
      label: '변동 사유',
      placeholder: '사유를 선택해 주세요.',
      empty:
        '고를 수 있는 변동 사유가 없어 마감할 수 없습니다. 시스템 관리자에게 사유 등록을 요청해 주세요.',
      prefilled: 'LOT 마감 때 고른 사유입니다. 바꿀 수 있습니다.',
    },
    /** 소멸을 골랐을 때만 — 소멸은 아무 자원도 만들지 않아 이유가 여기와 처분 코드에만 남는다. */
    remarks: {
      label: '소멸 사유(비고)',
      placeholder: '잔량을 소멸 처리하는 이유',
      help: '소멸은 다른 전표를 만들지 않습니다. 이유를 남기면 마감 비고로 저장됩니다.',
    },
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
    reasonPlaceholder: '종료 사유를 입력해 주세요',
    reasonHelp: '처리자와 종료 사유가 이력에 남습니다.',
    reasonRequired: '강제 종료 사유를 입력해 주세요.',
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
    lead: '이 MES W/O 실적을 작업일과 교대별로 모았습니다. 작업일은 교대가 시작한 공장 날짜(야간은 전날)이고, 수량은 정정을 반영한 값입니다.',
    loadFailedTitle: '일자별 실적을 불러오지 못했습니다',
    loadFailed: '마감 입력은 그대로 쓸 수 있습니다. 다시 시도해 주세요.',
    refetchFailed:
      '일자별 실적을 새로 불러오지 못해 이전에 불러온 표를 보이고 있습니다. 다시 시도해 주세요.',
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
  /**
   * 최종 마감(피처 017 · 020 · screens/W-02-05 노트 · 020 시안 ②③). 최종 마감하면 자재 LOT ↔ 생산 LOT 매칭을 한 번에
   * 만들고 그 뒤 투입·실적·실적 정정·불량을 받지 않는다. 020: 대조 대상 W/O 는 품목마다 기대 소모와 실제 소모가 같고
   * 투입 확인 안 된 자재 LOT 이 없어야 최종 마감된다 — 맞추는 수단이 현장 반납·사용 후 폐기·채움·투입 확인 기록이다.
   */
  finalClose: {
    pane: '최종 마감',
    loading: '최종 마감 미리보기를 불러오는 중입니다.',
    loadFailed: '최종 마감 미리보기를 불러오지 못했습니다. 다시 시도해 주세요.',
    chips: {
      notFinalized: '최종 마감 전',
      finalized: '최종 마감됨',
      notReconciled: '대조 안 함',
      /** 피처 018 FR-014 — 칸 이름 「자재 투입 스캔」(옛 「투입 스캔 사용」). */
      scanProcess: '자재 투입 스캔 공정',
    },
    /** 확인 대화 본문·대조 대상 아닌 W/O 의 첫 줄. */
    lead: '최종 마감하면 자재 LOT 과 생산 LOT 이 연결되고, 이 작업지시는 더 이상 수정할 수 없습니다.',
    /** 대조 대상 W/O 구역 첫 줄(020 시안 ②). */
    reconcileLead:
      '품목마다 실적 기준 소요량과 실제 사용량(출고 − 반납 − 사용 후 폐기 + 채움)이 같아야 최종 마감할 수 있습니다. 최종 마감하면 출고 순서대로 자재 LOT 과 생산 LOT 이 연결되고, 이 작업지시는 더 이상 수정할 수 없습니다.',
    columns: {
      material: '자재',
      expected: '기대 소모',
      issued: '출고',
      /** 이관(서버 #1325) — 다른 작업지시에서 이관 받은 양 · 다른 작업지시로 이관한 양. 이관이 있는 작업지시에만 칸이 생긴다. */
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
      remaining: '남은 양',
      input: '투입',
      actions: '처리',
    },
    unit: (uom: string): string => `단위 ${uom}`,
    judgements: {
      MATCH: '일치',
      SURPLUS: (qty: string): string => `남음 ${qty}`,
      SHORTAGE: (qty: string): string => `모자람 ${qty}`,
      UOM_UNCONVERTIBLE: '환산 불가',
      NOT_RECONCILED: '반제품 · 대조 안 함 (자재 투입 스캔 기준)', // ui-check-ignore: C-13 승인 시안 문구(020 mockups ② · 018 시안 ② 이름 바꿈)
    },
    inputStates: { SCANNED: '스캔', CONFIRMED: '관리자 확인', FILLED: '채움', NONE: '확인 안 됨' },
    toggle: {
      expand: (item: string): string => `${item} 자재 LOT 펼치기`,
      collapse: (item: string): string => `${item} 자재 LOT 접기`,
    },
    /** 매칭 방식 이름 — 추적 화면(W-02-13·W-02-14)과 같은 말. */
    methods: { INPUT: '투입 스캔 순서', ISSUE: '출고 순서' },
    values: {
      qty: (qty: string, uom: string): string => `${qty} ${uom}`,
    },
    /** 대조 막힘(빨강) — 서버 미리보기 `blockers[]` 코드마다. */
    reconcileBlockers: {
      mismatchTitle: '자재 수량이 실적과 맞지 않습니다',
      mismatchDetail:
        '남은 자재는 현장 반납이나 사용 후 폐기로, 모자란 자재는 채움으로 수량을 맞춰 주세요.',
      unconvertible: (item: string): string =>
        `품목 ${item}의 BOM 단위를 재고 단위로 환산할 수 없습니다. 품목 단위 환산을 먼저 등록해 주세요.`,
      inputTitle: '투입 확인되지 않은 자재 LOT 이 있습니다',
      inputDetail: (lotNos: string): string =>
        lotNos === ''
          ? '사용하지 않은 LOT 은 반납하거나 폐기하고, 사용한 LOT 은 투입 확인해 주세요.' // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
          : `사용하지 않은 LOT 은 반납하거나 폐기하고, 사용한 LOT 은 투입 확인해 주세요. (${lotNos})`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
    },
    /** 대조 대상이 아닌 W/O(020 전 배포 · 연동). */
    notTarget: {
      legacy:
        '이 작업지시는 소모 대조 기능이 생기기 전에 배포되어 대조 없이 최종 마감됩니다.',
      tracking:
        '추적 시스템과 연동된 작업지시라 소모를 대조하지 않습니다. 마감 보고를 받으면 최종 마감까지 자동으로 처리됩니다.',
    },
    auto: (days: number, date: string): string =>
      `POP 마감 후 ${String(days)}일(공장 설정)이 지나면 ${date}에 자동으로 최종 마감됩니다.`,
    autoDateOnly: (date: string): string => `${date}에 자동으로 최종 마감됩니다.`,
    autoBlocked: (date: string): string =>
      `소모가 맞지 않으면 ${date} 자동 최종 마감에서 이 작업지시는 제외됩니다.`,
    /** 반제품 투입 부족도 막힐 때(피처 018 · 시안 ② 시안 가정). */
    autoBlockedWip: (date: string): string =>
      `소모가 맞지 않거나 반제품 투입이 모자라면 ${date} 자동 최종 마감에서 이 작업지시는 제외됩니다.`,
    blockers: {
      openSession: (count: number): string =>
        `아직 끝나지 않은 작업(중단 포함)이 ${String(count)}건 있어 최종 마감할 수 없습니다. 해당 단말에서 작업을 종료한 뒤 다시 확인해 주세요.`,
    },
    action: '최종 마감',
    noPermission: '최종 마감 권한이 없습니다. 관리자에게 권한을 요청해 주세요.',
    /** 줄 단추(020 시안 ② 「정한 것」 ① — 줄마다 그 줄에 맞는 것만). */
    rowActions: {
      fieldReturn: '현장 반납',
      scrap: '사용 후 폐기',
      inputConfirm: '투입 확인',
      fill: (qty: string): string => `채움 ${qty}`,
      on: (action: string, target: string): string => `${target} ${action}`,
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
        /** 남은 생산 LOT 을 재고로 되돌린 기록(서버 #1286 · #1287). 이 화면이 등록하지는 않고 목록에서 읽기만 한다. */
        PRODUCTION_LOT_RETURN: '생산 LOT 되돌림',
        /** 남은 자재 LOT 을 같은 라인의 다음 작업지시로 이관한 기록(서버 #1325). POP 반납 처리 화면이 등록한다. */
        TRANSFER: '이관',
      },
      /** 이관 줄 가운데 이 작업지시가 받은 것의 종류 이름 — 보낸 것(「이관」)과 가른다. */
      kindReceived: '이관 받음',
      transferTo: (workOrderNo: string): string => `받은 작업지시 ${workOrderNo}`,
      transferFrom: (workOrderNo: string): string => `보낸 작업지시 ${workOrderNo}`,
      empty: '등록한 기록이 없습니다.',
      cancelled: '취소됨',
      stockPosted: '재고 차감',
      stockPostedAt: (location: string): string => `재고 차감 · ${location}`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
      stockUnconfirmed: '재고 미확인',
      pop: (terminal: string, worker: string): string =>
        worker === '' ? `POP ${terminal}` : `POP ${terminal} · ${worker}`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
      createdBy: (at: string, by: string): string => (by === '' ? at : `${at} · ${by}`), // ui-check-ignore: C-13 승인 시안 문구(020 mockups ②)
      cancel: '취소',
      cancelOf: (kind: string, lot: string): string => `${lot} ${kind} 기록 취소`,
      note: 'POP 에서 등록한 현장 반납과 이관도 여기 보입니다. 창고 반납 입고는 LOT 표의 창고 반납 칸에만 보입니다.',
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
        available: '반납할 수 있는 양',
        qty: (uom: string): string => `반납 수량 (${uom})`,
        hint: '재고는 바뀌지 않습니다. 이 작업지시 소모 계산에서만 반납으로 잡힙니다. 자재를 창고로 보내면 창고가 반납 입고로 받습니다.',
      },
      scrap: {
        title: '사용 후 폐기 등록',
        available: '폐기할 수 있는 양',
        qty: (uom: string): string => `폐기 수량 (${uom})`,
        reasonHint: '자유 입력, 500자까지. 예: 공정 중 오염, 시험 가공에 씀',
        ledgerNote: '재고 원장에는 남지 않습니다(재고는 이미 출고로 빠졌습니다).',
      },
      fill: {
        title: '채움 등록',
        materialValue: (code: string, name: string, shortage: string): string =>
          `${code} ${name} · 모자람 ${shortage}`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ③)
        lotPlaceholder: '자재 LOT 번호를 스캔하거나 입력해 주세요',
        lotHint: '스캔하거나 번호를 입력합니다. 같은 품목의 자재 LOT 만 받습니다.',
        lotFind: 'LOT 확인',
        lotNotFound: '그 번호의 LOT 이 없습니다.',
        lotLookupFailed: 'LOT 을 확인하지 못했습니다. 다시 시도해 주세요.',
        lotRequired: '자재 LOT 을 확인해 주세요.',
        balance: '줄일 곳',
        balanceAvailable: (qty: string): string => `쓸 수 있는 양 ${qty}`,
        balanceHint: '고르지 않으면 생산 창고 재고부터 줄입니다.',
        balanceUnknown: '창고 확인 안 됨',
        noBalance: '이 LOT 의 재고가 없습니다. 등록하면 재고 확인을 한 번 더 묻습니다.',
        qty: (uom: string): string => `채움 수량 (${uom})`,
        qtyHint: (qty: string): string => `모자란 양 ${qty} 까지`,
      },
      inputConfirm: {
        title: '투입 확인 등록',
        processValue: '자재 투입 스캔',
        remaining: '남은 양',
        remainingValue: (qty: string): string => `${qty} · 투입 스캔 없음`, // ui-check-ignore: C-13 승인 시안 문구(020 mockups ③)
        reasonHint:
          '이 LOT 을 실제로 썼을 때만 등록해 주세요. 쓰지 않았으면 반납하거나 사용 후 폐기해 주세요. 스캔 기록과 구분해 남고, 재고는 바뀌지 않습니다.',
      },
      stockConfirm: {
        title: '재고 확인',
        body: '실제 재고가 확인되지 않습니다. 그래도 등록하시겠습니까?',
        detail: (lot: string, available: string, qty: string): string =>
          `${lot} 쓸 수 있는 양 ${available}, 채움 ${qty}. 등록하면 재고는 줄이지 않고(있는 만큼도 줄이지 않음) 재고 미확인으로 기록만 남깁니다.`,
        detailUnknown: (lot: string, qty: string): string =>
          `${lot} 채움 ${qty}. 등록하면 재고는 줄이지 않고(있는 만큼도 줄이지 않음) 재고 미확인으로 기록만 남깁니다.`,
        cancel: '취소',
        confirm: '등록',
      },
      cancelRecord: {
        title: (kind: string): string => `${kind} 기록을 취소할까요?`,
        fillPosted: (qty: string): string =>
          `줄였던 재고 ${qty} 를 되돌립니다(원 업무일로 되돌림 기록).`,
        fillUnconfirmed: '재고 미확인 채움은 기록만 취소합니다.',
        keep: '취소한 기록은 지우지 않고 취소됨으로 남습니다.',
        close: '닫기',
        confirm: '기록 취소',
        failed: '기록을 취소하지 못했습니다. 다시 시도해 주세요.',
      },
      saved: (kind: string, lot: string): string => `${lot} ${kind} 기록을 등록했습니다.`,
      cancelled: (kind: string, lot: string): string => `${lot} ${kind} 기록을 취소했습니다.`,
    },
    done: {
      finalizedAt: '최종 마감 일시',
      finalizedBy: '최종 마감한 사람',
      method: '방식',
      /** 한 사람이 없는 최종 마감 — 자동·연동·배포 전. */
      by: { AUTO: '자동', TRACKING: '연동', LEGACY: '배포 전 마감' },
      byMethod: { MANUAL: '관리웹', AUTO: '자동', TRACKING: '연동', LEGACY: '배포 전 마감' },
      unknown: '확인할 수 없음',
      note: (method: string): string =>
        `매칭 방식 ${method} · 정확도 추정. 추적 화면에서 볼 수 있습니다.`, // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
      after:
        '최종 마감 뒤에는 투입·실적·실적 정정·불량을 받지 않습니다. 늦은 반납은 받지만 이 작업지시에 붙지 않습니다.', // ui-check-ignore: C-13 승인 시안·화면 노트 문구(017 screens/W-02-05)
    },
    dialog: {
      title: (workOrderNo: string): string => `${withObject(workOrderNo)} 최종 마감할까요?`,
      alsoClose: '마감도 함께 합니다.',
      summary: (method: string, lotCount: number, productionLots: string): string =>
        `${withTo(method)} 자재 LOT ${String(lotCount)}개를 생산 LOT ${productionLots}에 연결합니다.`,
      noProductionLots: '생산 LOT 이 없어 연결할 자재 LOT 이 없습니다.',
      /** 생산 LOT 은 있는데 이을 LOT 이 하나도 없을 때 — 「LOT 0개를 잇습니다」 대신. */
      nothingToLink: (productionLots: string): string =>
        `생산 LOT ${productionLots}에 연결할 자재 LOT 이 없습니다.`,
      semi: (item: string): string =>
        `${withTopic(item)} 앞 공정 반제품이라 투입 스캔 기록으로 연결합니다.`,
      previewUnavailable: '미리보기를 불러오지 못해 연결할 LOT 수를 표시할 수 없습니다.',
      cancel: '취소',
      confirm: '최종 마감',
    },
    success: (workOrderNo: string): string => `${withObject(workOrderNo)} 최종 마감했습니다.`,
    closeAndFinalize: '마감하고 최종 마감',
    /* 마감 전 상세에서는 막힘 제목만 보이고 맞추는 방법은 이 한 줄로 — 맞추기는 마감 뒤 최종 마감 구역에서만 된다(사용자 지시 2026-12-10, 같은 안내 두 번 금지). */
    closeAndFinalizeBlocked:
      '지금은 작업지시 마감만 할 수 있습니다. 마감한 뒤 최종 마감에서 처리해 주세요.',
    closeAndFinalizeNote: '최종 마감하면 이 작업지시는 더 이상 수정할 수 없습니다.',
    /**
     * 반제품 대조(피처 018 FR-008a~c · 시안 ③ 소모 대조표 아래 따로 작은 표 · ④ 투입 확인 수량 처음 값). 숫자는 서버
     * 미리보기 `wipReconcile` 그대로다.
     */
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
      /** 품목 칸 둘째 줄 「하우징 조립품 A, 공정 10 P10 가공, 단위 EA」. */
      sourceDetail: (itemName: string, operation: string, uom: string): string =>
        `${itemName}, 공정 ${operation}, 단위 ${uom}`,
      shortage: (qty: string): string => `부족 ${qty}`,
      match: '일치',
      over: (qty: string): string => `일치 (투입 +${qty})`,
      unconvertible: '단위를 바꿀 수 없는 투입이 있습니다',
      notTarget: {
        legacy:
          '이 작업지시는 반제품 대조 기능이 생기기 전에 배포되어 반제품 투입을 대조하지 않습니다. 최종 마감 때 앞 공정 반제품을 생산 순서대로 연결합니다.',
        tracking:
          '추적 시스템과 연동된 작업지시라 반제품 투입을 대조하지 않습니다. 마감 보고를 받으면 최종 마감까지 자동으로 처리됩니다.',
      },
      blockerTitle: (qty: string): string => `반제품 투입 부족 ${qty}`,
      blockerDetail: (qty: string): string =>
        `반제품 투입이 실적보다 ${qty} 모자랍니다. 반제품 투입 확인으로 채운 뒤 최종 마감해 주세요.`,
      confirmAction: '반제품 투입 확인',
      /** [반제품 투입 확인] 창. */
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
          remaining: '남은 수량',
        },
        pickLot: (lotNo: string): string => `${lotNo} 고르기`,
        loading: '반제품 후보를 불러오는 중입니다.',
        loadFailed: '반제품 후보를 불러오지 못했습니다.',
        empty: '넣을 수 있는 반제품이 없습니다',
        emptyDay: (day: string): string =>
          `${day} 에 만든 반제품이 없습니다. 생산일을 비우면 전체를 봅니다.`,
        truncated: '200건까지만 보입니다. 생산일로 좁히세요.',
        pickFirst: '반제품 LOT 을 고르세요.',
        qty: (uom: string): string => `투입 수량 (${uom})`,
        qtyHint: (remaining: string, shortage: string): string =>
          `남은 ${remaining} 까지, 부족 ${shortage}`,
        over: (remaining: string): string => `남은 수량을 넘습니다 (남은 ${remaining})`,
        reason: '사유',
        reasonHint: '실제로 이 LOT 을 이 작업지시에 넣었을 때만 등록해 주세요. 500자까지.',
        reasonTooLong: '사유는 500자까지 적을 수 있습니다.',
        reasonRequired: '사유를 입력해 주세요',
        nextNote: '다음 단계에서 한 번 더 확인합니다',
        cancel: '취소',
        next: '다음',
      },
      /** 등록 전 다시 확인(K-1 — 취소 오퍼레이션이 없다). */
      recheck: {
        title: '이대로 등록할까요?',
        lot: '반제품 LOT',
        producedOn: '생산일, W/O',
        producedOnValue: (day: string, workOrderNo: string): string => `${day}, ${workOrderNo}`,
        qty: '투입 수량',
        qtyValue: (qty: string, before: string, after: string): string =>
          `${qty} (남은 ${before} → ${after})`,
        shortage: '반제품 부족',
        shortageValue: (before: string, after: string): string => `${before} → ${after}`,
        reason: '사유',
        irreversibleTitle: '등록하면 취소할 수 없습니다.',
        irreversible:
          '잘못 넣었으면 LOT 현황에서 그 반제품 LOT 을 조정해야 하고, 이 작업지시의 계보에는 남습니다.',
        back: '뒤로',
        submit: '등록',
      },
      saved: (lotNo: string, qty: string): string => `${lotNo} ${qty} 반제품 투입을 등록했습니다.`,
      failed: '반제품 투입을 등록하지 못했습니다. 다시 시도해 주세요.',
    },
    /** 서버가 문구를 주지 않았을 때만 쓴다 — 있으면 서버 문구를 그대로 보인다. */
    errors: {
      ALREADY_FINALIZED: '이미 최종 마감된 작업지시입니다.',
      OPEN_SESSION_EXISTS: '아직 끝나지 않은 작업이 있어 최종 마감할 수 없습니다.',
      FINAL_CLOSE_BLOCKED:
        '자재 수량이 실적과 맞지 않거나 투입 확인되지 않은 자재 LOT 이 있어 최종 마감할 수 없습니다.',
      failed: '최종 마감하지 못했습니다. 다시 시도해 주세요.',
    },
  },
} as const;
