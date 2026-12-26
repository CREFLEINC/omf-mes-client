export const popToolLabel = {
  title: '금형/설비 QR 라벨 발행',

  target: {
    label: '대상',
    MOLD: '금형',
    EQUIPMENT: '설비',
  },
  pc: {
    state: '발행',
    states: { all: '전체', UNPRINTED: '발행 대기', PRINTED: '발행 완료' },
    rows: (count: number) => `${count.toLocaleString('ko-KR')}건`,
    picked: (count: number) => `${count.toLocaleString('ko-KR')}건 선택`,
    pickAll: '전체 선택',
    pickUnprinted: '발행 대기만 선택',
    outcome: '인쇄 결과',
    outcomes: { SUCCEEDED: '성공', FAILED: '실패', PENDING: '대기' },
  },
  equipment: {
    search: {
      label: '설비코드 또는 설비명',
      notFound: '등록된 설비가 아닙니다. 설비코드를 확인해 주세요.',
    },
    table: {
      label: '설비 목록',
      code: '설비코드',
      name: '설비명',
      type: '설비 유형',
    },
    empty: {
      unprintedTitle: '라벨을 발행할 설비가 없습니다.',
      unprintedBody: '등록된 설비의 라벨을 모두 발행했습니다.',
      printedTitle: '라벨을 발행한 설비가 없습니다.',
      searchTitle: (tab: string) => `찾는 설비가 ${tab}에 없습니다.`,
      searchNone: '설비코드나 설비명을 확인해 주세요.',
      loadFailedTitle: '설비 목록을 불러오지 못했습니다.',
    },
    result: {
      printed: (count: number) => `라벨 ${String(count)}장을 발행했습니다. 설비에 부착해 주세요.`,
    },
  },

  tabs: {
    label: '보기',
    unprinted: '발행 대기',
    printed: '재발행',
  },
  search: {
    label: '툴코드 또는 툴명',
    filtered: (query: string) => `${query} 검색 결과입니다.`,
    clearFilter: '전체 보기',
    notFound: '등록된 툴이 아닙니다. 툴코드를 확인해 주세요.',
  },
  table: {
    label: '툴 목록',
    select: '선택',
    toolCode: '툴코드',
    toolName: '툴명',
    toolType: '툴 유형',
    cavityCount: '캐비티 수',
    issueCount: '발행 횟수',
    lastIssuedAt: '최근 발행',
    issueCountValue: (count: number) => `${String(count)}회`,
    printFailed: '인쇄 실패',
    choose: (toolCode: string) => `${toolCode} 선택`,
  },
  empty: {
    unprintedTitle: '라벨을 발행할 툴이 없습니다.',
    unprintedBody: '등록된 툴의 라벨을 모두 발행했습니다.',
    printedTitle: '라벨을 발행한 툴이 없습니다.',
    printedBody: '발행 대기에서 라벨을 발행하면 여기에 표시됩니다.',
    searchTitle: (tab: string) => `찾는 툴이 ${tab}에 없습니다.`,
    searchNone: '툴코드나 툴명을 확인해 주세요.',
    loadFailedTitle: '툴 목록을 불러오지 못했습니다.',
    loadFailedBody: '연결을 확인한 뒤 다시 불러와 주세요.',
    retry: '다시 불러오기',
  },
  reasons: {
    label: '재인쇄 사유',
    title: '재인쇄 사유 선택',
    need: '사유를 선택해 주세요',
    confirm: (count: number) => `${String(count)}장 재인쇄`,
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
  result: {
    printed: (count: number) => `라벨 ${String(count)}장을 발행했습니다. 금형에 부착해 주세요.`,
    reprinted: (count: number) =>
      `라벨 ${String(count)}장을 재인쇄했습니다. 기존 라벨을 제거하고 새 라벨을 부착해 주세요.`,
    partial: (total: number, printed: number, failed: number) =>
      `${String(total)}장 중 ${String(printed)}장을 인쇄했고 ${String(failed)}장은 인쇄하지 못했습니다. 프린터 연결과 용지를 확인해 주세요.`,
    notSent: (count: number) => ` 인쇄하지 않은 ${String(count)}장은 그대로 남아 있습니다.`,
    forbidden: '이 단말에는 라벨 발행 권한이 없습니다. 관리자에게 문의해 주세요.',
    issueFailed: (count: number, reason: string) =>
      `${String(count)}장은 발행하지 못했습니다${reason === '' ? '' : ` (${reason})`}.`,
  },
} as const;
