export const productReceipt = {
  title: '제품 입고',
  record: {
    received: '제품 입고',
    putaway: '제품 적치',
  },
  warehouse: {
    legend: '완제품 창고 선택',
    loading: '창고를 불러오는 중입니다',
    loadFailed: '창고를 불러오지 못했습니다. 연결을 확인해 주세요.',
    pick: '입고 창고',
    pickPlaceholder: '창고를 선택해 주세요',
  },
  unit: {
    scanLabel: '생산 LOT 라벨, 위치 라벨 스캔',
    scanPlaceholder: '생산 LOT 라벨이나 위치 라벨을 스캔해 주세요',
    loading: '조회하는 중입니다',
    lotLoadFailed: 'LOT을 불러오지 못했습니다. 연결을 확인해 주세요.',
    notFound: (no: string) => `${no} LOT 또는 위치를 찾을 수 없습니다`,
    lotRefused: {
      semiFinished: (_lotNo: string) => '반제품 LOT은 제품 입고할 수 없습니다',
      notProduct: (lotNo: string) => `제품 LOT이 아닙니다 (${lotNo})`,
      voided: (lotNo: string) => `폐번된 LOT입니다 (${lotNo})`,
      noGood: (lotNo: string) => `양품 실적이 없는 LOT입니다 (${lotNo})`,
      stocked: (lotNo: string) => `이미 입고한 LOT입니다 (${lotNo})`,
      nothingLeft: (lotNo: string) => `입고할 수량이 남지 않은 LOT입니다 (${lotNo})`,
    },
    semiFinishedHint: (lotNo: string, operationSeq: number | null) =>
      `${lotNo}${operationSeq === null ? '' : ` · 공정 ${String(operationSeq)}`} 반제품입니다. 다음 공정 POP에서 자재 투입해 주세요.`, // ui-check-ignore: C-13 승인 시안 2판 표기(016 screens/M-04-04)
  },
  contents: {
    legend: '인수 대상',
    name: (item: string, lotNo: string) => (item === '' ? lotNo : `${item} · ${lotNo}`),
    qtyLabel: (name: string) => `${name} 실물 수량`,
    expectedGood: (qty: string) => `양품 실적 ${qty}`,
    manufactured: (at: string) => `제조 ${at}`,
    expiry: (date: string) => `유효기간 ${date}`,
    differsReceivable: '받을 수 있는 양과 다릅니다. 실물 수량으로 입고합니다.',
    problem: {
      notNumber: '수량을 숫자로 입력해 주세요',
      negative: '수량은 0보다 작을 수 없습니다',
      zero: '입고 수량은 0보다 커야 합니다',
    },
  },
  notReleased: '검사 대기 LOT입니다. 입고는 가능하지만 피킹과 출하는 할 수 없습니다.',
  releaseUnknown: '연결이 끊겨 검사 상태를 확인할 수 없습니다.',
  location: {
    legend: '적치 위치',
    scanPlaceholder: '위치 라벨 스캔',
    whole: '창고 전체',
    none: '없음',
    noDefault: '이 창고에 창고 전체 위치가 없습니다. 관리자에게 문의해 주세요.',
    matched: '이 품목의 보관 위치입니다',
    notAllowed: '지정 품목만 허용하는 위치입니다',
    undesignated: '지정된 위치가 아닙니다. 적치하시겠습니까?',
    confirmUndesignated: '미지정 위치 적치',
    rescan: '다시 스캔',
    undesignatedConfirmed: '지정된 위치가 아닌 곳에 입고합니다',
    anywhere: '품목 제한이 없는 위치입니다',
    itemsLoadFailed: '이 위치의 보관 품목을 확인할 수 없습니다',
  },
  stocked: {
    title: '이미 입고한 LOT입니다',
    description: '다른 기기에서 먼저 입고했습니다. 재고를 확인해 주세요.',
  },
  unverified: {
    title: '입고 여부를 확인할 수 없습니다',
    description: '연결이 끊겼습니다. 재고를 확인한 뒤 진행해 주세요.',
    caution: '재고를 확인한 뒤 진행해 주세요.',
  },
  submit: '입고 및 적치 완료',
  noWorker: '사번을 먼저 확인해 주세요',
  noPlant: '이 기기의 공장을 확인하지 못했습니다. 기기를 다시 등록해 주세요.',
  saveFailed: {
    title: '입고를 저장하지 못했습니다',
    description: '기록되지 않았습니다. 다시 시도해 주세요.',
  },
  sent: {
    title: '입고 및 적치를 완료했습니다',
  },
  receivedOnly: {
    title: '입고했습니다. 적치가 필요합니다',
    action: '적치 화면으로',
  },
  putawayRejected: {
    title: '입고했습니다. 적치를 전송하지 못했습니다',
  },
  held: {
    title: '입고를 전송 대기에 저장했습니다',
    description: '연결되면 자동 전송됩니다. 전송 뒤 적치 화면에서 적치를 완료해 주세요.',
  },
  rejected: {
    title: '입고를 전송하지 못했습니다',
  },
  another: '다음 입고',
  result: {
    added: '추가 완료',
    duplicate: '이미 추가된 LOT입니다',
    duplicateRow: (no: number) => `인수 대상 No ${String(no)}에 있습니다`,
    rejected: '추가 실패',
  },
  tally: {
    total: (count: number) => `${String(count)}개`,
    open: (itemCode: string, lotNo: string) => `${itemCode} ${lotNo} 열기`,
  },
  sheet: {
    title: '인수 대상',
    fields: {
      itemCode: '품목코드',
      itemName: '품목명',
      lot: 'LOT',
      expectedGood: '양품 실적',
      manufactured: '제조',
      expiry: '유효기간',
    },
  },
  warehouseChange: '변경',
  summary: {
    count: (count: number) => `${String(count)}개`,
  },
} as const;
