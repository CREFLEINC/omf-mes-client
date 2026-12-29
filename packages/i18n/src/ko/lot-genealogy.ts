export const lotGenealogy = {
  inputs: {
    heading: '투입 자재',
    loading: '투입 자재를 불러오는 중입니다.',
    loadFailed: '투입 자재를 불러오지 못했습니다.',
    none: '이 생산 LOT에 투입된 자재가 없습니다.',
    pendingWorkOrders: '자재 연결 전 W/O',
    columns: {
      workOrders: 'W/O',
      itemCode: '자재코드',
      itemName: '자재명',
      lot: '자재 LOT',
      fourM: '4M 변경',
    },
  },
  usage: {
    heading: '투입 이력',
    dialogTitle: 'LOT 상세 이력',
    workOrderHistory: '작업지시 이력 조회',
    loading: '투입 이력을 불러오는 중입니다.',
    loadFailed: '투입 이력을 불러오지 못했습니다.',
    none: '투입 이력이 없습니다',
    lotsCaption: '투입된 생산 LOT',
    serialsCaption: '투입된 시리얼',
    lotColumns: { lotNo: '생산 LOT', workOrderNo: '작업지시', sourceLots: '투입 LOT' },
    serialColumns: { serialNo: '시리얼', lotNo: '생산 LOT', producedAt: '생산일시' },
    serialRange: (from: number, to: number, total: number): string =>
      `시리얼 ${total}건 중 ${from}–${to}`,
    prev: '이전 시리얼',
    next: '다음 시리얼',
  },
  empty: '—',
};
