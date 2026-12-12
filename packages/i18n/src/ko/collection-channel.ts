export const collectionChannel = {
  title: '수집 채널 매핑 관리',
  optionsTruncated: '선택 목록이 일부만 표시됩니다. 찾는 값이 없으면 담당자에게 알려 주세요.',
  optionsLoadFailed: '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.',
  equipment: {
    paneTitle: '설비 목록',
    searchLabel: '설비 검색',
    searchPlaceholder: '설비번호 또는 설비명',
    plantAll: '전체 공장',
    loading: '설비 목록을 불러오는 중',
    emptyTitle: '등록된 설비가 없습니다',
    emptyDescription: '설비를 등록하면 여기에 나타납니다.',
    noMatchTitle: '조건에 맞는 설비가 없습니다',
    noMatchDescription: '조건을 줄이거나 초기화한 뒤 다시 조회하세요.',
    truncated: (shown: number, total: number): string =>
      `전체 ${total}건 중 ${shown}건을 표시합니다. 조건을 좁혀 조회하세요.`,
    selectLabel: (code: string, name: string): string => `${code} ${name}의 수집 채널 보기`,
  },
  channels: {
    paneTitle: '채널 매핑',
    detailRegion: '채널 매핑 상세',
    paneOf: (code: string, name: string): string => `${code} · ${name}의 수집 채널`,
    noEquipmentTitle: '설비를 고르세요',
    noEquipmentDescription: '왼쪽에서 설비를 고르면 그 설비의 수집 채널이 나타납니다.',
    loading: '수집 채널 목록을 불러오는 중',
    emptyTitle: '등록된 수집 채널이 없습니다',
    emptyDescription: '이 설비에서 받을 신호를 채널로 등록하면 여기에 나타납니다.',
    noMatchTitle: '조건에 맞는 수집 채널이 없습니다',
    noMatchDescription: '조건을 줄이거나 초기화한 뒤 다시 보세요.',
    unmappedOnly: '미매핑만 보기',
    unmappedSummary: (count: number): string =>
      `대상 검사 항목이 없는 채널이 ${count}개 있습니다. 이 채널로 들어오는 값은 저장되지 않고 버려집니다.`,
    unmappedSummaryTitle: '받아도 쓰이지 않는 채널이 있습니다',
    unmappedOnLoadedOnly:
      '미매핑 조건은 지금 불러온 목록에만 적용됩니다. 잘린 부분에 미매핑 채널이 더 있을 수 있으니 조건을 좁혀 조회하세요.',
    listTruncated: (shown: number, total: number): string =>
      `전체 ${total}건 중 ${shown}건을 표시합니다.`,
    mayHaveMore: (shown: number): string => `${shown}건을 표시합니다. 더 있을 수 있습니다.`,
  },
  scope: {
    columnHeader: '조건',
    all: '전체',
    itemLabel: '품목 조건',
    processLabel: '공정 조건',
    anyOption: '전체 (조건 없음)',
    note: '비우면 전체입니다 — 이 설비의 이 채널은 언제나 그 항목으로 갑니다.',
    join: ' / ',
    entry: (axisLabel: string, valueLabel: string): string => `${axisLabel} ${valueLabel}`,
    item: '품목',
    process: '공정',
  },
  fields: {
    activation: '사용',
    plant: '공장',
    equipment: '설비',
    equipmentCode: '설비번호',
    equipmentName: '설비명',
    channelKey: '채널명',
    signalName: '신호 이름',
    unit: '단위',
    inspectionItem: '대상 검사 항목',
    isActive: '사용',
    notRecorded: '기록 없음',
  },
  mapping: {
    unmapped: '미매핑',
    mapped: '연결됨',
    itemLabel: (code: string, name: string): string => `${code} · ${name}`,
    nameUnavailable: '연결된 검사 항목의 이름이 오지 않은 줄이 있습니다 — 연결 여부만 표시합니다.',
  },
  warnings: {
    summaryTitle: '짚어야 할 매핑이 있습니다',
    staleRevisionChip: '이전 Rev',
    staleRevision: (count: number): string =>
      `이전 Rev 의 검사 항목에 이어 둔 채널이 ${count}개 있습니다. 새 Rev 의 어느 항목에 해당하는지는 사람만 알 수 있어 화면이 옮기지 않습니다.`,
    staleRevisionRow: (revision: number | null): string =>
      revision === null ? '이전 Rev 의 검사 항목입니다.' : `Rev ${revision} 의 검사 항목입니다.`,
    unitMismatchChip: '단위 불일치',
    unitMismatch: (count: number): string =>
      `채널의 단위와 검사 항목의 단위가 다른 채널이 ${count}개 있습니다. 값을 자동으로 바꾸지 않으니 보내는 쪽이나 항목 정의를 맞춰 주세요.`,
    unitMismatchRow: (channelUnitCode: string, itemUnitCode: string): string =>
      `이 채널은 ${channelUnitCode}로 받고 검사 항목은 ${itemUnitCode}를 씁니다.`,
  },
  actions: {
    addChannel: '채널 추가',
    importFromLog: '수신 로그에서 가져오기',
  },
  importLog: {
    title: '수신 로그에서 가져오기',
    loading: '최근 수신 신호를 불러오는 중',
    noObservationsReason:
      '수신 로그에서 가져오기는 이 설비에서 받은 기록이 있어야 쓸 수 있습니다. 아직 들어온 신호가 없습니다.',
    emptyTitle: '고를 신호가 없습니다',
    emptyDescription: '아직 잇지 않은 신호가 없습니다. 전체를 보려면 조건을 끄세요.',
    unmappedOnly: '아직 잇지 않은 것만',
    alreadyMapped: '이미 등록됨',
    loadFailed: '최근 수신 신호를 불러오지 못했습니다.',
    confirm: '고른 신호를 채널로 만들기',
    selectedCount: (count: number): string => `${String(count)}건 선택`,
    resultTitle: '가져오기 결과',
    createdCount: (count: number): string => `${String(count)}건을 채널로 만들었습니다.`,
    failedCount: (count: number): string =>
      `${String(count)}건은 만들지 못했습니다. 아래에 남겨 두었으니 다시 시도하거나 손으로 등록하세요.`,
    failedRow: (channelKey: string, reason: string): string => `${channelKey} — ${reason}`,
    unknownReason: '알 수 없는 이유로 실패했습니다.',
    fields: {
      channelKey: '신호 이름',
      lastValue: '최근 값',
      observedAt: '받은 일시',
    },
    notRecorded: '기록 없음',
  },
  form: {
    createTitle: '수집 채널 등록',
    editTitle: '수집 채널 수정',
    unitPlaceholder: '단위를 선택하세요',
    channelKeyPlaceholder: '채널명을 입력하세요',
    signalNamePlaceholder: '신호 이름을 입력하세요',
    equipmentFixed: (code: string, name: string): string => `${code} · ${name}`,
  },
  itemPicker: {
    legend: '대상 검사 항목',
    planLabel: '검사 기준',
    versionLabel: '검사 기준 버전',
    itemLabel: '검사 항목',
    planPlaceholder: '검사 기준을 선택하세요',
    versionPlaceholder: '버전을 선택하세요',
    itemPlaceholder: '검사 항목을 선택하세요',
    versionOption: (planVersion: number, statusLabel: string): string =>
      `Rev ${String(planVersion)} · ${statusLabel}`,
    unmapAction: '연결 해제',
    legendInfo: '검사 항목을 이어 두지 않으면 이 채널로 들어오는 값은 저장되지 않고 버려집니다.',
    mappedUnknown:
      '검사 항목이 이어져 있습니다. 어느 항목인지는 이 화면에서 확인할 수 없으니, 확인하려면 아래에서 다시 고르세요.',
    noVersions: '이 검사 기준에는 아직 버전이 없습니다.',
    noItems: '이 버전에는 아직 검사 항목이 없습니다.',
    plansLoadFailed: '검사 기준 목록을 불러오지 못했습니다.',
    versionsLoadFailed: '버전 목록을 불러오지 못했습니다.',
    itemsLoadFailed: '검사 항목 목록을 불러오지 못했습니다.',
  },
  unitMatch: {
    mismatchTitle: '단위가 서로 다릅니다',
    mismatch: (channelUnitCode: string, itemUnitCode: string): string =>
      `이 채널은 ${channelUnitCode}로 받고 고른 검사 항목은 ${itemUnitCode}를 씁니다. 값을 자동으로 바꾸지 않으니, 보내는 쪽이나 항목 정의를 맞춰 주세요.`,
    unknown:
      '고른 검사 항목의 단위를 확인하지 못해 이 채널의 단위와 견주지 못했습니다. 저장은 되지만 단위가 맞는지 직접 확인하세요.',
  },
  activation: {
    deactivateAction: '사용 중지',
    resumeAction: '사용 재개',
    deactivateLabel: (channelKey: string): string => `${channelKey} 사용 중지`,
    resumeLabel: (channelKey: string): string => `${channelKey} 사용 재개`,
    deactivateTitle: '채널 사용 중지',
    resumeTitle: '채널 사용 재개',
    deactivateCaption: '사용 중지 대상',
    resumeCaption: '사용 재개 대상',
    deactivateQuestion: '이 채널의 사용을 중지하시겠습니까?',
    resumeQuestion: '이 채널의 사용을 재개하시겠습니까?',
    deactivateImpact:
      '사용 중지하면 이 채널이 목록에서 빠집니다. 채널과 이어 둔 검사 항목은 지워지지 않습니다.',
    deactivateReversible:
      '지우는 것이 아니라 끄는 것입니다. 「미사용 포함」을 켜면 다시 찾아 켤 수 있습니다.',
    resumeImpact: '다시 켜면 이 채널이 목록에 돌아옵니다. 이어 둔 검사 항목도 그대로입니다.',
  },
  actionReasons: {
    importNeedsObservations:
      '수집 채널 등록은 손으로도 할 수 있습니다. 아래 「채널 추가」를 쓰세요.',
    equipmentFixed: '설비는 왼쪽에서 고른 것으로 정해지며 이 창에서 옮길 수 없습니다.',
    channelKeyFixed: '채널명은 등록할 때 정해지며 나중에 바꿀 수 없습니다.',
  },
  validation: {
    required: '필수 항목입니다.',
    channelKeyBlank: '공백만으로는 채널명을 만들 수 없습니다.',
    duplicateScope: (channelKey: string): string =>
      `이 설비의 ${channelKey} 채널에 품목·공정 조건이 같은 매핑이 이미 있습니다. 조건을 다르게 하거나 그 매핑을 고치세요.`,
  },
  values: {
    active: '사용 중',
    inactive: '미사용',
  },
} as const;
