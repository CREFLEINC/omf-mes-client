const objectJosa = (word: string): string => {
  const last = word
    .trim()
    .replace(/[」』)\]"'”’》〉]+$/u, '')
    .slice(-1);
  const code = last.charCodeAt(0) - 0xac00;
  const hasFinal = code >= 0 && code <= 11171 ? code % 28 !== 0 : /[013678LRMNlmngktp]/.test(last);
  return hasFinal ? '을' : '를';
};

export const screenPatterns = {
  pageNav: {
    label: '쪽 이동',
    first: '처음',
    prev: '이전',
    next: '다음',
    last: '마지막',
    position: (page: number, totalPages: number): string =>
      `${String(page)} / ${String(Math.max(totalPages, 1))}`,
    total: (total: number, isCapped = false): string =>
      `총 ${total.toLocaleString('ko-KR')}건${isCapped ? ' 이상' : ''}`,
    pageSize: '페이지 크기',
    pageSizeOption: (size: number): string => `${String(size)}건`,
  },
  actionBar: {
    region: '하단 동작',
    prev: '이전',
    next: (stepName: string): string => `다음: ${stepName}`,
  },
  processPage: {
    steps: '처리 단계',
    pastSummary: '지난 단계 요약',
    stepDone: (stepName: string): string => `${stepName} 단계로 돌아가기`,
  },
  effectList: {
    title: (task: string): string => `${task} 시 반영 사항`,
    excluded: '제외',
  },
  bulkResult: {
    summary: (processed: number, partial: number, skipped: number, failed: number): string =>
      `처리 ${String(processed)}건, 일부 처리 ${String(partial)}건, 미처리 ${String(skipped)}건, 실패 ${String(failed)}건`,
    items: (name: string, done: number, left: number): string =>
      `${name} ${String(done)}건 처리, ${String(left)}건 남음`,
    outcome: {
      processed: '처리',
      partial: '일부 처리',
      skipped: '미처리',
      failed: '실패',
    },
    onlyPartial: '일부 처리만 보기',
    onlySkipped: '미처리만 보기',
    onlyFailed: '실패만 보기',
    showAll: '전체 보기',
    close: '결과 닫기',
    fix: '고칠 곳 열기',
    fixFor: (label: string): string => `${label} 고칠 곳 열기`,
    narrowed: (label: string): string => `${label} 건만 표시 중`,
  },
  referencePicker: {
    open: '눌러서 검색',
    select: (label: string): string => `${label}${objectJosa(label)} 선택하세요`,
    clear: (label: string): string => `${label} 지우기`,
    keyword: '검색어',
    keywordPlaceholder: '코드나 이름을 입력하세요',
    search: '검색',
    pick: '선택',
    pickReason: '목록에서 한 건을 고르세요',
    searching: '검색 중입니다',
    empty: (term: string): string =>
      term === '' ? '결과가 없습니다' : `「${term}」 결과가 없습니다`,
    failed: '목록을 불러오지 못했습니다. 다시 검색하세요.',
  },
  dateTimeField: {
    time: (label: string): string => `${label} 시각`,
    timePlaceholder: '00:00',
    hour: (label: string): string => `${label} (시)`,
    minute: (label: string): string => `${label} (분)`,
    hourLabel: '시',
    minuteLabel: '분',
  },
  timeField: {
    open: (label: string): string => `${label} 고르기`,
    clear: '비우기',
    cancel: '취소',
    confirm: '확인',
  },
  autoValue: {
    chip: '자동',
  },
} as const;
