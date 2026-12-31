export const physicalCount = {
  title: '재고실사',
  record: {
    counted: '재고실사',
  },
  plan: {
    legend: '실사 선택',
    rowNo: 'No',
    loading: '진행 중인 실사를 찾는 중입니다',
    loadFailed: '실사 목록을 불러오지 못했습니다. 연결을 확인해 주세요.',
    none: '진행 중인 실사가 없습니다',
    noLabel: '실사 번호',
    warehouseLabel: '창고',
    typeLabel: '유형',
    plannedLabel: '계획일',
    blind: '전산 재고를 숨긴 실사입니다. 실물 수량만 세어 입력해 주세요.',
    remaining: (codes: string) => `실사 위치 ${codes}`,
    remainingMore: (codes: string, rest: string) => `실사 위치 ${codes} 외 ${rest}곳`,
  },
  location: {
    legend: '위치 스캔',
    scanLabel: '위치 스캔',
    scanPlaceholder: '위치 QR을 스캔해 주세요',
    loading: '이 위치의 실사 항목을 불러오는 중입니다',
    loadFailed: '실사 항목을 불러오지 못했습니다. 연결을 확인해 주세요.',
    notFound: (code: string) => `${code} 위치를 찾지 못했습니다`,
    label: '위치',
    empty: '이 위치에는 실사 항목이 없습니다. 실물이 있으면 LOT을 스캔해 추가해 주세요.',
    systemPlace: { PUTAWAY_STAGING: '적치 대기', WAREHOUSE_WHOLE: '창고 전체' },
    unassigned: '위치 미지정',
    countSystemPlace: (place: string) => `${place} 재고 세기`,
  },
  scan: {
    label: '위치 또는 LOT 스캔',
    prompt: '위치 QR이나 LOT 라벨을 스캔해 주세요',
    notFound: (code: string) => `${code} 위치나 LOT을 찾지 못했습니다`,
    failed: '스캔한 내용을 조회하지 못했습니다. 연결을 확인하고 다시 스캔해 주세요.',
    placeFirst: '위치를 먼저 스캔한 뒤 LOT을 스캔해 주세요',
    waitLines: '실사 항목을 불러온 뒤 LOT을 다시 스캔해 주세요',
    lotAdded: (lotNo: string) => `목록에 없는 LOT을 추가했습니다. ${lotNo}`,
    /** 목록에 없는 LOT 을 더하지 않는 이유(2026-12-29). */
    refused: {
      waiting: (lotNo: string) => `입고 검사 대기 중인 LOT이라 추가할 수 없습니다. ${lotNo}`,
      voided: (lotNo: string) => `취소된 LOT이라 추가할 수 없습니다. ${lotNo}`,
      itemType: (type: string, lotNo: string) =>
        `이 창고에 두는 품목 유형(${type})이 아니라 추가할 수 없습니다. ${lotNo}`,
      otherWarehouse: (warehouses: string, lotNo: string) =>
        `다른 창고(${warehouses})에 재고가 있는 LOT이라 추가할 수 없습니다. ${lotNo}`,
      otherWarehouseAny: (lotNo: string) =>
        `다른 창고(다른 공장 포함)에 재고가 있는 LOT이라 추가할 수 없습니다. ${lotNo}`,
      itemTypeAny: (lotNo: string) =>
        `이 창고에 두는 품목 유형이 아니라 추가할 수 없습니다. ${lotNo}`,
      noStock: (lotNo: string) =>
        `재고가 남아 있지 않은 LOT이라 추가할 수 없습니다(생산 투입·출고 완료). ${lotNo}`,
      stockFailed:
        'LOT 재고를 확인하지 못해 추가하지 않았습니다. 연결을 확인하고 다시 스캔해 주세요.',
    },
    itemTypes: {
      FINISHED: '완제품',
      MERCHANDISE: '상품',
      SEMI_FINISHED: '반제품',
      RAW_MATERIAL: '원자재',
      SUBSIDIARY_MATERIAL: '부자재',
    } as Readonly<Record<string, string>>,
  },
  lines: {
    legend: '실물 수량',
    name: (item: string, lotNo: string) => [item, lotNo].filter((part) => part !== '').join(' · '),
    columns: {
      item: '품목',
      system: '전산',
      previous: '이전',
      counted: '실물',
    },
    none: '–',
    qtyLabel: (name: string) => `${name} 실물 수량 입력`,
    diffOver: (qty: string, unit: string) => `차이 ${[qty, unit].join(' ').trim()} 초과`,
    diffShort: (qty: string, unit: string) => `차이 ${[qty, unit].join(' ').trim()} 부족`,
    add: '목록에 없는 재고',
    addOffline: '연결되면 추가할 수 있습니다',
    reasonLabel: (name: string) => `${name} 차이 사유`,
    reasonPlaceholder: '차이 사유 선택',
    problem: {
      notNumber: '수량을 숫자로 입력해 주세요',
      negative: '수량은 0보다 작을 수 없습니다',
    },
    atHere: (counted: string, total: string) => `${counted}/${total}`,
    page: {
      previous: '이전 쪽',
      next: '다음 쪽',
      at: (page: number, total: number) => `${String(page)} / ${String(total)}`,
    },
    recheck: '그사이 재고가 바뀌어 다시 불러왔습니다. 수량과 차이 사유를 확인해 주세요.',
  },
  submit: '이 위치 완료',
  noWorker: '사번을 먼저 확인해 주세요',
  saveFailed: {
    title: '실물 수량을 저장하지 못했습니다',
    description: '기록되지 않았습니다. 다시 시도해 주세요.',
  },
  sent: {
    partlyTitle: '입력한 수량을 저장했습니다',
    left: (count: string) => `세지 않은 항목이 ${count}건 남았습니다.`,
  },
  rejected: {
    title: '실물 수량을 전송하지 못했습니다',
  },
  keepCounting: '이어서 세기',
  another: '다음 위치',
  backToPlans: '실사 목록으로',
} as const;
