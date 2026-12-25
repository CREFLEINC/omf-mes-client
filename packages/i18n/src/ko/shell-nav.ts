export const shellNav = {
  search: {
    label: '메뉴 검색',
    placeholder: '메뉴 검색',
    empty: '일치하는 화면이 없습니다. 이름의 일부만 입력해 보세요.',
  },
  iqcPending: (count: number) => `IQC 대기 ${String(count)}건`,
  pqcPending: (count: number) => `PQC 대기 ${String(count)}건`,
  oqcPending: (count: number) => `OQC 대기 ${String(count)}건`,
  inspectionPending: (count: number) => `검사 대기 ${String(count)}건`,
  inboundFinalizePending: (count: number) => `최종 마감 대기 ${String(count)}건`,
  approvalPending: (count: number) => `결재 대기 ${String(count)}건`,
  notificationUnread: (count: number) => `미확인 알림 ${String(count)}건`,
  group: {
    name: (label: string, count: number) => `${label} (화면 ${count}개)`,
    hasWork: '대기 작업 있음',
  },
  version: {
    release: (version: string) => `버전 ${version}`,
    dev: '개발 빌드',
  },
  openScreens: {
    label: '열린 화면',
    close: (name: string) => `${name} 닫기`,
    closeOthers: '다른 화면 모두 닫기',
  },
} as const;
