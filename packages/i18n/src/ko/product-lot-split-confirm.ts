export const productLotSplitConfirm = {
  title: 'LOT 분리 확인',

  scan: {
    label: '분리 라벨 스캔',
    hint: '원래 LOT 또는 새 LOT 라벨',
    manualLabel: '직접 입력',
    manualSubmit: '확인',
    looking: (lotNo: string) => `${lotNo} 분리 기록을 찾는 중입니다`,
    confirming: '분리를 확인하는 중입니다',
  },

  head: {
    item: '품목',
    itemName: '품목명',
    split: 'POP 분리',
  },

  pair: {
    label: '확인할 분리',
    columns: { state: '상태', role: '구분', lot: 'LOT', qty: '수량' },
    parent: '원래 LOT',
    child: '새 LOT',
    scanned: '스캔 완료',
    waiting: '스캔 대기',
  },

  notice: {
    needParentTitle: '원래 LOT 라벨을 스캔해 주세요',
    needChildTitle: '새 LOT 라벨을 스캔해 주세요',
    doneTitle: '분리를 확인했습니다',
    done: '두 LOT 모두 출하 피킹할 수 있습니다',
    wrongTitle: '이 분리의 라벨이 아닙니다',
    wrong: (lotNo: string) =>
      `확인 중인 분리의 LOT이 아닙니다 (${lotNo}). 남은 라벨을 스캔해 주세요`,
    alreadyTitle: '이미 확인된 분리입니다',
    already: (at: string, worker: string | null) =>
      worker === null
        ? `${at}에 확인되었습니다. 변경된 내용은 없습니다`
        : `${at}에 ${worker}님이 확인했습니다. 변경된 내용은 없습니다`,
    alreadyNoDetail: '다른 PDA에서 먼저 확인했습니다. 변경된 내용은 없습니다',
    noneTitle: '확인할 분리가 없습니다',
    none: (lotNo: string) => `POP에서 분리한 기록이 없습니다 (${lotNo}). LOT 번호를 확인해 주세요`,
    offlineTitle: '연결이 끊겨 확인할 수 없습니다',
    offline: '연결된 상태에서만 확인할 수 있습니다. 연결을 확인하고 다시 시도해 주세요',
    failedTitle: '확인하지 못했습니다',
    failed: '처음부터 다시 스캔해 주세요',
  },

  actions: {
    next: '다른 분리 확인',
    retry: '다시 시도',
    reset: '처음부터',
  },
};
