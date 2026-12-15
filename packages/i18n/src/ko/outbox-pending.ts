export const outboxPending = {
  title: '전송 대기 기록',
  lead: '아직 전송하지 못한 기록입니다. 연결되면 자동 전송됩니다.',
  empty: '전송 대기 중인 기록이 없습니다.',
  occurredAt: (at: string) => `${at} 기록`,
  worker: (workerNo: string) => `사번 ${workerNo}`,
  sendNow: '지금 전송',
  sendLocked: '연결되면 전송할 수 있습니다',
  result: {
    sent: (count: number) => `${String(count)}건을 전송했습니다`,
    unreachable: '전송하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.',
    rejected: (count: number) =>
      `${String(count)}건은 등록되지 않아 전송 실패한 기록으로 옮겼습니다`,
  },
} as const;
