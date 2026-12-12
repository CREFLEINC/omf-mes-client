export const workPrecheckGate = {
  title: '작업 전 점검 확인',

  header: {
    equipmentUnknown: '설비 확인 전',
    equipmentLabel: (code: string, name: string): string =>
      `설비 ${name.trim() === '' ? code : name}`,
    workOrderLabel: (workOrderNo: string): string => workOrderNo,
    workerUnset: '사번 미입력',
    workerLabel: (workerNo: string): string => `사번 ${workerNo}`,
  },

  verdict: {
    checking: '점검 이력을 확인하고 있습니다.',

    blockedMissing: '작업을 시작할 수 없습니다',
    blockedMissingDetail: (types: string): string => `${types} 점검 기록이 없습니다.`,

    blockedFailed: '작업을 시작할 수 없습니다',
    blockedFailedDetail: (types: string): string => `${types} 점검에서 불합격이 나왔습니다.`,

    warned: '점검 기록 없이 진행합니다',
    warnedDetail: (types: string): string =>
      `${types} 점검 기록이 없습니다. 진행하면 그 사실이 기록됩니다.`,

    levelBlock: '통제 수준: 차단',
    levelWarn: '통제 수준: 경고',
    scopeSuffix: (scope: string): string => ` (${scope} 정책)`,
    scope: {
      ITEM: '품목',
      PROCESS: '공정',
      PLANT: '공장',
      BUSINESS_UNIT: '사업부',
      ALL: '전사',
    } as Record<string, string>,
    levelUnresolved: '통제 수준: 경고 (적용 정책 없음)',

    recordRetry: '점검 확인은 통과했지만 기록을 남기지 못했습니다',
    recordRetryDetail: '기록이 남아야 작업을 시작할 수 있습니다. 다시 시도해 주세요.',
  },

  history: {
    title: '점검 이력',
    scope: (equipment: string, from: string): string => `설비 ${equipment} · 주기 내(${from}~)`,
    equipmentUnknown: '설비 미확인',

    columnType: '점검 유형',
    columnResult: '판정',
    columnDetail: '언제 · 누가',
    tableCaption: '주기 내 점검 이력',
    none: '없음',
    pass: '합격',
    fail: '불합격',
    entry: (inspectedAt: string, workerNo: string, result: string): string =>
      workerNo.trim() === ''
        ? `${inspectedAt} · ${result}`
        : `${inspectedAt} · 사번 ${workerNo} · ${result}`,

    notTargeted: '이 설비에는 부여된 점검 항목이 없습니다.',

    openBreakdowns: (count: number): string => `이 설비에 처리 중인 고장 ${count}건`,
  },

  guide: {
    title: '무엇을 하면 되나',
    step1: '① 모바일에서 점검을 입력하고 전송합니다.',
    step2: '② 전송되면 이 화면에서 [ 다시 확인 ] 을 누릅니다.',
    emergency: '긴급 작업지시라면 우회할 수 있습니다 (기록이 남습니다).',
    emergencyOnly: '우회하고 시작: 긴급 작업지시에서만 할 수 있습니다.',
    failedNoOverride: '우회하고 시작: 불합격 점검은 우회할 수 없습니다. 설비 담당자에게 알리세요.',
  },

  actions: {
    back: '돌아가기',
    recheck: '다시 확인',
    proceed: '진행',
    override: '우회하고 시작',
    retryRecord: '기록 다시 시도',
    working: '기록하는 중',
  },

  confirm: {
    title: '점검 기록 없이 진행할까요?',
    body: '진행하면 「점검 기록 없이 시작함」이 기록에 남습니다.',
    overrideTitle: '점검을 우회하고 시작할까요?',
    overrideBody: '긴급 작업지시로 우회한 사실이 기록에 남습니다.',
    cancel: '취소',
    confirm: '확인',
  },

  blocked: {
    offline: '연결이 끊겨 점검 이력을 확인할 수 없습니다. 연결이 복구되면 다시 확인하세요.',
    lookupFailed: '점검 이력을 확인하지 못해 시작할 수 없습니다. 다시 시도해 주세요.',
    equipmentUnknown: '이 단말에 연결된 설비를 확인하지 못해 점검을 판정할 수 없습니다.',
    workerMissing: '사번을 확인한 뒤에 판정할 수 있습니다.',
    recordFailed: '판정을 기록하지 못해 시작하지 않았습니다. 다시 시도해 주세요.',
  },
};
