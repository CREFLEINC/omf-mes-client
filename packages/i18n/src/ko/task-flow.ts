export const taskFlow = {
  header: {
    label: '처리 중인 작업',
    more: '자세히',
    less: '접기',
    progress: (done: number, total: number) => `${String(done)}/${String(total)} 완료`,
  },
  scanZone: 'SCAN',
  rejectedNotice: {
    action: '기록 보기',
    actionLabel: '전송 실패한 기록 보기',
  },
  step: (index: number, total: number) => `단계 ${String(index)}/${String(total)}`,
  record: {
    andMore: (first: string, rest: number) => `${first} 외 ${String(rest)}건`,
    count: (count: number) => `${String(count)}건`,
  },
  discard: {
    title: '작업 중인 내용을 지울까요?',
    body: '스캔하거나 입력한 내용이 저장되지 않습니다.',
    cancel: '취소',
    proceed: '지우기',
  },
} as const;
