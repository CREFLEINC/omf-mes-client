import { named } from '../named';

export const workStart = {
  title: '작업지시 목록',

  worker: {
    title: '작업자',
    fieldLabel: '사번',
    keypadLabel: '사번 숫자 키패드',
    backspace: '한 글자 삭제',
    clear: '전체 삭제',
    confirm: '확인',
    cancel: '취소',
    checking: '확인 중',
    empty: '사번이 입력되지 않았습니다.',
    emptyHint: '사번을 입력해야 작업지시를 선택할 수 있습니다.',
    open: '사번 입력',
    dialogTitle: '사번 입력',

    unknown: '이 공장에 등록되지 않은 사번입니다. 사번을 다시 입력해 주세요.',
    inactive: '재직 중이 아닌 사번입니다. 사번을 다시 입력해 주세요.',
    lookupFailed: '사번을 확인하지 못했습니다. 다시 시도해 주세요.',
    retry: '다시 시도',
  },

  coWorkers: {
    title: '작업자',
    count: (count: number, max: number): string => `${String(count)}/${String(max)}`,
    main: '정',
    sub: '부',
    name: (workerName: string, workerNo: string): string => named(workerName, workerNo),
    add: '+ 부 작업자',
    remove: (name: string): string => `${name} 제외`,
    dialogTitle: '부 작업자 추가',
    cancel: '취소',
    confirm: '추가',
    duplicate: '이미 등록된 작업자입니다.',
    otherPlant: '다른 공장 작업자는 추가할 수 없습니다.',
    failed: '작업자를 변경하지 못했습니다. 다시 시도해 주세요.',
    loadFailed: '작업자를 불러오지 못했습니다. 작업지시를 다시 선택해 주세요.',
    unknown: '이름 미등록',
    added: (workerNo: string): string => `부 작업자를 추가했습니다 (사번 ${workerNo}).`,
  },

  list: {
    title: '작업지시',
    kindLabel: '작업지시 보기',
    kindAll: '전체',
    kindEmergency: '긴급',
    emergencyScope: '모든 설비의 긴급 작업지시입니다.',
    emergencyEmpty: '긴급 작업지시가 없습니다.',
    emergencyEmptyHint: '긴급 작업지시는 관리웹 긴급 작업지시 발행 메뉴에서 발행합니다.',
    equipmentLabel: '설비',
    defaultOption: (equipment: string): string => `기본 설비: ${equipment}`,
    allOption: '전체 설비',
    resetToDefault: '기본 설비로',
    scopeEquipmentUnknown: '단말 설비',

    select: (workOrderNo: string): string => `${workOrderNo} 선택`,
    caption: '진행할 수 있는 작업지시',

    status: {
      released: '대기',
      inProgress: '진행',
      suspended: '중단',
    },
    emergencyBadge: '긴급',
    reworkBadge: '재작업',
    unassignedEquipmentBadge: '설비 미지정',
    shiftMismatchBadge: '시간 확인',

    goodLabel: '양품 수량',
    orderLabel: '계획 수량',
    plannedStart: '계획 시작일시',
    progress: (good: string, order: string, uom: string | null): string =>
      `${good} / ${order}${uom === null ? '' : ` ${uom}`}`,

    empty: (equipment: string): string => `${equipment}에 배포된 작업지시가 없습니다.`,
    emptyHint: '설비에서 전체 설비를 선택하면 다른 설비의 작업지시가 표시됩니다.',
    emptyOther: (equipment: string): string => `${equipment}에 배포된 작업지시가 없습니다.`,
    emptyAll: '진행할 수 있는 작업지시가 없습니다.',
    loading: '작업지시를 불러오는 중입니다.',
    loadError: '작업지시를 불러오지 못했습니다. 다시 시도해 주세요.',
    retry: '다시 시도',

    equipmentUnknown:
      '이 단말의 설비를 확인하지 못했습니다. 설비에서 전체 설비를 선택하면 진행할 수 있습니다.',
  },

  side: {
    title: '작업 확인',
  },

  selection: {
    title: '선택한 작업지시',
    workOrder: '작업지시',
    remaining: '잔량',
    process: '공정',
    plannedStart: '계획 시작일시',
    equipment: '설비',
    emptyTitle: '작업지시를 선택하세요',
    emptyHint: '왼쪽 목록에서 시작할 작업지시를 선택해 주세요.',
    terminalEquipment: '이 단말 설비',
    assignedEquipment: '작업지시 지정 설비',
    releasedAt: '발행일시',
    bypassTitle: '배정 없음, 점검 통제 우회',
    bypassTitleAssigned: '점검 통제 우회',
    bypassBody: '긴급 작업지시는 배정과 작업 전 점검 없이 진행합니다.',

    otherEquipment: (equipment: string): string =>
      `이 작업지시의 계획 설비는 ${equipment}입니다. 이 설비에서 시작할 수 있습니다.`,
    shiftMismatch: (shift: string, range: string): string =>
      `계획 시간이 ${shift} 교대 시간(${range})과 맞지 않습니다. 작업 시간을 확인해 주세요.`,
  },

  actions: {
    start: '작업 시작',
    resume: '재개',
    restart: '작업 다시 시작',
    checking: '확인 중',
    starting: '시작 중',
    continueToSession: '작업 이어하기',
    reworkResult: '재작업 실적 등록',
    cancelStart: '작업 시작 취소',
    cancellingStart: '취소 중',
  },

  previousWorkOrder: {
    title: (workOrderNo: string): string => `앞 작업지시 마감 ${workOrderNo}`,
    lead: '앞 작업지시를 먼저 마감하세요. 마감하면 선택한 작업이 시작됩니다.',
    confirm: '마감하고 작업 시작',
    startAnyway: '마감하지 않고 작업 시작',
    closed: (workOrderNo: string): string => `${workOrderNo} 작업지시를 마감했습니다.`,
    openTitle: '앞 작업지시 확인',
    notAllowed: (workOrderNo: string): string =>
      `같은 설비의 앞 작업지시 ${workOrderNo}가 아직 마감되지 않았습니다. 이 단말에서는 마감할 수 없으니 관리자에게 알려 주세요.`,
    pendingResults: (workOrderNo: string): string =>
      `앞 작업지시 ${workOrderNo}에 아직 전송되지 않은 실적이 있어 마감할 수 없습니다. 그 작업지시를 열어 실적을 전송한 뒤 마감해 주세요.`,
  },

  shiftWarning: {
    title: '계획 시간 확인',
    question: '그래도 작업을 시작할까요?',
    confirm: '작업 시작',
  },

  scopeWarning: {
    titleEquipment: '계획 설비 확인',
    titleLine: '생산라인 확인',
    otherEquipment: (equipment: string): string => `계획 설비는 ${equipment}입니다.`,
    otherEquipmentUnnamed: '다른 설비에 계획된 작업지시입니다.',
    otherLine: '다른 생산라인에 계획된 작업지시입니다.',
    question: (equipment: string): string => `이 단말의 설비 ${equipment}에서 작업을 시작할까요?`,
    questionHere: '이 단말에서 작업을 시작할까요?',
    confirm: '작업 시작',
  },

  cancelStart: {
    title: '작업 시작 취소',
    body: (workOrderNo: string): string =>
      `${workOrderNo} 작업을 시작 전으로 되돌립니다. 등록한 자재 투입도 함께 취소됩니다. 실적이나 불량 기록이 있으면 취소할 수 없습니다.`,
    confirm: '시작 취소',
  },

  remaining: {
    worker: '사번을 입력해 주세요',
    select: '작업지시를 선택해 주세요',
    ready: '작업을 시작할 수 있습니다',
    resume: '중단한 작업을 재개할 수 있습니다',
    continue: '진행 중인 작업을 이어서 할 수 있습니다',
    restart: '중단한 작업을 새 작업으로 다시 시작할 수 있습니다',
  },

  blocked: {
    unidentified: '단말을 확인하지 못해 진행할 수 없습니다. 단말 등록을 완료한 뒤 다시 열어 주세요',
    processNone:
      '단말에 사용 공정이 등록되지 않아 진행할 수 없습니다. 관리자에게 단말 사용 공정 등록을 요청해 주세요',
    processMultiple:
      '단말에 사용 공정이 여러 개라 작업 시작 권한을 확인할 수 없습니다. 관리자에게 문의해 주세요',
    checking: '단말 권한을 확인하는 중입니다',
    denied:
      '이 공정의 작업 시작 권한이 단말에 등록되지 않아 진행할 수 없습니다. 관리자에게 단말 사용 공정 등록을 요청해 주세요',
    deniedProcess: (processName: string): string =>
      `${processName} 작업 시작 권한이 단말에 등록되지 않아 진행할 수 없습니다. 관리자에게 단말 사용 공정 등록을 요청해 주세요`,
    notStartedElsewhere:
      '시작 전인 작업지시입니다. 작업 시작 권한이 있는 단말에서 시작하면 이 단말에서 이어서 할 수 있습니다',
    heldElsewhere:
      '중단된 작업지시입니다. 작업 시작 권한이 있는 단말에서 재개하면 이 단말에서 이어서 할 수 있습니다',
    unavailable: '단말 권한을 확인하지 못했습니다. 다시 확인해 주세요',
    retry: '다시 확인',

    offline: '연결이 끊겨 작업을 시작할 수 없습니다. 연결되면 목록을 다시 불러옵니다',
  },

  closing: {
    fulfilled: '이 작업지시는 실적 등록이 완료되었습니다. 관리웹에서 마감해 주세요.',
    fulfilledWithOpenSession:
      '실적 등록이 완료되었지만 진행 중인 작업이 있습니다. 진행 중인 작업을 완료한 후 관리웹에서 작업지시를 마감해 주세요.',
    fulfilledHere: (screen: string): string =>
      `이 작업지시는 실적 등록이 완료되었습니다. ${screen} 화면에서 작업지시를 마감해 주세요.`,
    fulfilledHereWithOpenSession: (screen: string): string =>
      `실적 등록이 완료되었지만 진행 중인 작업이 있습니다. 진행 중인 작업을 완료한 후 ${screen} 화면에서 작업지시를 마감해 주세요.`,
  },

  resume: {
    sessionNotFound: '중단한 작업 기록을 찾지 못해 재개할 수 없습니다. 관리자에게 문의해 주세요',
    sessionLookupFailed: '진행 중인 작업을 확인하지 못했습니다. 작업지시를 다시 선택해 주세요',
    checking: '진행 중인 작업을 확인하는 중입니다',
  },

  result: {
    started: (workOrderNo: string): string => `${workOrderNo} 작업을 시작했습니다.`,
    resumed: (workOrderNo: string): string => `${workOrderNo} 작업을 재개했습니다.`,
    restarted: (workOrderNo: string): string => `${workOrderNo} 작업을 다시 시작했습니다.`,
    conflict: '작업지시 상태가 변경되었습니다. 목록을 다시 불러옵니다.',
    notOpened: '점검 결과는 기록되었지만 작업이 시작되지 않았습니다. 작업 시작을 다시 눌러 주세요.',
    startFailed: '작업을 시작하지 못했습니다. 연결을 확인하고 다시 눌러 주세요.',
    resumeFailed: '작업을 재개하지 못했습니다. 연결을 확인하고 다시 눌러 주세요.',
    startCancelled: (workOrderNo: string): string => `${workOrderNo} 작업 시작을 취소했습니다.`,
    cancelStartFailed: '작업 시작을 취소하지 못했습니다. 다시 시도해 주세요.',
  },
} as const;
