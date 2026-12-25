export const materialInput = {
  title: '자재 투입',
  menuDescription: '작업 중 W/O 에 자재 LOT 투입',
  amount: (qty: string, uom: string) => `${qty} ${uom}`,

  list: {
    heading: '작업 중 W/O',
    scan: '설비 코드를 스캔해 주세요',
    scanSub: '설비에서 작업 중인 W/O 를 엽니다',
    loading: 'W/O 를 불러오는 중입니다.',
    loadFailed: 'W/O 를 불러오지 못했습니다.',
    none: '작업 중인 W/O 가 없습니다',
    columns: { place: '설비', product: '생산품목', workOrder: 'W/O' },
    notStarted: (count: number) => `작업 시작 전 ${String(count)}건`,
    open: (workOrderNo: string) => `${workOrderNo} 열기`,
    equipmentNotFound: (code: string) => `${code} 설비를 찾을 수 없습니다`,
    equipmentIdle: (equipment: string) => `${equipment} 작업 중인 W/O 가 없습니다`,
    equipmentMany: (equipment: string, count: number) =>
      `${equipment} 작업 중인 W/O 가 ${String(count)}건입니다. 목록에서 선택해 주세요`,
    showAll: '전체 보기',
  },

  order: {
    scan: '자재 LOT 을 스캔해 주세요',
    scanSub: '스캔하면 바로 투입 등록됩니다',
    loading: '투입 현황을 불러오는 중입니다.',
    loadFailed: '투입 현황을 불러오지 못했습니다.',
    checking: 'LOT 을 확인하는 중입니다.',
    notStartedTitle: '작업 시작 전인 W/O 입니다',
    notStartedBody: 'POP 에서 작업을 시작한 뒤 투입해 주세요',
    offlineTitle: '연결이 끊겨 투입할 수 없습니다',
    offlineBody: '연결된 뒤 다시 스캔해 주세요',
    needWorker: '사번을 확인한 뒤 투입해 주세요',
  },

  table: {
    item: '투입할 자재',
    progress: (done: number, total: number) => `${String(done)}/${String(total)}`,
    short: '부족분',
    done: '완료',
    waiting: '출고 대기',
    usedOf: (used: string, need: string) => `${used}/${need}`,
    used: (used: string) => `투입 ${used}`,
    cancelColumn: '투입 취소',
    cancel: (item: string) => `${item} 투입 취소`,
    none: '투입할 자재가 없습니다',
  },

  result: {
    lot: (item: string, lotNo: string) => `${item} ${lotNo}`,
    done: (qty: string) => `${qty} 투입되었습니다`,
    earlier: (date: string, qty: string) =>
      `먼저 입하된 자재부터 사용해 주세요. 입하일 ${date}, 재고 ${qty}`,
    notFound: (code: string) => `${code} LOT 을 찾을 수 없습니다`,
    already: '이미 투입된 LOT 입니다',
    rejected: '투입할 수 없는 LOT 입니다',
    qtyUnknown: '투입 수량을 입력해 주세요',
    failed: '투입 등록에 실패했습니다. 다시 스캔해 주세요',
    edit: '수량 수정',
    undo: '투입 취소',
    cancelled: (item: string) => `${item} 투입이 취소되었습니다`,
    cancelFailed: '투입 취소에 실패했습니다',
    changeFailed: '수량 수정에 실패했습니다. 다시 스캔해 주세요',
  },

  qty: {
    label: '투입 수량',
    padHead: (item: string) => `${item} 투입 수량`,
    save: '수량 저장',
    back: '닫기',
    invalid: '0 보다 큰 수량을 입력해 주세요',
  },

  cancelDialog: {
    title: '투입 취소',
    choose: (lotNo: string) => `${lotNo} 선택`,
    back: '닫기',
    proceed: '투입 취소',
    proceedCount: (count: number) => `${String(count)}건 투입 취소`,
    working: '투입을 취소하는 중입니다.',
  },
};
