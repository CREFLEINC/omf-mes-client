export const popDirectLotLabel = {
  title: '직접 등록 LOT 라벨',
  qtyChanged: '수량 변경',

  tabs: {
    label: '보기',
    unprinted: '발행 대기',
    printed: '재발행',
  },
  search: {
    label: 'LOT 번호, 위치, 등록 번호 스캔',
    filtered: (query: string) => `${query} 검색 결과입니다.`,
    clearFilter: '전체 보기',
    notDirect:
      '직접 등록 LOT, 위치, 등록 번호에서 찾을 수 없습니다. 입하나 생산으로 생성한 LOT은 해당 화면에서 발행해 주세요.',
    locationFiltered: (label: string) => `${label} 위치와 하위 위치의 LOT만 표시됩니다.`,
    batchFiltered: (batchNo: string) => `등록 번호 ${batchNo}의 LOT만 표시됩니다.`,
    lookupFailed: 'LOT을 찾지 못했습니다. 연결을 확인한 뒤 다시 스캔해 주세요.',
    recentOnly: (count: number) =>
      `최근 발행 ${String(count)}건만 표시됩니다. 이전 LOT은 라벨을 스캔해 주세요.`,
    cutOff: (count: number) => `LOT이 많아 ${count.toLocaleString('ko-KR')}건만 표시됩니다.`,
  },
  warehouse: {
    label: '창고',
    all: '전체 창고',
  },
  order: {
    location: '위치순',
  },
  lotType: {
    MATERIAL: '자재',
    PRODUCTION: '생산',
    WIP: '반제품',
  },
  table: {
    label: '직접 등록 LOT',
    select: '선택',
    lotNo: 'LOT 번호',
    item: '품목',
    lotType: '종류',
    qty: '수량',
    place: '위치',
    postedAt: '반영 일시',
    lastIssuedAt: '최근 발행',
    issueCountValue: (count: number) => `${String(count)}회`,
    choose: (lotNo: string) => `${lotNo} 선택`,
  },
  empty: {
    unprintedTitle: '라벨을 발행할 직접 등록 LOT이 없습니다.',
    unprintedBody: '재고 직접 등록이 반영되면 여기에 표시됩니다.',
    printedTitle: '라벨을 출력한 직접 등록 LOT이 없습니다.',
    printedBody: '발행 대기에서 라벨을 발행하면 여기에 표시됩니다.',
    searchTitle: (tab: string) => `찾는 LOT이 ${tab} 탭에 없습니다.`,
    searchNone: '번호를 확인해 주세요.',
    loadFailedTitle: '직접 등록 LOT 목록을 불러오지 못했습니다.',
    loadFailedBody:
      '연결을 확인한 뒤 다시 불러와 주세요. 목록을 불러오기 전에는 라벨을 발행할 수 없습니다.',
    retry: '다시 불러오기',
  },
  reasons: {
    label: '재인쇄 사유',
    title: '재인쇄 사유 선택',
    need: '사유를 선택해 주세요',
    needFailed: (count: number) =>
      `인쇄가 실패한 LOT ${String(count)}건의 재인쇄 사유를 선택해 주세요`,
    confirm: (count: number) => `${String(count)}장 발행`,
  },
  pc: {
    state: '상태',
    unprinted: '미출력',
    printed: '출력 완료',
    search: 'LOT 번호, 품목코드, 위치명, 등록번호',
    selectAll: '전체 선택',
    sort: (column: string): string => `${column} 순서로 정렬`,
    batch: (batchNo: string): string => `등록번호 ${batchNo}`,
    placeName: '위치명',
    labelQty: '라벨 수량',
    registrationNo: '등록번호',
    postedAt: '등록 일시',
    output: '출력',
    failed: '실패',
    lastIssuedAt: '최근 출력',
    issueCount: '출력 횟수',
    rows: (count: number): string => `${count.toLocaleString('ko-KR')}건`,
    picked: (count: number): string => `${count.toLocaleString('ko-KR')}장 선택`,
  },

  bar: {
    awaiting: '라벨을 발행할 LOT을 선택해 주세요.',
    awaitingReprint: '라벨을 다시 인쇄할 LOT을 선택해 주세요.',
    picked: (itemName: string, others: number, count: number) =>
      `${itemName}${others === 0 ? '' : ` 외 ${String(others)}품목`} ${String(count)}장 선택`,
    label: '작업',
    selectAll: (count: number) => `전체 선택 (${String(count)}건)`,
    clearSelection: '선택 해제',
    print: (count: number) => `라벨 ${String(count)}장 발행`,
    printNone: '라벨 발행',
    reprint: '재인쇄',
    running: (done: number, total: number) => `라벨 인쇄 중 ${String(done)} / ${String(total)}`,
  },
  result: {
    printed: (count: number) => `라벨 ${String(count)}장을 발행했습니다. 제품에 부착해 주세요.`,
    reprinted: '라벨을 재인쇄했습니다. 기존 라벨을 제거하고 새 라벨을 부착해 주세요.',
    partial: (total: number, printed: number, failed: number) =>
      `${String(total)}장 중 ${String(printed)}장 인쇄, ${String(failed)}장 인쇄 실패. 프린터 연결과 용지를 확인해 주세요. 실패한 라벨은 발행 대기 탭에 남아 있으니 사유를 선택해 다시 발행해 주세요.`,
    notSent: (count: number) => ` 인쇄하지 않은 ${String(count)}장은 그대로 남아 있습니다.`,
    forbidden: '이 단말에는 라벨 발행 권한이 없습니다. 관리자에게 문의해 주세요.',
    issueFailed: (count: number, reason: string) =>
      `${String(count)}장은 발행하지 못했습니다${reason === '' ? '' : ` (${reason})`}.`,
  },
} as const;
