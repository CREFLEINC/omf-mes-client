export const materialInputScan = {
  title: '자재 투입',
  band: {
    title: '작업지시 (W/O)',
    process: '공정',
    item: '품목',
    planQty: '계획량',
    mold: '금형',
  },
  qty: {
    title: '투입량',
    unit: (uom: string): string => `단위 ${uom}`,
  },
  pairs: {
    lotLabel: 'LOT 번호',
    progressLabel: '투입 수량',
    receivedAtLabel: '수령일시',
    progress: (recorded: string, issued: string | null, uom: string): string =>
      `${recorded}${issued === null ? '' : ` / ${issued}`}${uom === '' ? '' : ` ${uom}`}`,
  },
  receiptStatus: {
    matched: '받음',
    short: '덜 받음',
    none: '못 받음',
  },
  loading: {
    receipt: '출고 자재를 불러오는 중',
  },
  empty: {
    receiptTitle: '출고된 자재가 없습니다.',
    receiptHint: '자재 LOT을 스캔하면 목록에 담깁니다.',
    notQueriedTitle: '작업지시가 지정되지 않았습니다.',
    notQueriedHint: '작업지시 목록에서 작업지시를 선택해 주세요.',
  },

  scan: {
    label: '자재 LOT 번호 또는 금형 코드',
    wipLabel: '반제품 LOT 번호',
    outcomes: {
      material: (itemWithObject: string): string => `${itemWithObject} 담았습니다.`,
      mold: (moldWithObject: string): string => `금형 ${moldWithObject} 지정했습니다.`,
      duplicate: (itemWithTopic: string): string => `${itemWithTopic} 이미 담겨 있습니다.`,
      blockedStatus: (itemWithTopic: string, statusName: string): string =>
        `${itemWithTopic} 「${statusName}」 상태라 담을 수 없습니다.`,
      blockedStatusUnknown: (item: string): string =>
        `${item}의 상태를 확인하지 못했습니다. 다시 스캔해 주세요.`,
      waitingLot: '아직 입하되지 않은 LOT',
      voidedLot: '폐기된 LOT',
      ambiguous: (count: number): string =>
        `${String(count)}건이 함께 검색되었습니다. 라벨의 코드 전체를 스캔해 주세요.`,
      notFound: (code: string): string =>
        `${code}에 해당하는 자재 LOT이나 금형이 없습니다. 코드를 확인해 주세요.`,
      notIssued: '투입할 수 없는 자재입니다 — 이 작업지시로 출고된 자재 LOT 이 아닙니다.',
      failed: '조회하지 못했습니다. 다시 스캔해 주세요.',
      offline: '연결이 끊겨 자재를 조회할 수 없습니다. 연결된 뒤 다시 스캔해 주세요.',
      recorded: (item: string, qty: string): string => `${item} ${qty} 투입`,
      overWipLeft: (left: string): string =>
        `남은 투입 가능 수량(${left})보다 많이 투입할 수 없습니다. 수량을 고쳐 주세요.`,
      undone: (item: string): string => `${item} 미전송 투입을 취소했습니다.`,
      allInput: (item: string): string => `${item} 출고량을 모두 투입했습니다.`,
      leftoversSent: (count: number): string =>
        `앞서 스캔한 미전송 투입 ${String(count)}건을 전송했습니다.`,
    },
  },

  scanned: {
    materialsLabel: '자재 목록',
    remove: '스캔 취소',
    removeMaterial: (lotNo: string): string => `${lotNo} 스캔 취소`,
    removed: (item: string): string => `${item} 스캔을 취소했습니다.`,
    pendingItem: (item: string, qty: string): string => `${item} ${qty}`,
    pendingHint: '담음 · 다음 스캔이나 생산 작업으로 넘어갈 때 전송합니다.',
    recordsTitle: '투입 내역',
    recordsMore: (count: number): string => `외 ${String(count)}건`,
    pendingState: '미전송',
    sentState: '전송 완료',
    extraInput: '추가 투입',
    undo: '취소',
    undoMaterial: (lotNo: string): string => `${lotNo} 미전송 투입 취소`,
    manualReasons: {
      unknown: '투입 수량을 자동으로 채우지 못했습니다. 실제 투입 수량을 입력해 주세요.',
      none: '출고량을 모두 투입했습니다. 더 넣으려면 투입량을 직접 입력해 주세요.',
      unit: '단위가 달라 투입량을 직접 입력합니다.',
    },
    manualDefault: '투입량을 직접 입력합니다.',
    manualTitle: '투입 수량 직접 입력',
    qtyLabel: (lotNo: string): string => `${lotNo} 투입량`,
    qtyProblems: {
      empty: '투입량을 입력해 주세요.',
      format: '투입량은 숫자로 입력해 주세요.',
      notPositive: '투입량은 0보다 커야 합니다.',
      overWipLeft: (left: string): string => `${left} 이하로 입력해 주세요.`,
      tooManyDecimals: (scale: number): string =>
        scale === 0
          ? '소수점 없이 입력해 주세요.'
          : `소수점 아래 ${String(scale)}자리까지 입력해 주세요.`,
    },
    keypadSubmit: '투입 등록',
    summaryWaiting: (count: number): string => `투입 대기 ${String(count)}건`,
    summaryDone: (count: number): string => `투입 완료 ${String(count)}건`,
    completeMark: '투입 완료',
    overMark: (qty: string): string => `과투입 ${qty}`,
    pendingMark: '투입 중',
    heldMark: '보류 확인 필요',
    fourMChangeMark: '4M 변경품',
    fourMChangeLine: (detail: string): string => `4M 변경: ${detail}`,
    unitMismatch: '단위 다름',
    shotCountExceeded: (mold: string): string =>
      `금형 ${mold} 적정 타수를 넘었습니다. 투입할 수 있지만 교체를 검토해 주세요.`,
  },

  remaining: {
    workOrderMissing: '작업지시가 지정되지 않았습니다. 작업지시 목록에서 작업지시를 선택해 주세요',
    scan: '자재 LOT을 스캔해 주세요',
    record: (item: string): string => `${item}의 투입을 등록해 주세요`,
    recordMany: (count: number): string => `스캔한 자재 ${String(count)}건의 투입을 등록해 주세요`,
    done: '투입을 마쳤으면 생산 작업으로 이동할 수 있습니다',
    sending: (item: string, qty: string): string => `${item} ${qty} 투입을 다음 스캔 때 전송합니다`,
    wip: '앞 공정 반제품을 투입하세요',
  },

  confirm: {
    reasons: {
      unavailable: '투입 권한을 확인하지 못했습니다. 투입 권한 다시 조회를 눌러 주세요',
      unidentified:
        '단말이나 작업지시의 공정을 확인하지 못했습니다. 작업지시 목록에서 작업지시를 다시 고른 뒤 들어와 주세요.',
      checking: '투입 권한을 확인하는 중입니다',
      qtyMissing: '등록하지 않은 자재가 있습니다. 투입량을 입력해 등록하거나 스캔 취소해 주세요',
      workerMissing: '사번을 입력해 주세요',
    },
    retry: '투입 권한 다시 조회',
    goToProductionResult: '생산 작업으로',
    failed: '투입을 등록하지 못했습니다.',
  },

  inputScanOff: {
    title: '이 공정은 자재 투입 스캔을 쓰지 않습니다 — 출고된 자재로 매칭합니다.',
    body: '자재 투입을 하지 않아도 됩니다. 출고된 자재는 자재 정산 때 출고 순서로 생산 LOT 에 이어집니다.',
    field: '스캔 안 함',
    wipOnlyTitle: '이 공정은 자재 투입 스캔을 쓰지 않습니다 — 앞 공정 반제품만 투입하세요.',
    wipOnlyBody:
      '자재는 자재 정산 때 출고 순서로 생산 LOT 에 이어집니다. 반제품은 투입해야 자재 정산할 수 있습니다.',
    materialRejected: (itemWithTopic: string): string =>
      `이 공정은 자재 투입 스캔을 쓰지 않습니다 — 출고된 자재로 매칭합니다. ${itemWithTopic} 자재 LOT 입니다.`,
  },
  wipPick: {
    open: '반제품 목록에서 고르기',
    title: '투입할 반제품 LOT 선택',
    scope: (item: string, operation: string): string => `품목 ${item} · 이전 공정 ${operation}`,
    inProcessScope: (items: string): string => `재공창고 반제품 (품목 ${items})`,
    producedOn: '생산일',
    producedOnAll: '전체',
    count: (count: number): string => `${String(count)}건`,
    columns: {
      lotNo: 'LOT 번호',
      producedOn: '생산일',
      workOrder: 'W/O (생산계획)',
      remaining: '투입 가능 수량',
    },
    rowLabel: (lotNo: string, remainingWithUnit: string): string =>
      `${lotNo} 선택, 투입 가능 수량 ${remainingWithUnit}`,
    loading: '반제품 목록을 불러오는 중입니다',
    loadFailed: '반제품 목록을 불러오지 못했습니다.',
    emptyTitle: '넣을 수 있는 반제품이 없습니다',
    emptyDayHint: (day: string): string =>
      `${day} 에 만든 반제품이 없습니다. 생산일을 비우면 전체를 봅니다.`,
    truncated: '200건까지만 보입니다. 생산일로 좁히세요.',
    offline: '연결이 끊겨 목록을 열 수 없습니다. 라벨을 스캔하거나 연결된 뒤 다시 여세요.',
    listMark: '목록에서 고름',
  },
  wip: {
    chip: (operationSeq: number | null, processName: string | null): string =>
      operationSeq === null
        ? '반제품'
        : `반제품 · 공정 ${String(operationSeq)}${processName === null || processName === '' ? '' : ` ${processName}`}`, // ui-check-ignore: C-13 승인 시안 2판 표기 「반제품 · 공정 10 가공」(016 screens/P-02-03)
    basis: (produced: string, consumed: string, remainingWithUnit: string): string =>
      `실적 ${produced} · 투입 ${consumed} · 남은 수량 ${remainingWithUnit}`, // ui-check-ignore: C-13 승인 시안 2판 표기 「실적 100 · 투입 60 · 남은 수량 40 EA」(016 screens/P-02-03)
    exceeded: (remainingWithUnit: string, produced: string, consumed: string): string =>
      `남은 수량(${remainingWithUnit})보다 많이 넣었습니다. 실적 ${produced} 중 ${consumed} 은 이미 투입했습니다.`,
    allInput: (item: string): string => `${item} 반제품 남은 수량을 모두 투입했습니다.`,
    unknown: '반제품 남은 수량을 몰라 투입량을 직접 입력합니다.',
  },
  cancelInput: {
    open: '투입 취소',
    openLabel: (lotNo: string): string => `${lotNo} 투입 취소`,
    title: '투입 취소',
    scope: (item: string, lotNo: string): string => `${item} ${lotNo}`,
    record: '취소할 투입',
    recordLabel: (time: string, qtyWithUnit: string): string => `${time} ${qtyWithUnit}`,
    reason: '취소 사유',
    reasons: { WRONG_LOT: '잘못된 LOT', WRONG_QTY: '잘못된 수량', OTHER: '기타' },
    remarks: '사유 내용',
    remarksPlaceholder: '사유 내용을 입력하세요',
    hint: '작업 중이고 실적을 등록하기 전인 투입만 취소할 수 있습니다. 실적 뒤에는 자재 반납으로 처리하세요.',
    submit: '투입 취소',
    close: '닫기',
    done: (item: string): string => `${item} 투입을 취소했습니다.`,
    failed: '투입을 취소하지 못했습니다. 다시 시도하세요.',
    offline: '연결이 끊겨 취소할 수 없습니다. 연결된 뒤 다시 하세요.',
  },
  issuedLots: {
    title: '투입 대기 LOT',
    count: (count: number): string => `${String(count)}건`,
    adminConfirmed: '관리자 확인',
    item: (code: string, name: string): string => (name === '' ? code : `${code} ${name}`),
    issuedAt: (at: string): string => `출고 ${at}`,
    remaining: (qtyWithUnit: string): string => `남은 ${qtyWithUnit}`,
    note: '목록의 LOT 을 스캔해 투입하세요. 이 작업지시로 출고되지 않은 LOT 은 받지 않습니다.',
    emptyTitle: '모든 자재 투입이 완료되었습니다.',
    loadFailed: '출고된 LOT 을 불러오지 못했습니다.',
  },
} as const;
