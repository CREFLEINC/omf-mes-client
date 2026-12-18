const objectJosa = (word: string): string => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? '을' : '를';
};

export const warehouseLocation = {
  title: '창고·Location',
  breadcrumbRoot: '기준정보 관리',
  splitter: '끌어서 목록과 상세 폭 조절',
  listCollapse: '창고 목록 접기',
  listExpand: '창고 목록 펼치기',
  placeholders: {
    enter: (label: string): string => `${label}${objectJosa(label)} 입력하세요`,
    select: (label: string): string => `${label}${objectJosa(label)} 선택하세요`,
  },
  panes: {
    filters: '창고 조회 조건',
    list: '창고 목록',
    detail: '창고 상세',
  },
  sections: {
    warehouse: '창고 정보',
    location: 'Location',
  },
  actions: {
    addRack: '랙 추가',
    printLabels: '라벨 출력',
    activate: '다시 사용',
    editWarehouse: '창고 정보',
  },
  layoutLink: {
    header: '배치도',
    label: (code: string): string => `${code} 배치도 수정`,
  },
  selection: {
    label: '선택한 위치',
    count: (count: number): string => `${String(count)}개 선택됨`,
    clear: '선택 해제',
  },
  warehouseCreate: {
    addTarget: '재공창고',
    title: '재공창고 추가',
    note: 'ERP 에 없는 MES 전용 창고입니다. 생산 실적의 양품은 이 창고 재고로 반영됩니다.',
    defaultName: '재공창고',
    alreadyExists: (code: string, name: string): string =>
      `이 공장에는 이미 재공창고가 있습니다(${code} ${name}). 재공창고는 공장마다 하나만 등록할 수 있습니다.`,
    erpCode: 'ERP 에 있는 창고 코드입니다. ERP 에 없는 코드를 입력해 주세요.',
    codeTaken: '이미 사용 중인 창고 코드입니다.',
    submit: '추가',
  },
  warehouseInfo: {
    editTitle: '창고 정보 수정',
    countLabel: '위치 수',
    total: (count: number): string => `전체 ${String(count)}`,
    level: (label: string, count: number): string => `${label} ${String(count)}`,
    inactive: (count: number): string => `사용 중지 ${String(count)}`,
  },
  locationPrefix: {
    label: '창고 위치 코드',
  },
  externalConfirm: {
    on: '외부 창고로 지정할까요?',
    off: '외부 창고 지정을 해제할까요?',
    hiddenNote: '외부 창고는 목록에 표시되지 않습니다. 미사용 포함을 선택하면 다시 표시됩니다.',
  },
  defectConfirm: {
    on: '불량 창고로 지정할까요?',
    off: '불량 창고 지정을 해제할까요?',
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
  listTruncated: (shown: number, total: number): string =>
    `전체 ${total}건 중 ${shown}건을 표시합니다. 조회 조건을 좁혀 다시 조회해 주세요.`,
  optionsTruncated:
    '선택할 수 있는 항목이 일부만 표시될 수 있습니다. 찾는 항목이 없으면 담당자에게 문의해 주세요.',
  optionsLoadFailed: '선택 목록을 불러오지 못했습니다. 현재 저장된 값만 표시됩니다.',
  empty: {
    warehouseNoneTitle: '아직 등록된 창고가 없습니다',
    warehouseNoMatchTitle: '조건에 맞는 결과가 없습니다',
    locationNoneTitle: '등록된 Location이 없습니다',
    locationNoneDescription: 'Location 추가를 눌러 등록해 주세요.',
    locationNoMatchTitle: '조건에 맞는 Location이 없습니다',
    locationNoMatchDescription: '검색어를 지우면 전체 계층이 표시됩니다.',
    warehouseNotSelectedTitle: '창고 정보',
    warehouseNotSelectedDescription: '창고를 먼저 선택해 주세요',
  },
  view: {
    label: '보기',
    tree: '계층',
    leaf: '목록',
    parentPath: '상위 위치',
    emptyLeaf: '적치 위치가 없습니다',
  },
  excel: {
    button: '엑셀 다운로드',
    emptyReason: '내려받을 적치 위치가 없습니다',
    failed: '엑셀 파일을 만들지 못했습니다. 다시 시도해 주세요',
    sheet: 'Location',
    fileName: (warehouseCode: string, stamp: string): string =>
      `Location_${warehouseCode}_${stamp}.xlsx`,
    headers: {
      warehouseCode: '창고 코드',
      warehouseName: '창고명',
      locationCode: '위치 코드',
      aliasName: '별칭',
      parentPath: '상위 위치',
      locationLevel: '구분',
      isActive: '사용 유무',
    },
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
    replenishSource: '연결 자재 창고',

    isActive: '사용 유무',
    warehouse: '창고',
    parentLocation: '상위 위치',
    locationCode: '위치 코드',
    locationLevel: '구분',
    aliasName: '별칭',
  },
  values: {
    selectPlaceholder: '선택',
    noReplenishSource: '지정 안 함',
    currentParentOutsideList: '현재 상위 위치 (조회 목록에 없음)',
    inactiveSuffix: ' (미사용)',
    locationLevels: { ZONE: '구역', RACK: '랙', LEVEL: '층', CELL: '셀' },
    systemRoles: { PUTAWAY_STAGING: '적치 대기', WAREHOUSE_WHOLE: '창고 전체' },
  },
  validation: {
    required: '필수 입력 항목입니다.',
    codeBlank: '코드는 공백만으로 지정할 수 없습니다.',
    codeDuplicated: '이미 사용 중인 코드입니다. 다른 코드를 입력해 주세요.',
    aliasTooLong: (max: number): string => `별칭은 ${String(max)}자 이하로 입력해 주세요.`,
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
    sections: { basic: '기본 정보', layout: '층 및 셀 구성' },
  },
  bulkCreate: {
    open: 'Location 추가',
    modeLabel: '추가 방법',
    modeNew: '새 구역부터 추가',
    modeExisting: '기존 구역에 랙 추가',
    zoneCount: '추가할 구역 수',
    racksPerZone: '구역별 랙 수',
    levelsPerRack: '랙별 층 수',
    cellsPerLevel: '층별 셀 수',
    rackHint: '0을 입력하면 랙 없이 구역만 추가됩니다.',
    levelHint: '0을 입력하면 층과 셀 없이 랙까지만 추가됩니다.',
    cellHint: '0을 입력하면 셀 없이 층까지만 추가됩니다.',
    pickZones: '랙을 추가할 구역',
    noZones: '랙을 추가할 구역이 없습니다. 새 구역부터 추가를 선택해 구역을 먼저 등록해 주세요.',
    zoneName: (code: string, alias: string): string => `${code} · ${alias}`, // ui-check-ignore: C-13 승인 시안 W-06-07-bulk 문구(#267)
    zoneInfo: (racks: number, cells: number): string =>
      `지금 랙 ${String(racks)}개 · 셀 ${String(cells)}개`, // ui-check-ignore: C-13 승인 시안 W-06-07-bulk 문구(#267)
    stockBlocked: '재고가 있어 랙을 추가할 수 없습니다',
    pickRequired: '랙을 추가할 구역을 하나 이상 선택해 주세요.',
    rackNoLeft: '랙은 구역마다 999개까지 추가할 수 있습니다. 랙 수를 줄여 주세요.',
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
      `셀은 한 번에 1,000개까지 추가할 수 있습니다(현재 ${count.toLocaleString('ko-KR')}개). 수를 줄여 주세요.`,
    overAll: (count: number): string =>
      `위치는 한 번에 1,200개까지 추가할 수 있습니다(현재 ${count.toLocaleString('ko-KR')}개). 수를 줄여 주세요.`,
    make: '추가',
    making: (done: number, total: number): string => `추가 중 ${String(done)}/${String(total)}`,
    done: (count: number): string => `위치 ${count.toLocaleString('ko-KR')}개를 추가했습니다.`,
    partial: (created: number, failedRacks: number): string =>
      `${created.toLocaleString('ko-KR')}개를 추가했고 랙 ${String(failedRacks)}개는 추가하지 못했습니다.`,
    partialNames: (created: number): string =>
      `${created.toLocaleString('ko-KR')}개를 추가했지만 일부 위치의 별칭은 저장하지 못했습니다.`,
    failure: (code: string, reason: string): string => `${code}: ${reason}`,
    retryRest: '나머지 위치 다시 추가',
    renameFailed: (reason: string): string =>
      `위치는 추가했지만 별칭을 저장하지 못했습니다. ${reason}`,
    netFail: '네트워크 연결이 끊겨 중단되었습니다.',
  },
  aliasEdit: {
    edit: (locationCode: string): string => `${locationCode} 별칭 수정`,
    conflict: '다른 사용자가 먼저 수정해 최신 별칭을 다시 불러왔습니다.',
  },
  factEdit: {
    start: (label: string): string => `${label} 수정`,
    done: (label: string): string => `${label} 수정 완료`,
  },
  itemsSection: {
    title: '보관 품목(안내)',
    list: '지정 품목',
    none: '지정 품목 없음',
    addItem: '품목 추가',
    remove: (itemCode: string): string => `${itemCode} 삭제`,
    loading: '보관 품목을 불러오는 중',
    loadFailed: '보관 품목을 불러오지 못했습니다.',
    restricted: '지정 품목만 허용',
    restrict: {
      label: '지정 품목만 허용',
      noItems: '지정 품목이 없습니다.',
      system: '창고 전체 위치와 적치 대기 위치에는 설정할 수 없습니다.',
    },
  },
  deleteLocation: {
    title: '위치 삭제',
    caption: '삭제 대상',
    question: '이 위치를 삭제하시겠습니까?',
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
      `${String(min)}부터 ${String(max)}까지 숫자로 입력해 주세요.`,
    previewLabel: '층 및 셀 배치',
    levelHeader: '층',
    rowHeader: (levelNo: number): string => `${String(levelNo)}층`,
    columnHeader: (cellNo: number): string => `${String(cellNo)}열`,
    saving: (done: number, total: number): string => `생성 중 ${String(done)}/${String(total)}`,
    stopped: (done: number, reason: string): string =>
      `${String(done)}개를 생성한 뒤 중단되었습니다. ${reason} 다시 저장하면 나머지만 생성됩니다.`,
  },
  labelSection: {
    title: '라벨',
    loading: '라벨을 불러오는 중',
    listFailed: '라벨을 불러오지 못했습니다.',
    imageFailed: '라벨 이미지를 생성하지 못했습니다.',
    alt: (locationCode: string, issueSeq: number): string =>
      `${locationCode} 라벨 ${String(issueSeq)}차`,
    issue: '라벨 발행',
    reissue: '재발행',
    download: '이미지 다운로드',
    issued: '라벨을 발행했습니다.',
  },
  labelIssue: {
    title: '라벨 재발행',
    alreadyIssued: (count: number): string => `${String(count)}건은 이미 발행했습니다.`,
    reason: '재발행 사유',
    reasonPlaceholder: '재발행 사유를 선택하세요',
    confirm: '재발행',
  },
  labelPreview: {
    title: '라벨 출력',
    seq: (issueSeq: number): string => `${String(issueSeq)}차`,
    print: '인쇄',
  },
  deactivate: {
    title: '위치 사용 중지',
    caption: '사용 중지 대상',
    question: '이 위치의 사용을 중지하시겠습니까?',
    warehouseQuestion: '이 창고의 사용을 중지하시겠습니까?',
    description: '위치는 삭제되지 않으며, 사용 중지하면 새 작업에서 선택할 수 없습니다.',
    confirm: '사용 중지',
    count: (count: number): string =>
      count > 1 ? `위치 ${String(count)}개가 함께 사용 중지됩니다.` : '위치 1개가 사용 중지됩니다.',
    warehouseTitle: '창고 사용 중지',
    warehouseLine: '새 작업에서 이 창고를 선택할 수 없게 됩니다.',
    stockLeft: (itemCount: number, lotCount: number): string =>
      `잔여 재고: 품목 ${String(itemCount)}, LOT ${String(lotCount)}`,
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
