/** POP 창고 › 수량 변경 라벨(P-06-04 · omf-all-around#408). */
export const popAdjustedLotLabel = {
  title: '수량 변경 라벨',

  warehouse: {
    label: '창고',
    missingTitle: '이 POP에 창고가 지정되지 않았습니다.',
    missingBody: '관리웹 단말 관리에서 이 POP에 창고를 지정하면 수량이 바뀐 LOT이 나옵니다.',
  },
  /** 출력 대기(조정 뒤 아직 안 찍음 · 인쇄 실패) / 출력 완료. */
  tabs: {
    label: '보기',
    pending: '출력 대기',
    done: '출력 완료',
  },
  search: {
    label: 'LOT 번호',
    filtered: (query: string) => `「${query}」(으)로 찾은 결과입니다.`,
    clearFilter: '전체 삭제',
    notFound: '이 창고에서 수량이 바뀐 LOT이 아닙니다.',
    lookupFailed: 'LOT을 찾지 못했습니다. 연결을 확인한 뒤 다시 스캔하세요.',
  },
  lotType: {
    MATERIAL: '자재',
    PRODUCTION: '생산',
    WIP: '반제품',
  },
  table: {
    label: '수량 변경 LOT',
    select: '선택',
    lotType: '구분',
    itemCode: '품목 코드',
    lotNo: 'LOT 번호',
    qty: '라벨 수량',
    location: '위치',
    reason: '조정 사유',
    adjustedAt: '바뀐 시각',
    lastIssuedAt: '최근 출력',
    fromCount: '실사',
    previous: (value: string) => `예전 라벨 ${value}`,
    choose: (lotNo: string) => `${lotNo} 고르기`,
  },
  preview: {
    title: '라벨 미리보기',
    awaiting: 'LOT을 고르면 찍힐 라벨이 보입니다.',
    note: 'LOT 번호와 QR은 그대로이고 수량만 지금 재고로 바뀝니다.',
    unavailable: '이 단말에서는 미리보기를 그릴 수 없습니다.',
  },
  empty: {
    pendingTitle: '다시 출력할 LOT이 없습니다.',
    pendingBody: '이 창고에서 재고 조정이나 실사로 수량이 바뀌면 여기에 나옵니다.',
    doneTitle: '다시 출력한 LOT이 없습니다.',
    doneBody: '출력 대기에서 라벨을 출력하면 여기에 나옵니다.',
    searchTitle: (tab: string) => `찾는 LOT이 「${tab}」에 없습니다.`,
    searchNone: '번호를 확인하세요.',
    loadFailedTitle: '수량 변경 LOT 목록을 불러오지 못했습니다.',
    loadFailedBody: '연결을 확인한 뒤 다시 불러오세요. 이 상태에서는 라벨을 출력할 수 없습니다.',
    retry: '다시 불러오기',
  },
  reasons: {
    label: '재출력 사유',
    title: '재출력 사유 선택',
    need: '사유를 선택하세요',
  },
  bar: {
    label: '작업',
    selectAll: (count: number) => `전체 선택 (${String(count)}건)`,
    clearSelection: '선택 해제',
    print: (count: number) => `라벨 출력 (${String(count)})`,
    printNone: '라벨 출력',
    reprint: '재출력',
    running: (done: number, total: number) => `라벨 출력 중 ${String(done)} / ${String(total)}`,
  },
  result: {
    printed: (count: number) =>
      `라벨 ${String(count)}장을 출력했습니다. 예전 라벨을 떼고 새 라벨을 붙이세요.`,
    reprinted: '라벨을 다시 출력했습니다. 예전 라벨을 떼고 새 라벨을 붙이세요.',
    partial: (total: number, printed: number, failed: number) =>
      `${String(total)}장 중 ${String(printed)}장 출력, ${String(failed)}장 출력 실패. 프린터 연결과 용지를 확인하세요. 실패한 것은 「출력 대기」에 남아 있으니 다시 출력하세요.`,
    notSent: (count: number) => ` 보내지 않은 ${String(count)}장은 그대로 남아 있습니다.`,
    noStock: (count: number) => ` ${String(count)}건은 재고가 없어 출력하지 않았습니다.`,
    changed: (lotNo: string, qty: string) =>
      ` ${lotNo}은(는) 수량이 바뀌어 ${qty}(으)로 출력했습니다.`,
    issueFailed: (count: number, reason: string) =>
      ` ${String(count)}장은 출력하지 못했습니다${reason === '' ? '' : ` (${reason})`}.`,
  },
} as const;
