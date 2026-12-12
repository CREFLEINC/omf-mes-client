export const masterChange = {
  title: '마스터 변경관리',
  breadcrumbRoot: '기준정보 관리',
  fields: {
    periodFrom: '조회 시작일',
    periodTo: '조회 종료일',
    targetType: '대상 종류',
    targetId: '대상',
    eventType: '사건 종류',
    performedBy: '수행자',
    correlationId: '상관 식별자',
  },
  actions: {
    prevPage: '이전',
    nextPage: '다음',
    goFirstPage: '첫 쪽으로',
    viewDiff: '보기',
    viewDiffRow: (occurredAt: string): string => `${occurredAt} 변경 내용 보기`,
    newRevision: '신규 개정 발행',
  },
  reasons: {
    searchNeedsPeriod: '조회는 기간을 모두 채운 뒤에 쓸 수 있습니다. 시작일과 종료일을 고르세요.',
    periodReversed: '기간 종료는 기간 시작보다 앞설 수 없습니다.',
    newRevisionElsewhere:
      '신규 개정 발행은 이 화면에서 할 수 없습니다. 개정은 각 마스터 화면에서 발행합니다.',
  },
  loading: {
    events: '변경 이력 목록을 불러오는 중',
  },
  table: {
    occurredAt: '발생일시',
    targetType: '대상 종류',
    targetId: '대상',
    eventType: '사건 종류',
    performedBy: '수행자',
    changedKeys: '바뀐 항목',
    diff: '변경 내용',
  },
  diff: {
    title: '변경 내용',
    auditEventId: '이력 번호',
    terminalId: '단말',
    reason: '사유',
    noValuesTitle: '전후 값을 받지 못했습니다',
    noValuesDescription: '이 건에는 변경 전후 항목이 담겨 있지 않습니다.',
  },
  filters: {
    all: '전체',
    optionsNote:
      '대상 종류·사건 종류는 아직 확정되지 않은 임시 목록입니다. 조회한 기간의 기록에서 만들어, 한 번도 기록되지 않았거나 이 기간에 없는 값은 목록에 없습니다.',
    chipTargetType: (value: string): string => `대상 종류: ${value}`,
    chipTargetId: (value: string): string => `대상: ${value}`,
    chipEventType: (value: string): string => `사건 종류: ${value}`,
    chipPerformedBy: (value: string): string => `수행자: ${value}`,
    chipCorrelationId: (value: string): string => `상관 식별자: ${value}`,
    chipRemoveTargetType: '대상 종류 조건 제거',
    chipRemoveTargetId: '대상 조건 제거',
    chipRemoveEventType: '사건 종류 조건 제거',
    chipRemovePerformedBy: '수행자 조건 제거',
    chipRemoveCorrelationId: '상관 식별자 조건 제거',
  },
  pageNav: {
    label: '쪽 이동',
    range: (start: number, end: number, total: number): string =>
      `${String(start)}–${String(end)} / 전체 ${String(total)}건`,
    totalOnly: (total: number): string => `전체 ${String(total)}건`,
  },
  empty: {
    noResultTitle: '조건에 맞는 변경 이력이 없습니다',
    noResultDescription: '기간을 넓히거나 조건을 줄인 뒤 다시 조회하세요.',
    noPeriodTitle: '기간을 고르고 조회하세요',
    noPeriodDescription: '변경 이력은 기간을 정해야 조회할 수 있습니다.',
    beyondLastTitle: '이 쪽에는 결과가 없습니다',
    beyondLastDescription: '첫 쪽으로 이동하세요.',
  },
  values: {
    empty: '—',
  },
} as const;
