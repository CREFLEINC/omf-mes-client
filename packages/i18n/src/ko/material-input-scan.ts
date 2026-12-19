export const materialInputScan = {
  title: '자재 투입',
  band: {
    title: '작업지시 (W/O)',
    process: '공정',
    item: '품목',
    planQty: '계획 수량',
    mold: '금형',
  },
  qty: {
    title: '투입 수량',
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
    matched: '수령 완료',
    short: '수령 부족',
    none: '미수령',
  },
  loading: {
    receipt: '출고 자재를 불러오는 중',
  },
  empty: {
    receiptTitle: '출고된 자재가 없습니다.',
    receiptHint: '자재 LOT을 스캔하면 목록에 추가됩니다.',
    notQueriedTitle: '작업지시가 지정되지 않았습니다.',
    notQueriedHint: '작업지시 목록에서 작업지시를 선택해 주세요.',
  },

  scan: {
    label: '자재 LOT 번호 또는 금형 코드',
    wipLabel: '반제품 LOT 번호',
    outcomes: {
      material: (itemWithObject: string): string => `${itemWithObject} 스캔했습니다.`,
      mold: (moldWithObject: string): string => `금형 ${moldWithObject} 지정했습니다.`,
      duplicate: (itemWithTopic: string): string => `${itemWithTopic} 이미 스캔했습니다.`,
      blockedStatus: (itemWithTopic: string, statusName: string): string =>
        `${itemWithTopic} ${statusName} 상태라 투입할 수 없습니다.`,
      blockedStatusUnknown: (item: string): string =>
        `${item}의 상태를 확인하지 못했습니다. 다시 스캔해 주세요.`,
      waitingLot: '아직 입하되지 않은 LOT',
      voidedLot: '폐기된 LOT',
      ambiguous: (count: number): string =>
        `${String(count)}건이 함께 검색되었습니다. 라벨의 코드 전체를 스캔해 주세요.`,
      notFound: (code: string): string =>
        `${code}에 해당하는 자재 LOT이나 금형이 없습니다. 코드를 확인해 주세요.`,
      notIssued: '이 작업지시로 출고된 자재 LOT이 아니라 투입할 수 없습니다.',
      rejected: (reason: string, lotNo: string): string => `${reason} (${lotNo})`,
      rejectedUnknown: '이 작업지시에 투입할 수 없는 LOT입니다.',
      failed: '조회하지 못했습니다. 다시 스캔해 주세요.',
      offline: '연결이 끊겨 자재를 조회할 수 없습니다. 연결된 뒤 다시 스캔해 주세요.',
      recorded: (item: string, qty: string): string => `${item} ${qty} 투입`,
      overWipLeft: (left: string): string =>
        `투입 가능 수량(${left})보다 많이 투입할 수 없습니다. 수량을 수정해 주세요.`,
      undone: (item: string): string => `${item} 미전송 투입을 취소했습니다.`,
      allInput: (item: string): string => `${item} 출고 수량을 모두 투입했습니다.`,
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
    pendingHint: '다음 스캔이나 생산 작업으로 이동할 때 전송됩니다.',
    recordsTitle: '투입 내역',
    recordsMore: (count: number): string => `외 ${String(count)}건`,
    pendingState: '미전송',
    sentState: '전송 완료',
    extraInput: '추가 투입',
    undo: '취소',
    undoMaterial: (lotNo: string): string => `${lotNo} 미전송 투입 취소`,
    manualReasons: {
      unknown: '투입 수량을 자동으로 채우지 못했습니다. 실제 투입 수량을 입력해 주세요.',
      none: '출고 수량을 모두 투입했습니다. 추가로 투입하려면 투입 수량을 직접 입력해 주세요.',
      unit: '단위가 달라 투입 수량을 직접 입력해 주세요.',
    },
    manualDefault: '투입 수량을 직접 입력해 주세요.',
    manualTitle: '투입 수량 직접 입력',
    qtyLabel: (lotNo: string): string => `${lotNo} 투입 수량`,
    qtyProblems: {
      empty: '투입 수량을 입력해 주세요.',
      format: '투입 수량은 숫자로 입력해 주세요.',
      notPositive: '투입 수량은 0보다 커야 합니다.',
      overWipLeft: (left: string): string => `${left} 이하로 입력해 주세요.`,
      tooManyDecimals: (scale: number): string =>
        scale === 0
          ? '소수점 없이 입력해 주세요.'
          : `소수점 아래 ${String(scale)}자리까지 입력해 주세요.`,
    },
    keypadSubmit: '투입 등록',
    toWorkOrders: '작업지시',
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
    done: '투입이 완료되면 생산 작업으로 이동할 수 있습니다',
    sending: (item: string, qty: string): string => `${item} ${qty} 투입을 다음 스캔 때 전송합니다`,
    wip: '앞 공정 반제품을 투입해 주세요',
  },

  confirm: {
    reasons: {
      unavailable: '투입 권한을 확인하지 못했습니다. 투입 권한을 다시 조회해 주세요',
      unidentified:
        '단말이나 작업지시의 공정을 확인하지 못했습니다. 작업지시 목록에서 작업지시를 다시 선택해 주세요.',
      checking: '투입 권한을 확인하는 중입니다',
      qtyMissing:
        '등록하지 않은 자재가 있습니다. 투입 수량을 입력해 등록하거나 스캔을 취소해 주세요',
      workerMissing: '사번을 입력해 주세요',
      notStarted: '작업을 시작한 작업지시에만 투입할 수 있습니다. 먼저 작업을 시작해 주세요',
    },
    retry: '투입 권한 다시 조회',
    goToProductionResult: '생산 작업으로',
    failed: '투입을 등록하지 못했습니다.',
  },

  inputOnly: {
    title: '자재 투입 완료',
    body: '이 단말은 자재 투입 스캔만 합니다. 실적 입력은 실적 입력 단말에서 합니다.',
  },

  inputScanOff: {
    title: '이 공정은 자재 투입 스캔을 사용하지 않습니다. 출고된 자재로 연결됩니다.',
    body: '자재 투입을 하지 않아도 됩니다. 출고된 자재는 자재 정산 때 출고 순서대로 생산 LOT에 연결됩니다.',
    field: '스캔 안 함',
    wipOnlyTitle: '이 공정은 자재 투입 스캔을 사용하지 않습니다. 앞 공정 반제품만 투입해 주세요.',
    wipOnlyBody:
      '자재는 자재 정산 때 출고 순서대로 생산 LOT에 연결됩니다. 반제품은 투입해야 자재 정산을 할 수 있습니다.',
    materialRejected: (itemWithTopic: string): string =>
      `${itemWithTopic} 자재 LOT입니다. 이 공정은 자재 투입 스캔을 사용하지 않고 출고된 자재로 연결됩니다.`,
  },
  wipPick: {
    open: '반제품 목록에서 선택',
    title: '투입할 반제품 LOT 선택',
    scope: (item: string, operation: string): string => `품목 ${item}, 이전 공정 ${operation}`,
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
    emptyTitle: '투입할 수 있는 반제품이 없습니다',
    emptyDayHint: (day: string): string =>
      `${day}에 생산한 반제품이 없습니다. 생산일을 비우면 전체가 표시됩니다.`,
    truncated: '200건까지만 표시됩니다. 생산일을 지정해 주세요.',
    offline: '연결이 끊겨 목록을 열 수 없습니다. 라벨을 스캔하거나 연결된 뒤 다시 열어 주세요.',
    listMark: '목록에서 선택',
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
    unknown: '반제품 남은 수량을 확인하지 못했습니다. 투입 수량을 직접 입력해 주세요.',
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
    hint: '작업 중이면 실적을 등록한 뒤에도 투입을 취소할 수 있습니다.',
    submit: '투입 취소',
    close: '닫기',
    done: (item: string): string => `${item} 투입을 취소했습니다.`,
    failed: '투입을 취소하지 못했습니다. 다시 시도해 주세요.',
    offline: '연결이 끊겨 취소할 수 없습니다. 연결된 뒤 다시 시도해 주세요.',
  },
  issuedLots: {
    title: '투입 대기 LOT',
    count: (count: number): string => `${String(count)}건`,
    adminConfirmed: '관리자 확인',
    item: (code: string, name: string): string => (name === '' ? code : `${code} ${name}`),
    issuedAt: (at: string): string => `출고 ${at}`,
    remaining: (qtyWithUnit: string): string => `잔량 ${qtyWithUnit}`,
    note: '목록의 LOT을 스캔해 투입해 주세요. 이 작업지시로 출고되지 않은 LOT은 투입할 수 없습니다.',
    emptyTitle: '출고 자재 투입이 완료되었습니다.',
    waitingCount: (count: number): string => `출고 대기 ${String(count)}건`,
    waitingStatus: { WAITING: '출고 대기', REGISTERED: '피킹 중' },
    waitingWorkDate: (date: string): string => `출고일 ${date}`,
    waitingRemaining: (qtyWithUnit: string): string => `남은 출고 ${qtyWithUnit}`,
    waitingNote: '창고에서 출고되면 LOT을 스캔해 투입할 수 있습니다.',
    loadFailed: '출고된 LOT 을 불러오지 못했습니다.',
  },
  groups: {
    lotCount: (count: number): string => `LOT ${String(count)}개`,
    toggle: (item: string, count: number): string => `${item} LOT ${String(count)}개`,
    mixedUnit: '단위 섞임',
    itemLabel: '품목',
    lotsLabel: 'LOT',
    issuedAtLabel: '출고일시',
    remainingLabel: '잔량',
  },
} as const;
