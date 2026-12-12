export const workHoldRegister = {
  title: '작업 중단',

  entry: {
    workOrderLabel: 'W/O',
    workerLabel: '사번',
    workerUnknown: '사번 미확인',
    missingWorkOrder:
      '작업지시를 받지 못했습니다. 작업지시 목록에서 작업지시를 선택한 뒤 들어오세요.',
  },

  band: {
    title: '작업지시 (W/O)',
    process: '공정',
    item: '품목',
    planQty: '계획량',
  },

  session: {
    sectionLabel: '진행 중인 작업',
    empty: '진행 중인 작업이 없습니다.',
    sessionNo: (no: number) => `작업 #${String(no)}`,
    startedLabel: '시작일시',
    elapsedLabel: '경과 시간',
    loading: '진행 중인 작업을 확인하는 중입니다.',
    loadFailed: '진행 중인 작업을 불러오지 못했습니다.',
    none: '진행 중인 작업이 없어 중단을 등록할 수 없습니다. 작업을 먼저 시작하세요.',
    ended: (startScreen: string): string =>
      `작업을 종료했습니다. 이어서 작업하려면 「${startScreen}」 화면에서 작업을 다시 시작하세요.`,
    unknownValue: '확인할 수 없음',
  },

  history: {
    sectionLabel: '작업 기록',
    empty: '기록이 없습니다.',
    loadFailed: '작업 기록을 불러오지 못했습니다.',
  },

  form: {
    sectionLabel: '중단 등록',
    reasonLabel: '중단 사유',
    reasonRequired: '중단 사유를 고르세요.',
    reasonUnknown: '고른 사유를 알 수 없습니다. 목록에서 다시 고르세요.',
    reasonLoading: '중단 사유를 불러오는 중입니다.',
    reasonLoadFailed: '중단 사유 목록을 불러오지 못했습니다.',
    reasonEmpty: '고를 수 있는 중단 사유가 없습니다. 공통코드 관리에서 사유를 등록해야 합니다.',
    reasonTruncated: '사유가 많아 일부만 보이고 있습니다. 찾는 사유가 없으면 관리자에게 알리세요.',
    reasonFromCache:
      '연결이 끊겨 이전에 받아 둔 사유 목록을 보이고 있습니다. 최신이 아닐 수 있습니다.',
    remarksLabel: '비고',
    optional: '(선택)',
    reasonPlaceholder: '중단 사유를 선택하세요',
    reset: '입력 초기화',
    stopAction: '중단 등록',
    resumeAction: '재개',
    alreadyStopped: '이미 중단된 작업입니다. 재개할 수 있습니다.',
  },

  end: {
    action: '작업 종료',
    blocked: '진행 중인 작업만 종료할 수 있습니다. 중단 중이면 먼저 재개하세요.',
    confirmTitle: '작업을 종료할까요?',
    confirmBody: (no: number) =>
      `작업 #${String(no)}을(를) 종료합니다. 종료한 작업은 다시 열 수 없고, 이어서 작업하려면 새로 시작해야 합니다.`,
    keepWorking: '계속 작업',
    confirmAction: '종료',
  },

  outbox: {
    queued: '등록했습니다.',
    offline: '오프라인입니다. 연결되면 자동으로 보냅니다.',
    pending: (count: number) => `미전송 ${String(count)}건`,
    rejected: '서버가 받지 않았습니다.',
    locked: '지금 이 작업에는 기록할 수 없습니다.',
    toWorkStart: (screen: string): string => `「${screen}」으로 가기`,
    stalled: '서버가 계속 받지 않습니다. 등록한 내용은 그대로 남아 있습니다.',
    retryNow: '다시 보내기',
  },

  eventTypes: {
    START: '작업 시작',
    STOP: '중단',
    RESUME: '재개',
    END: '작업 종료',
    CONTROL_OVERRIDE: '통제 우회',
  },

  sessionStatus: {
    RUNNING: '진행',
    STOPPED: '중단',
    ENDED: '종료',
  },

  toast: {
    stopped: '중단을 등록했습니다.',
    resumed: '재개를 등록했습니다.',
    ended: '작업을 종료했습니다.',
  },

  errors: {
    retry: '다시 시도',
  },
} as const;
