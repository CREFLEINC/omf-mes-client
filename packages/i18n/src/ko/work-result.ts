export const workResult = {
  withOthers: (itemCode: string, others: number) => `${itemCode} 외 ${String(others)}품목`,
  received: (what: string) => `${what} 입고 완료`.trim(),
  stored: (what: string) => `${what} 입고 및 적치 완료`.trim(),
  moved: (what: string) => `${what} 이동 완료`.trim(),
  shipped: (what: string) => `${what} 반출 완료`.trim(),
  issued: (what: string) => `${what} 출고 완료`.trim(),
  counted: (place: string) => `${place} 실사 완료`.trim(),
  waiting: (what: string) => `${what} 전송 대기`.trim(),
  waitingHint: '연결되면 자동 전송됩니다.',
  at: (place: string) => `위치 ${place}`,
  atWarehouse: (place: string, warehouse: string) => `위치 ${place}, ${warehouse}`,
  close: '알림 닫기',
};
