export const goodsIssueQr = {
  title: '출고 라벨',

  kinds: {
    label: '라벨 종류',
    split: '분할 LOT',
    bundle: '묶음',
  },
  bundle: {
    kind: '묶음 라벨',
    list: '묶음 라벨',
    unit: '출고',
    search: '출고번호, 품목코드 또는 LOT 번호',
    notFound: (code: string) => `해당하는 묶음이 없습니다 (${code}). 번호를 확인해 주세요.`,
    issue: (issueNo: string) => `출고번호 ${issueNo}`,
    issuedAt: (time: string) => `출고 ${time}`,
    destination: (place: string) => `도착 창고 ${place}`,
    choose: (issueNo: string, itemCode: string, uomCode: string) =>
      `${issueNo} ${itemCode} ${uomCode} 선택`,
    lotCount: (count: number) => `LOT ${String(count)}개`,
    awaiting: '라벨을 발행할 묶음을 선택해 주세요.',
    awaitingReprint: '라벨을 다시 인쇄할 묶음을 선택해 주세요.',
    needFailed: (count: number) =>
      `인쇄가 실패한 묶음 ${String(count)}건의 재인쇄 사유를 선택해 주세요`,
    printed: (count: number) =>
      `묶음 라벨 ${String(count)}장을 발행했습니다. 대차에 부착해 주세요.`,
    attachTo: '부착할 대차',
    attachValue: (issueNo: string, destination: string) =>
      `출고 ${issueNo}${destination === '' ? '' : `, 도착 창고 ${destination}`}`,
    lots: '담긴 LOT',
    unprintedEmpty: '라벨을 발행할 묶음이 없습니다.',
    unprintedEmptyHint: 'PDA에서 묶음으로 출고하면 여기에 표시됩니다.',
    printedEmpty: (period: string) => `${period} 안에 라벨을 인쇄한 묶음이 없습니다.`,
    searchTitle: (tab: string) => `찾는 묶음이 ${tab} 탭에 없습니다.`,
    searchInPrinted: (issueNo: string) => `이미 라벨을 인쇄한 묶음입니다(${issueNo}).`,
    searchInUnprinted: (issueNo: string) => `아직 라벨을 인쇄하지 않은 묶음입니다(${issueNo}).`,
    loadFailedTitle: '묶음 목록을 불러오지 못했습니다.',
    helpTitle: '묶음 라벨 안내',
    helpIntro: '여러 LOT을 대차 한 대에 실어 묶음으로 출고하면 품목마다 라벨 1장을 발행합니다.',
    helpItems: [
      '대차에 실은 품목 수만큼 라벨을 부착합니다.',
      '생산창고에서 라벨을 스캔하면 그 품목의 LOT을 한 번에 확인합니다.',
    ],
  },

  tabs: {
    label: '보기',
    unprinted: '발행 대기',
    printed: '재발행',
  },
  search: {
    label: 'LOT 번호, 출고번호 또는 품목코드',
    filtered: (query: string) => `${query} 검색 결과입니다.`,
    clearFilter: '전체 보기',
    notFound: (code: string) => `해당하는 분할 LOT이 없습니다 (${code}). 번호를 확인해 주세요.`,
  },
  periods: {
    label: '출고일',
    today: '오늘',
    week: '최근 7일',
    month: '최근 30일',
  },
  order: {
    label: '정렬',
    newest: '최신순',
    oldest: '오래된순',
  },
  help: {
    title: '분할 LOT 라벨 안내',
    intro:
      '자재를 분할 출고하면 분할 수량만큼 새로운 LOT가 생성됩니다. 전량 출고 시에는 기존 LOT를 사용합니다.',
    items: [
      { term: '라벨 출력:', text: '분할 LOT의 라벨을 출력해 자재에 부착합니다.' },
      { term: '입고 처리:', text: '분할 LOT 라벨은 생산창고 입고 및 자재 투입 시 사용합니다.' },
      { term: '주의:', text: '기존 출고 QR코드는 생산창고 입고 시 계속 사용할 수 있습니다.' },
    ],
  },

  group: {
    unit: '묶음',
    parentLot: '기존 LOT',
    issue: (issueNo: string, lineNo: string) => `출고번호 ${issueNo} 라인 ${lineNo}`,
    picking: (pickingNo: string, lineNo: string) => `피킹번호 ${pickingNo} 라인 ${lineNo}`,
    splitAt: (time: string) => `분할 ${time}`,
    productionLine: (lineCodes: string) => `생산라인 ${lineCodes}`,
    split: (order: number) => `분할 ${String(order)}`,
    selectAll: (count: number) => `${String(count)}장 모두 선택`,
    toggleOf: (itemName: string, isOn: boolean, count: number) =>
      `${itemName} ${isOn ? '선택 해제' : `${String(count)}장 모두 선택`}`,
  },
  table: {
    label: '분할 LOT',
    choose: (lotNo: string) => `${lotNo} 선택`,
    kindSplit: '분할',
    kindRemaining: '기존 LOT 잔량',
    qtyChanged: '수량 변경',
  },
  status: {
    failed: (count: number) => `인쇄 실패 ${String(count)}회`,
    pending: (seq: number) => `인쇄 ${String(seq)}회, 결과 미확인`,
    printed: (seq: number) => `인쇄 완료 ${String(seq)}회`,
  },
  empty: {
    unprintedTitle: '라벨을 발행할 분할 LOT이 없습니다.',
    unprintedBody: '부분 출고하면 여기에 표시됩니다.',
    printedTitle: (period: string) => `${period} 안에 라벨을 인쇄한 분할 LOT이 없습니다.`,
    printedBody: '출고일 기간을 늘려 조회해 주세요.',
    searchTitle: (tab: string) => `찾는 LOT이 ${tab} 탭에 없습니다.`,
    searchNone: '번호를 확인해 주세요.',
    searchInPrinted: (lotNo: string) => `이미 라벨을 인쇄한 LOT입니다(${lotNo}).`,
    searchInUnprinted: (lotNo: string) => `아직 라벨을 인쇄하지 않은 LOT입니다(${lotNo}).`,
    showInPrinted: '재발행 탭에서 보기',
    showInUnprinted: '발행 대기 탭에서 보기',
    loadFailedTitle: '분할 LOT 목록을 불러오지 못했습니다.',
    loadFailedBody:
      '연결을 확인한 뒤 다시 불러와 주세요. 목록을 불러오기 전에는 라벨을 발행할 수 없습니다.',
    retry: '다시 불러오기',
  },
  reasons: {
    label: '재인쇄 사유',
    needFailed: (count: number) =>
      `인쇄가 실패한 LOT ${String(count)}건의 재인쇄 사유를 선택해 주세요`,
    need: '사유를 선택해 주세요',
    title: '재인쇄 사유 선택',
    confirm: (count: number) => `${String(count)}장 발행`,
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
    reprint: (count: number) => `${String(count)}장 재인쇄`,
    reprintNone: '재인쇄',
    running: (done: number, total: number) => `라벨 인쇄 중 ${String(done)} / ${String(total)}`,
  },
  preview: {
    title: '라벨 미리보기',
    reprintTitle: '재인쇄 미리 보기',
    kind: '분할 LOT',
    kindRemaining: '기존 LOT 잔량',
    reissue: (seq: number) => `재인쇄 ${String(seq)}회`,
    close: '닫기',
    bag: '부착할 소포장',
    source: {
      issue: (issueNo: string, lineNo: number) => `출고 ${issueNo} 라인 ${String(lineNo)}`,
      picking: (pickingNo: string, lineNo: number) => `피킹 ${pickingNo} 라인 ${String(lineNo)}`,
    },
    bagValue: (qty: string, source: string, destination: string) =>
      `${qty}${source === '' ? '' : ` · ${source}`}${destination === '' ? '' : ` · 도착 창고 ${destination}`}`,
    parent: '기존 LOT 번호',
    workOrders: '작업지시',
    remainBag: '부착할 곳',
    remainValue: (qty: string, source: string, location: string) =>
      `${location === '' ? '창고' : `${location} 위치`}에 남은 기존 LOT ${qty}${source === '' ? '' : ` (${source}에서 일부 분할)`}`,
    lotSplitReason: '사유: LOT 분리',
    prev: '◀ 이전',
    next: '다음 ▶',
    page: (index: number, total: number) => `${String(index)} / ${String(total)}장`,
    print: (count: number) => `${String(count)}장 인쇄`,
    reprint: (count: number) => `${String(count)}장 재인쇄`,
  },
  result: {
    printed: (count: number) => `라벨 ${String(count)}장을 발행했습니다. 소포장에 부착해 주세요.`,
    reprinted: (count: number) =>
      `라벨 ${String(count)}장을 재인쇄했습니다. 기존 라벨을 제거하고 새 라벨을 부착해 주세요.`,
    partial: (total: number, printed: number, failed: number) =>
      `${String(total)}장 중 ${String(printed)}장 인쇄, ${String(failed)}장 인쇄 실패. 프린터 연결과 용지를 확인해 주세요. 실패한 라벨은 발행 대기 탭에 남아 있으니 사유를 선택해 재인쇄해 주세요.`,
    notSent: (count: number) => ` 인쇄하지 않은 ${String(count)}장은 그대로 남아 있습니다.`,
    forbidden: '이 단말에는 라벨 발행 권한이 없습니다. 관리자에게 문의해 주세요.',
    issueFailed: (count: number, reason: string) =>
      `${String(count)}장은 발행하지 못했습니다${reason === '' ? '' : ` (${reason})`}.`,
    showPrinted: '재발행 보기',
    remainingHint: (count: number) =>
      ` 기존 LOT 잔량 라벨 ${String(count)}장은 이전 라벨을 제거하고 새 라벨을 부착해 주세요.`,
    remainingBesideHint: (count: number) =>
      ` 기존 LOT 잔량 라벨 ${String(count)}장은 LOT 라벨 옆에 부착해 주세요. 이전 잔량 라벨이 있으면 그 위에 부착해 주세요.`,
  },
} as const;
