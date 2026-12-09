/** 받침이 있으면 「을」, 없으면 「를」 — 칸 안 흐린 안내에 붙인다. 한글이 아닌 끝 글자는 받침 없음으로 본다. */
const objectJosa = (word: string): string => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? '을' : '를';
};

export const warehouseLocation = {
  title: '창고·Location',
  breadcrumbRoot: '기준정보 관리',
  /* 입고 관리 짜임(사용자 지시 2026-10-29) — 위 조건 상자 · 왼쪽 창고 목록 | 오른쪽 상세. */
  splitter: '끌어서 목록·상세 폭 조절',
  listCollapse: '창고 목록 접기',
  listExpand: '창고 목록 펼치기',
  /** 칸 안 흐린 안내(사용자 지시 2026-11-26 「흐린 문구 추가」). 칸 이름을 받아 만든다. */
  placeholders: {
    enter: (label: string): string => `${label}${objectJosa(label)} 입력하세요`,
    select: (label: string): string => `${label}${objectJosa(label)} 고르세요`,
  },
  panes: {
    filters: '창고 조회 조건',
    list: '창고 목록',
    detail: '창고 상세',
  },
  /** 오른쪽 창의 두 묶음 — 창고 머리와 Location 표(안 B, 사용자 결정 2026-11-24 — 탭을 걷었다). */
  sections: {
    warehouse: '창고 정보',
    location: 'Location',
  },
  actions: {
    addRack: '랙 추가',
    printLabels: '라벨 출력',
    activate: '다시 사용',
    /** 창고 머리 오른쪽 — 창고 정보 수정 창을 연다. */
    editWarehouse: '창고 정보',
  },
  /** Location 표 위 선택 막대(안 2, 사용자 결정 2026-11-24) — 고른 행이 있을 때만 나타난다. */
  /** Location 표의 「배치도」 열 — 아이콘으로 그 위치의 창고 배치도 수정 창을 바로 연다(사용자 지시 2026-11-24). */
  layoutLink: {
    header: '배치도',
    label: (code: string): string => `${code} 배치도 수정`,
  },
  selection: {
    label: '고른 위치',
    count: (count: number): string => `${String(count)}개 선택됨`,
    clear: '선택 해제',
  },
  /**
   * 「+ 재공창고」 창(사용자 지시 2026-12-10). MES 에서 만드는 창고는 재공창고뿐이다 — 다른 창고는 ERP 에서 받는다.
   * ERP 에 없는 창고라 ERP 로 보내는 값에는 쓰이지 않는다.
   */
  warehouseCreate: {
    addTarget: '재공창고',
    title: '재공창고 추가',
    note: 'ERP 에 없는 MES 창고입니다. 생산 실적의 양품이 이 창고 재고로 잡힙니다.',
    defaultName: '재공창고',
    /** 고른 공장에 이미 재공창고가 있으면 [추가]를 막는다. */
    alreadyExists: (code: string, name: string): string =>
      `이 공장에는 재공창고 ${code}(${name})가 이미 있습니다. 재공창고는 공장에 하나만 둡니다.`,
    erpCode: 'ERP 창고 코드입니다. ERP 에 없는 코드를 넣어 주세요.',
    codeTaken: '이미 쓰는 창고 코드입니다.',
    submit: '추가',
  },
  /** 창고 머리 · 창고 정보 수정 창(안 B, 사용자 결정 2026-11-24). */
  warehouseInfo: {
    editTitle: '창고 정보 수정',
    /** Location 표 위 한 줄 — 「전체 6 · 구역 1 · 랙 1 · 층 1 · 셀 1」. */
    countLabel: '위치 수',
    total: (count: number): string => `전체 ${String(count)}`,
    level: (label: string, count: number): string => `${label} ${String(count)}`,
    inactive: (count: number): string => `사용 중지 ${String(count)}`,
  },
  /**
   * 창고 위치 코드(omf-all-around#292) — 그 창고의 모든 위치 코드 앞에 붙는다. 창고 추가가 무작위로 지어 채우고
   * 사람이 고칠 수 있다. 저장한 뒤에는 바꿀 수 없어 창고 머리에 자물쇠와 함께 보인다.
   */
  locationPrefix: {
    label: '창고 위치 코드',
  },
  /** 정보 판의 불량 창고 스위치 — 바꾸기 전에 한 번 묻는다(사용자 지시 2026-10-30). 설명문 없이 제목만. */
  externalConfirm: {
    on: '외부 창고로 바꿀까요?',
    off: '외부 창고에서 해제할까요?',
    hiddenNote: '외부 창고는 목록에 나타나지 않습니다. 「미사용 포함」을 켜면 다시 보입니다.',
  },
  defectConfirm: {
    on: '불량 창고로 바꿀까요?',
    off: '불량 창고에서 해제할까요?',
  },
  actionReasons: {
    locationHierarchyUnavailable: 'Location 계층을 불러온 뒤 추가할 수 있습니다.',
  },
  loading: {
    warehouses: '창고 목록을 불러오는 중',
    warehouseDetail: '창고 정보를 불러오는 중',
    locations: 'Location을 불러오는 중',
    locationDetail: '최신 Location 정보를 불러오는 중입니다.',
  },
  /** 서버가 목록을 잘라 내려보냈을 때. 잘림을 감추지 않고 조건을 좁힐 방법을 함께 알린다. */
  listTruncated: (shown: number, total: number): string =>
    `전체 ${total}건 중 ${shown}건을 표시합니다. 조건을 좁혀 조회하세요.`,
  optionsTruncated:
    '선택할 수 있는 항목이 일부만 표시될 수 있습니다. 찾는 항목이 없으면 담당자에게 문의해 주세요.',
  optionsLoadFailed: '선택 목록을 불러오지 못했습니다. 지금 저장된 값만 표시됩니다.',
  empty: {
    warehouseNoneTitle: '아직 등록된 창고가 없습니다',
    warehouseNoMatchTitle: '조건에 맞는 결과가 없습니다',
    locationNoneTitle: '등록된 Location이 없습니다',
    locationNoneDescription: '[Location 추가]로 만들어 주세요.',
    locationNoMatchTitle: '조건에 맞는 Location이 없습니다',
    locationNoMatchDescription: '검색어를 지우면 전체 계층이 보입니다.',
    /* 창고를 고르기 전 오른쪽 자리 — 제목 + 안내(사용자 지시 2026-09-18 · omf-all-around#17). */
    warehouseNotSelectedTitle: '창고 정보',
    warehouseNotSelectedDescription: '창고를 먼저 선택하세요',
  },
  /** Location 표의 보기(사용자 지시 2026-11-19). 목록 = 랙 아래 말단(층 · 셀)만 한 줄씩. */
  view: {
    label: '보기',
    tree: '계층',
    leaf: '목록',
    parentPath: '상위 위치',
    emptyLeaf: '적치 위치가 없습니다',
  },
  filters: {
    searchLabel: '창고 검색',
    searchPlaceholder: '창고 코드 또는 창고명',
    locationSearchLabel: 'Location 검색',
    locationSearchPlaceholder: '위치 코드 또는 별칭',
    plantAll: '전체 공장',
    typeAll: '전체 유형',
  },
  fields: {
    plant: '공장',
    businessUnit: '사업부',
    warehouseCode: '창고 코드',
    warehouseName: '창고명',
    warehouseType: '창고 유형',
    isExternal: '외부 창고',
    isDefect: '불량 창고',
    /**
     * 생산창고의 짝(서버 `replenishSourceWarehouseId`) — 이 자재 창고에 보관된 자재는 이 생산 창고에서 라인으로 내보낸다.
     * 「채워 주는 자재 창고」는 쓰지 않는다(사용자 결정 2026-12-09) — 채우는 출발지는 재고가 많은 자재 창고라 뜻이 어긋난다.
     */
    replenishSource: '연결 자재 창고',

    isActive: '사용 유무',
    warehouse: '창고',
    parentLocation: '상위 위치',
    locationCode: '위치 코드',
    locationLevel: '구분',
    aliasName: '별칭',
  },
  /** 값이 비었을 때 선택칸 안에 보이는 안내 — 값·검증과 무관하다. */
  values: {
    /** 등록 선택칸이 비었을 때. */
    selectPlaceholder: '선택',
    /** 연결 자재 창고를 비울 때 고르는 선택지. */
    noReplenishSource: '지정 안 함',
    currentParentOutsideList: '현재 상위 위치 (조회 목록 밖)',
    /** 미사용 항목을 선택지에 남길 때 라벨 뒤에 붙인다. */
    inactiveSuffix: ' (미사용)',
    /** 위치 단계(서버 `locationLevelCode`) — 창고 › 구역 › 랙 › 층 › 셀. */
    locationLevels: { ZONE: '구역', RACK: '랙', LEVEL: '층', CELL: '셀' },
    /** 서버가 만든 자리의 역할 이름 — 수정 창 머리에 단계 대신 보인다. */
    systemRoles: { PUTAWAY_STAGING: '적치 대기', WAREHOUSE_WHOLE: '창고 전체' },
  },
  validation: {
    required: '필수 입력 항목입니다.',
    codeBlank: '코드는 공백만으로 지정할 수 없습니다.',
    codeDuplicated: '이미 사용 중인 코드입니다. 다른 코드를 입력하세요.',
    aliasTooLong: (max: number): string => `별칭은 ${String(max)}자 이하로 입력하세요.`,
  },
  locationTable: {
    expand: '하위 펼치기',
    collapse: '하위 접기',
    collapseAll: '전체 접기',
    expandAll: '전체 펼치기',
    selectionLabel: 'Location 선택',
  },
  dialog: {
    createRackTitle: '랙 추가',
    editRackTitle: '랙 수정',
    editTitle: 'Location 수정',
    /** 창 안의 묶음 제목 — 짧게. */
    sections: { basic: '기본 정보', layout: '층·셀 구성' },
  },
  /** 위치 수정 창 안의 보관 품목(사용자 지시 2026-10-29) — 품목 무관 · 지정 품목만 둘 중 하나. 안내문 없이. */
  /** 위치 일괄 생성 창(#267 · 시안 W-06-07-bulk). 가운뎃점 문구는 승인 시안 문구다. */
  bulkCreate: {
    /**
     * 위치를 만드는 단추는 이것 하나(사용자 지시 2026-11-24) — 구역부터 셀까지, 이미 있는 구역에 랙도. 창 제목도 이것만
     * 쓰고, 어느 창고인지는 본문 맨 위에 둔다. 문구는 현장 사람이 바로 읽게 「만들기」 대신 「추가」로 맞춘다.
     */
    open: 'Location 추가',
    modeLabel: '추가 방법',
    modeNew: '새 구역부터 추가',
    modeExisting: '있는 구역에 랙 추가',
    zoneCount: '추가할 구역 수',
    racksPerZone: '구역별 랙 수',
    levelsPerRack: '랙별 층 수',
    cellsPerLevel: '층별 셀 수',
    rackHint: '0을 넣으면 랙 없이 구역만 추가합니다.',
    levelHint: '0을 넣으면 층 · 셀 없이 랙까지만 추가합니다.',
    cellHint: '0을 넣으면 셀 없이 층까지만 추가합니다.',
    pickZones: '랙을 추가할 구역',
    noZones: '랙을 추가할 구역이 없습니다. 「새 구역부터 추가」로 구역을 먼저 만드세요.',
    zoneName: (code: string, alias: string): string => `${code} · ${alias}`, // ui-check-ignore: C-13 승인 시안 W-06-07-bulk 문구(#267)
    zoneInfo: (racks: number, cells: number): string =>
      `지금 랙 ${String(racks)}개 · 셀 ${String(cells)}개`, // ui-check-ignore: C-13 승인 시안 W-06-07-bulk 문구(#267)
    stockBlocked: '재고가 있어 랙을 추가할 수 없습니다',
    pickRequired: '랙을 추가할 구역을 하나 이상 선택하세요.',
    rackNoLeft: '랙은 구역마다 999개까지 추가할 수 있습니다. 랙 수를 줄이세요.',
    total: '추가할 위치',
    count: (count: number): string => `위치 ${count.toLocaleString('ko-KR')}개`,
    parts: (zones: number | null, racks: number, levels: number, cells: number): string =>
      [
        zones === null ? null : `구역 ${String(zones)}`,
        `랙 ${String(racks)}`,
        `층 ${String(levels)}`,
        `셀 ${String(cells)}`,
      ]
        .filter((part) => part !== null)
        .join(' · '), // ui-check-ignore: C-13 승인 시안 W-06-07-bulk 문구(#267)
    overCells: (count: number): string =>
      `셀은 한 번에 1,000개까지 추가할 수 있습니다(지금 ${count.toLocaleString('ko-KR')}개). 수를 줄이세요.`,
    overAll: (count: number): string =>
      `위치는 한 번에 1,200개까지 추가할 수 있습니다(지금 ${count.toLocaleString('ko-KR')}개). 수를 줄이세요.`,
    make: '추가',
    making: (done: number, total: number): string => `추가하는 중 ${String(done)}/${String(total)}`,
    done: (count: number): string => `위치 ${count.toLocaleString('ko-KR')}개를 추가했습니다.`,
    partial: (created: number, failedRacks: number): string =>
      `${created.toLocaleString('ko-KR')}개를 추가했고 랙 ${String(failedRacks)}개는 추가하지 못했습니다.`,
    partialNames: (created: number): string =>
      `${created.toLocaleString('ko-KR')}개를 추가했지만 일부 위치의 별칭을 넣지 못했습니다.`,
    failure: (code: string, reason: string): string => `${code} — ${reason}`,
    retryRest: '남은 위치 다시 추가',
    renameFailed: (reason: string): string => `추가했지만 별칭을 넣지 못했습니다 — ${reason}`,
    netFail: '연결이 끊겨 멈췄습니다.',
  },
  /** 목록 별칭 칸에서 바로 고치기(#267 FR-007) — 이름은 그대로, 별칭만 바로 저장한다. */
  aliasEdit: {
    edit: (locationCode: string): string => `${locationCode} 별칭 수정`,
    conflict: '다른 사용자가 먼저 고쳤습니다 — 최신 별칭을 불러왔습니다.',
  },
  /** 정보 판에서 연필로 고치는 값(별칭). */
  factEdit: {
    start: (label: string): string => `${label} 수정`,
    done: (label: string): string => `${label} 수정 완료`,
  },
  /**
   * 보관 품목 — 피처 009(omf-all-around#294 · 2026-11-18 결정)부터 **안내**다. PDA 미지정 위치 적치 때 자동으로 늘어난다.
   * 지정 밖 품목을 막는 것은 위치 옵션 「지정 품목만 받기」(itemRestricted · 기본 끔)를 켠 위치뿐이다.
   */
  itemsSection: {
    title: '보관 품목(안내)',
    list: '지정 품목',
    none: '지정 품목 없음',
    addItem: '품목 추가',
    remove: (itemCode: string): string => `${itemCode} 삭제`,
    loading: '보관 품목을 불러오는 중',
    loadFailed: '보관 품목을 불러오지 못했습니다.',
    /** 목록의 위치 코드 옆 자물쇠 — 「지정 품목만 받기」를 켠 위치에만. */
    restricted: '지정 품목만 받기',
    /** 위치 옵션 스위치. 창의 [저장]으로 품목과 함께 저장한다. */
    restrict: {
      label: '지정 품목만 받기',
      /** 켠 채 지정 품목을 다 뺀 저장 — 저장 때만 칸 아래에 선다. */
      noItems: '지정 품목이 없습니다.',
      system: '창고 전체와 적치 대기 위치는 켤 수 없습니다.',
    },
  },
  /** 랙의 층 · 셀 설정 대화상자(사용자 지시 2026-10-29). */
  deleteLocation: {
    title: '위치 삭제',
    caption: '삭제 대상',
    question: '이 위치를 삭제하시겠습니까?',
    /** 그 위치와 밑의 위치 수. */
    count: (count: number): string =>
      count > 1 ? `위치 ${String(count)}개가 함께 삭제됩니다.` : '위치 1개가 삭제됩니다.',
    confirm: '삭제',
    deleted: '삭제했습니다',
  },
  rackLayout: {
    levelCount: '행 (층 수)',
    cellCount: '열 (층마다 셀 수)',
    levelCountPlaceholder: '층 수를 입력하세요',
    cellCountPlaceholder: '층마다 셀 수를 입력하세요',
    countInvalid: (min: number, max: number): string =>
      `${String(min)}부터 ${String(max)}까지 숫자로 입력하세요.`,
    previewLabel: '층·셀 배치',
    levelHeader: '층',
    rowHeader: (levelNo: number): string => `${String(levelNo)}층`,
    columnHeader: (cellNo: number): string => `${String(cellNo)}열`,
    saving: (done: number, total: number): string => `만드는 중 ${String(done)}/${String(total)}`,
    stopped: (done: number, reason: string): string =>
      `${String(done)}개를 만든 뒤 멈췄습니다. ${reason} 다시 저장하면 남은 것만 만듭니다.`,
  },
  /** 위치 수정 창 안의 라벨(사용자 지시 2026-10-29) — 안내문 없이 그림과 단추만. */
  labelSection: {
    title: '라벨',
    loading: '라벨을 불러오는 중',
    listFailed: '라벨을 불러오지 못했습니다.',
    imageFailed: '라벨 그림을 만들지 못했습니다.',
    alt: (locationCode: string, issueSeq: number): string =>
      `${locationCode} 라벨 ${String(issueSeq)}회차`,
    issue: '라벨 발행',
    reissue: '재발행',
    download: '이미지 내려받기',
    issued: '라벨을 발행했습니다.',
  },
  labelIssue: {
    title: '라벨 재발행',
    alreadyIssued: (count: number): string => `${String(count)}건은 이미 발행했습니다.`,
    reason: '재발행 사유',
    reasonPlaceholder: '재발행 사유를 고르세요',
    confirm: '재발행',
  },
  /** 라벨 일괄 출력(사용자 지시 2026-10-29) — 발행한 그림을 모아 보고 인쇄한다. */
  labelPreview: {
    title: '라벨 출력',
    seq: (issueSeq: number): string => `${String(issueSeq)}회`,
    print: '인쇄',
  },
  /** 되돌리기 어려운 액션이라 확인을 한 단계 둔다. 무엇이 일어나는지 먼저 밝힌다. */
  deactivate: {
    title: '위치 사용 중지',
    caption: '사용 중지 대상',
    question: '이 위치의 사용을 중지하시겠습니까?',
    warehouseQuestion: '이 창고의 사용을 중지하시겠습니까?',
    description: '삭제하지 않습니다. 사용 중지하면 새 작업에서 고를 수 없게 됩니다.',
    confirm: '사용 중지',
    count: (count: number): string =>
      count > 1 ? `위치 ${String(count)}개가 함께 사용 중지됩니다.` : '위치 1개가 사용 중지됩니다.',
    warehouseTitle: '창고 사용 중지',
    warehouseLine: '새 작업에서 이 창고를 고를 수 없게 됩니다.',
    /** 창고를 끄기 전 남은 재고(사용자 지시 2026-10-30) — 막지 않고 알린다. 단위가 섞여 수량 합계는 보이지 않는다. */
    stockLeft: (itemCount: number, lotCount: number): string =>
      `남은 재고: 품목 ${String(itemCount)}, LOT ${String(lotCount)}`,
    stockCheckFailed: '재고를 확인하지 못했습니다.',
  },
  activate: {
    title: '위치 다시 사용',
    caption: '다시 사용 대상',
    question: '이 위치를 다시 사용하시겠습니까?',
    warehouseQuestion: '이 창고를 다시 사용하시겠습니까?',
    confirm: '다시 사용',
    count: (count: number): string =>
      count > 1 ? `위치 ${String(count)}개를 함께 다시 사용합니다.` : '위치 1개를 다시 사용합니다.',
    warehouseTitle: '창고 다시 사용',
  },
} as const;
