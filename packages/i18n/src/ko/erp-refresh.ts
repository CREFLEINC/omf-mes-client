export const erpRefresh = {
  button: 'ERP 새로고침',
  busy: 'ERP 확인 중',
  targets: {
    purchaseOrder: '구매발주',
    productionOrder: 'ERP W/O',
    salesOrder: 'ERP S/O',
  },
  done: {
    applied: (name: string, count: number): string =>
      `${name} ${count.toLocaleString('ko-KR')}건을 반영했습니다.`,
    none: (name: string): string => `${name} 변경 사항이 없습니다.`,
    withFailures: (name: string, applied: number, failed: number): string =>
      `${name} ${applied.toLocaleString('ko-KR')}건을 반영했고 ${failed.toLocaleString('ko-KR')}건은 반영하지 못했습니다.`,
    failed: (name: string): string =>
      `${name} 가져오기에 실패했습니다. 잠시 후 다시 시도해 주세요.`,
    slow: (name: string): string =>
      `${name} 가져오기가 아직 완료되지 않았습니다. 잠시 후 다시 새로고침해 주세요.`,
    reloaded: '목록을 다시 불러왔습니다.',
    running: (name: string): string => `${name} 가져오는 중입니다. 완료되면 다시 알려 드립니다.`,
  },
  requestFailed: {
    forbidden: 'ERP 새로고침 권한이 없어 목록만 다시 불러왔습니다.',
    disabled: 'ERP 연동이 꺼져 있어 목록만 다시 불러왔습니다.',
    other: 'ERP에 요청하지 못해 목록만 다시 불러왔습니다.',
  },
} as const;
