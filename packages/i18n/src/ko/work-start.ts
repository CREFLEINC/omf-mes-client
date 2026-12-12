import { named } from '../named';

export const workStart = {
  title: '작업지시 목록',

  worker: {
    title: '작업자',
    fieldLabel: '사번',
    keypadLabel: '사번 숫자 키패드',
    backspace: '한 자 지움',
    clear: '전체 삭제',
    confirm: '확인',
    cancel: '취소',
    checking: '확인 중',
    empty: '사번이 입력되지 않았습니다.',
    emptyHint: '사번을 입력해야 작업지시를 고를 수 있습니다.',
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
    remove: (name: string): string => `${name} 빼기`,
    dialogTitle: '부 작업자 추가',
    cancel: '취소',
    confirm: '추가',
    duplicate: '이미 들어간 작업자입니다.',
    otherPlant: '다른 공장 작업자는 넣을 수 없습니다.',
    failed: '작업자를 바꾸지 못했습니다. 다시 시도해 주세요.',
    loadFailed: '작업자를 불러오지 못했습니다. 작업지시를 다시 골라 주세요.',
    unknown: '이름 미등록',
    added: (workerNo: string): string => `부 작업자 ${workerNo}를 추가했습니다.`,
  },

  list: {
    title: '작업지시',
    kindLabel: '작업지시 보기',
    kindAll: '전체 작업지시',
    kindEmergency: '긴급 작업지시',
    emergencyScope: '모든 설비의 긴급 작업지시입니다.',
    emergencyEmpty: '긴급 작업지시가 없습니다.',
    emergencyEmptyHint: '긴급 작업지시는 관리웹 「긴급 작업지시 발행」에서 발행합니다.',
    equipmentLabel: '설비',
    defaultOption: (equipment: string): string => `기본 설비: ${equipment}`,
    allOption: '전체 설비',
    resetToDefault: '기본 설비로',
    scopeEquipmentUnknown: '단말 설비',

    select: (workOrderNo: string): string => `${workOrderNo} 선택`,
    caption: '진행할 수 있는 작업지시',

    status: {
      released: '미착수',
      inProgress: '진행',
      suspended: '중단',
    },
    emergencyBadge: '긴급',
    reworkBadge: '재작업',
    unassignedEquipmentBadge: '설비 미지정',
    /** 계획 시각이 W/O 교대 시간 밖이다(omf-all-around#484). 막지 않는 주의 칩 — 자세한 말은 「선택한 작업지시」가 한다. */
    shiftMismatchBadge: '시간 확인',

    goodLabel: '양품 수량',
    orderLabel: '계획량',
    plannedStart: '계획 시작일시',
    progress: (good: string, order: string, uom: string | null): string =>
      `${good} / ${order}${uom === null ? '' : ` ${uom}`}`,

    empty: (equipment: string): string => `${equipment}에 배포된 작업지시가 없습니다.`,
    emptyHint: '설비에서 「전체 설비」를 고르면 다른 설비의 작업지시가 보입니다.',
    emptyOther: (equipment: string): string => `${equipment}에 배포된 작업지시가 없습니다.`,
    emptyAll: '진행할 수 있는 작업지시가 없습니다.',
    loading: '작업지시를 불러오는 중입니다.',
    loadError: '작업지시를 불러오지 못했습니다. 다시 시도해 주세요.',
    retry: '다시 시도',

    pageNav: '작업지시 목록 페이지 이동',

    equipmentUnknown:
      '이 단말의 설비를 확인하지 못했습니다. 설비에서 「전체 설비」를 고르면 진행할 수 있습니다.',
  },

  side: {
    title: '작업 확인',
  },

  selection: {
    title: '선택한 작업지시',
    item: '품목',
    process: '공정',
    plannedStart: '계획 시작일시',
    equipment: '설비',
    emptyTitle: '작업지시를 선택하세요',
    emptyHint: '왼쪽 목록에서 시작할 작업지시를 누르세요.',
    terminalEquipment: '이 단말 설비',
    assignedEquipment: '작업지시 지정 설비',
    releasedAt: '발행일시',
    bypassTitle: '배정 없음 · 점검 통제 우회',
    bypassTitleAssigned: '점검 통제 우회',
    bypassBody: '긴급 작업지시는 배정과 작업 전 점검 없이 진행합니다.',

    otherEquipment: (equipment: string): string =>
      `이 작업지시의 계획 설비는 ${equipment}입니다. 이 설비에서 시작할 수 있습니다.`,
    shiftMismatch: (shift: string, range: string): string =>
      `계획 시간이 ${shift} 교대 시간(${range})과 맞지 않습니다. 작업 시간을 확인하세요.`,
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

  shiftWarning: {
    title: '계획 시간 확인',
    question: '그래도 작업을 시작할까요?',
    confirm: '작업 시작',
  },

  cancelStart: {
    title: '작업 시작 취소',
    body: (workOrderNo: string): string =>
      `${workOrderNo} 작업을 시작 전으로 되돌립니다. 등록한 자재 투입도 함께 취소됩니다. 실적·불량 등 기록이 있으면 취소할 수 없습니다.`,
    confirm: '시작 취소',
  },

  remaining: {
    worker: '사번을 입력해 주세요',
    select: '작업지시를 골라 주세요',
    ready: '작업을 시작할 수 있습니다',
    resume: '중단한 작업을 재개할 수 있습니다',
    continue: '진행 중인 작업을 이어서 할 수 있습니다',
    restart: '중단한 작업을 새 작업으로 다시 시작할 수 있습니다',
  },

  blocked: {
    unidentified: '단말을 확인하지 못해 진행할 수 없습니다. 단말 등록을 마친 뒤 다시 열어 주세요',
    processNone:
      '단말에 공정이 등록되지 않아 진행할 수 없습니다. 관리자에게 단말 공정 매핑을 요청해 주세요',
    processMultiple:
      '단말에 공정이 여러 개라 작업 시작 권한을 확인할 수 없습니다. 관리자에게 문의해 주세요',
    checking: '단말 권한을 확인하는 중입니다',
    denied:
      '이 공정의 작업 시작 권한이 단말에 등록되지 않아 진행할 수 없습니다. 관리자에게 단말 공정 매핑을 요청해 주세요',
    deniedProcess: (processName: string): string =>
      `${processName} 작업 시작 권한이 단말에 등록되지 않아 진행할 수 없습니다. 관리자에게 단말 공정 매핑을 요청해 주세요`,
    unavailable: '단말 권한을 확인하지 못했습니다. 다시 확인을 눌러 주세요',
    retry: '다시 확인',

    offline: '연결이 끊겨 작업을 시작할 수 없습니다. 연결되면 목록을 다시 불러옵니다',
  },

  closing: {
    fulfilled: '해당 작업 지시는 실적 등록이 완료되었습니다. 웹에서 마감을 진행해 주세요.',
    fulfilledWithOpenSession:
      '실적 등록이 완료되었지만 진행 중인 작업이 있습니다. 진행 중인 작업을 완료한 후 웹에서 작업지시를 마감해 주세요.',
    fulfilledHere: (screen: string): string =>
      `해당 작업 지시는 실적 등록이 완료되었습니다. ${screen} 화면에서 작업지시를 마감해 주세요.`,
    fulfilledHereWithOpenSession: (screen: string): string =>
      `실적 등록이 완료되었지만 진행 중인 작업이 있습니다. 진행 중인 작업을 완료한 후 ${screen} 화면에서 작업지시를 마감해 주세요.`,
  },

  resume: {
    sessionNotFound: '중단한 작업 기록을 찾지 못해 재개할 수 없습니다. 관리자에게 문의해 주세요',
    sessionLookupFailed: '진행 중인 작업을 확인하지 못했습니다. 작업지시를 다시 골라 주세요',
    checking: '진행 중인 작업을 확인하는 중입니다',
  },

  result: {
    started: (workOrderNo: string): string => `${workOrderNo} 작업을 시작했습니다.`,
    resumed: (workOrderNo: string): string => `${workOrderNo} 작업을 재개했습니다.`,
    restarted: (workOrderNo: string): string => `${workOrderNo} 작업을 다시 시작했습니다.`,
    conflict: '작업지시 상태가 바뀌었습니다. 목록을 새로 불러옵니다.',
    notOpened: '점검 결과는 기록됐지만 작업이 시작되지 않았습니다. 작업 시작을 다시 눌러 주세요.',
    startFailed: '작업을 시작하지 못했습니다. 연결을 확인하고 다시 눌러 주세요.',
    resumeFailed: '작업을 재개하지 못했습니다. 연결을 확인하고 다시 눌러 주세요.',
    startCancelled: (workOrderNo: string): string => `${workOrderNo} 작업 시작을 취소했습니다.`,
    cancelStartFailed: '작업 시작을 취소하지 못했습니다.',
  },
} as const;
