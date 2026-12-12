export const goodsIssueQr = {
  title: '분할 LOT 라벨',

  tabs: {
    label: '보기',
    unprinted: '발행 대기',
    printed: '재발행',
  },
  search: {
    label: 'LOT 번호, 출고번호 또는 품목코드',
    filtered: (query: string) => `「${query}」(으)로 찾은 결과입니다.`,
    clearFilter: '전체 삭제',
    notFound: (code: string) => `「${code}」에 해당하는 분할 LOT이 없습니다 — 번호를 확인하세요.`,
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

  table: {
    label: '분할 LOT',
    select: '선택',
    lotNo: 'LOT 번호',
    parentLot: '기존 LOT 번호',
    item: '품목',
    qty: '라벨 수량',
    issue: '출고번호',
    destination: '도착 창고',
    splitAt: '분할일시',
    labelColumn: '출력 유무',
    issueLine: (issueNo: string, lineNo: number) => `${issueNo} · 라인 ${String(lineNo)}`,
    choose: (lotNo: string) => `${lotNo} 고르기`,
    kindSplit: '분할',
    kindRemaining: '남은 원래',
    qtyChanged: '수량 변경',
  },
  status: {
    unissued: '인쇄 대기',
    failed: (count: number) => `인쇄 실패 ${String(count)}회`,
    pending: (seq: number) => `인쇄 ${String(seq)}회 · 결과 미확인`,
    printed: (seq: number) => `인쇄 완료 ${String(seq)}회`,
  },
  empty: {
    unprintedTitle: '라벨을 발행할 분할 LOT이 없습니다.',
    unprintedBody: '부분 출고하면 여기에 나옵니다.',
    printedTitle: (period: string) => `${period} 안에 라벨을 인쇄한 분할 LOT이 없습니다.`,
    printedBody: '출고일 기간을 넓혀 보세요.',
    searchTitle: (tab: string) => `찾는 LOT이 「${tab}」에 없습니다.`,
    searchNone: '번호를 확인하세요.',
    searchInPrinted: (lotNo: string) => `이미 라벨을 인쇄한 LOT입니다(${lotNo}).`,
    searchInUnprinted: (lotNo: string) => `아직 라벨을 인쇄하지 않은 LOT입니다(${lotNo}).`,
    showInPrinted: '「재발행」에서 보기',
    showInUnprinted: '「발행 대기」에서 보기',
    loadFailedTitle: '분할 LOT 목록을 불러오지 못했습니다.',
    loadFailedBody: '연결을 확인한 뒤 다시 불러오세요. 이 상태에서는 라벨을 발행할 수 없습니다.',
    retry: '다시 불러오기',
  },
  reasons: {
    label: '재인쇄 사유',
    needFailed: (count: number) =>
      `인쇄가 실패한 LOT ${String(count)}건의 재인쇄 사유를 선택하세요`,
    need: '사유를 선택하세요',
    title: '재인쇄 사유 선택',
    confirm: (count: number) => `${String(count)}장 발행`,
  },
  bar: {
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
    kindRemaining: '남은 원래 LOT',
    reissue: (seq: number) => `재인쇄 ${String(seq)}회`,
    close: '닫기',
    bag: '붙일 봉지',
    bagValue: (qty: string, issueNo: string, lineNo: number, destination: string) =>
      `${qty} · 출고 ${issueNo} 라인 ${String(lineNo)}${destination === '' ? '' : ` · 도착 창고 ${destination}`}`,
    parent: '기존 LOT 번호',
    remainBag: '붙일 곳',
    remainValue: (qty: string, issueNo: string, lineNo: number) =>
      `창고에 남은 원래 LOT ${qty} (출고 ${issueNo} 라인 ${String(lineNo)}로 일부를 떼어 냄)`,
    lotSplitReason: '사유: LOT 분리',
    prev: '◀ 이전',
    next: '다음 ▶',
    page: (index: number, total: number) => `${String(index)} / ${String(total)}장`,
    print: (count: number) => `${String(count)}장 인쇄`,
    reprint: (count: number) => `${String(count)}장 재인쇄`,
  },
  result: {
    printed: (count: number) => `라벨 ${String(count)}장을 발행했습니다. 봉지에 부착하세요.`,
    reprinted: (count: number) =>
      `라벨 ${String(count)}장을 재인쇄했습니다. 기존 라벨을 제거하고 새 라벨을 부착하세요.`,
    partial: (total: number, printed: number, failed: number) =>
      `${String(total)}장 중 ${String(printed)}장 인쇄 · ${String(failed)}장 인쇄 실패 — 프린터 연결과 용지를 확인하세요. 실패한 것은 「발행 대기」에 남아 있으니 사유를 선택해 재인쇄하세요.`,
    notSent: (count: number) => ` 보내지 않은 ${String(count)}장은 그대로 남아 있습니다.`,
    forbidden: '이 단말에는 라벨 발행 권한이 없습니다. 관리자에게 알리세요.',
    issueFailed: (count: number, reason: string) =>
      `${String(count)}장은 발행하지 못했습니다${reason === '' ? '' : ` — ${reason}`}.`,
    showPrinted: '재발행 보기',
    remainingHint: (count: number) =>
      ` 남은 원래 LOT ${String(count)}장은 기존 라벨을 떼고 새 라벨을 붙이세요.`,
  },
} as const;
