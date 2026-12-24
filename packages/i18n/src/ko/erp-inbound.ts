export const erpInbound = {
  title: 'ERP 수신',
  disabledReason: 'ERP 연동이 꺼져 있어 즉시 수신할 수 없습니다.',
  chips: {
    label: 'ERP 수신 상태',
    receiveOn: '수신 ON',
    receiveOff: '수신 OFF',
    applied: (count: number): string => `수신 반영 ${count.toLocaleString('ko-KR')}`,
    failed: (count: number): string => `수신 실패 ${count.toLocaleString('ko-KR')}`,
    held: (count: number): string => `수신 보류 ${count.toLocaleString('ko-KR')}`,
  },
  panes: {
    list: 'ERP 수신 목록',
  },
  lanes: {
    MASTER: '기준정보',
    ORDER: '전표',
  } as Readonly<Record<string, string>>,
  table: {
    label: 'ERP 수신 표',
    name: '수신 항목',
    state: '상태',
    lastFinishedAt: '최근 수신 일시',
    read: '수신',
    applied: '반영',
    failed: '실패',
    held: '보류',
    nextRunAt: '다음 수신 예정 일시',
    lane: '구분',
    lastErrorMessage: '오류 내용',
    action: '즉시 수신',
  },
  actions: {
    runNow: '즉시 수신',
    runNowRow: (name: string): string => `${name} 즉시 수신`,
  },
  state: {
    running: '수신 중',
    requested: '대기 중',
    never: '기록 없음',
    succeeded: '성공',
    failed: '실패',
  },
  requestedAt: (time: string): string => `${time} 요청`,
  runErrorTitle: '수신을 요청하지 못했습니다',
  finished: {
    succeeded: (name: string, applied: number): string =>
      `${name} 수신을 완료했습니다. ${String(applied)}건을 반영했습니다.`,
    withFailures: (name: string, applied: number, failed: number): string =>
      `${name} 수신을 완료했습니다. ${String(applied)}건을 반영했고 ${String(failed)}건은 반영하지 못했습니다.`,
    failed: (name: string): string =>
      `${name} 수신에 실패했습니다. 상태 열의 사유를 확인해 주세요.`,
  },
  loading: 'ERP 수신 상태를 불러오는 중',
  empty: '수신 항목이 없습니다',
  values: {
    empty: '—',
  },
} as const;
