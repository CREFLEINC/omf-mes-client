export const outboxPending = {
  title: '전송 대기 기록',
  lead: '아직 보내지 못한 기록입니다. 연결되면 저절로 보냅니다.',
  empty: '전송 대기 중인 기록이 없습니다.',
  occurredAt: (at: string) => `${at}에 적음`,
  worker: (workerNo: string) => `사번 ${workerNo}`,
  sendNow: '지금 보내기',
  sendLocked: '연결되면 보낼 수 있습니다',
  result: {
    sent: (count: number) => `${String(count)}건을 보냈습니다`,
    unreachable: '보내지 못했습니다. 연결을 확인한 뒤 다시 눌러 주세요.',
    rejected: (count: number) =>
      `${String(count)}건은 등록되지 않아 전송 실패한 기록으로 옮겼습니다`,
  },
} as const;
