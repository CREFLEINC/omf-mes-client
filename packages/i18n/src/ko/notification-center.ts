export const notificationCenter = {
  panes: {
    list: '알림 목록',
  },
  loading: {
    list: '알림을 불러오는 중',
  },
  fields: {
    periodFrom: '조회 시작일 선택',
    periodTo: '조회 종료일 선택',
    datePlaceholder: '날짜를 선택하세요',
    unreadOnly: '미확인 알림만',
    eventCode: '알림 유형 선택',
  },
  filters: {
    all: '전체',
    eventsFailed: '알림 유형을 불러오지 못해 유형으로 조회할 수 없습니다.',
    eventGroup: '일반 알림',
    handoverGroup: '인계 작업',
  },
  actions: {
    goFirstPage: '첫 페이지로',
    markAllRead: '모두 읽음',
    openTarget: (targetTitle: string, action: string): string => `${targetTitle}, ${action}`,
    targetActions: {
      approval: '결재하기',
      iqcInspection: 'IQC 판정하기',
      inboundSchedule: '입고 관리 열기',
    },
  },
  actionReasons: {
    nothingUnread: '미확인 알림이 없습니다.',
    markingAllRead: '모두 읽음 처리 중입니다.',
  },
  toast: {
    allRead: (count: number): string => `${String(count)}건을 읽음 처리했습니다`,
  },
  writeError: {
    readTitle: '읽음 처리하지 못했습니다',
    allReadTitle: '모두 읽음 처리하지 못했습니다',
    readFeedbackTitle: '읽음 처리되었지만 화면에 반영되지 않았습니다',
    allReadFeedbackTitle: '모두 읽음 처리되었지만 화면에 반영되지 않았습니다',
    feedbackDescription: '조회를 누르면 최신 상태가 표시됩니다.',
    notFound: '알림을 찾을 수 없습니다. 조회를 눌러 목록을 새로 고쳐 주세요.',
  },
  reasons: {
    periodInvalid: '날짜가 올바르지 않습니다. 조회 시작일과 종료일을 다시 선택해 주세요.',
    periodReversed: '조회 종료일이 시작일보다 빠릅니다.',
  },
  empty: {
    blockedTitle: '이 기간으로는 조회할 수 없습니다',
    noneTitle: '받은 알림이 없습니다',
    noneDescription: '조회 조건을 변경해 주세요.',
    beyondLastTitle: '이 페이지에는 알림이 없습니다',
    beyondLastDescription: '앞 페이지에 결과가 있습니다. 첫 페이지로 이동해 주세요.',
  },
  sort: {
    label: '발생 일시 정렬',
    newest: '최신순',
    oldest: '오래된순',
  },
  card: {
    read: '읽음',
    unread: '미확인',
    emptyMessage: '내용이 없는 알림입니다.',
  },
} as const;
