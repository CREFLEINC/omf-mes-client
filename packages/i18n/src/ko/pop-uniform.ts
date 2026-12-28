const finalOf = (label: string): number => {
  const code = label.charCodeAt(label.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 ? code % 28 : 0;
};

export const popUniform = {
  scan: {
    ready: '스캔 대기',
    done: '스캔 완료',
    checking: '확인 중',
    checkingMore: (count: number): string => `확인 중, 대기 ${String(count)}건`,
    timedOut: '서버 응답이 없어 조회를 멈췄습니다. 다시 스캔해 주세요.',
    missed: (count: number, codes: string): string =>
      `처리하지 못한 스캔 ${String(count)}건: ${codes}`,
    dismissMissed: '확인',
    manual: '직접 입력',
    search: '검색',
    clear: '스캔 값 지우기',
    manualTitle: (label: string): string => `${label} 입력`,
    manualPlaceholder: (label: string): string =>
      `${label}${finalOf(label) === 0 ? '를' : '을'} 입력하세요`,
  },
  keypad: {
    noTarget: '입력할 칸을 선택해 주세요',
    clearAll: '전체 삭제',
    backspace: '한 글자 삭제',
    region: '숫자 키패드',
    enter: 'Enter',
    enterLabel: '다음 칸으로',
  },
  textKeyboard: {
    region: '글자판',
    shift: '쌍자음 및 대문자',
    shiftLocked: '대문자 고정',
    lang: '한/영',
    symbols: '기호',
    space: '띄어쓰기',
  },
  search: {
    clear: '검색어 지우기',
  },
  pager: {
    total: (total: number): string => `총 ${String(total)}건`,
    position: (page: number, pages: number): string =>
      `${String(page)} / ${String(Math.max(pages, 1))}`,
    prev: '이전 쪽',
    next: '다음 쪽',
  },
  scrollList: {
    region: (label: string): string => `${label} 이동`,
    position: (first: number, last: number, total: number, unit = '건'): string =>
      `${String(first)}~${String(last)} / ${String(total)}${unit}`,
    up: '위로',
    down: '아래로',
  },
  workState: {
    label: '작업',
    running: '작업 중',
    stopped: '중단',
    notStarted: '시작 전',
    none: '진행 중인 작업 없음',
    startedAt: (time: string): string => `${time} 시작`,
  },
  dialog: {
    cancel: '취소',
    close: '닫기',
    confirm: '확인',
  },
  pick: {
    search: (title: string): string => `${title} 검색`,
    empty: '검색 결과가 없습니다',
  },
  fold: {
    fold: (name: string): string => `${name} 접기`,
    open: (name: string): string => `${name} 펼치기`,
  },
  order: {
    label: '정렬',
    newest: '최신순',
    oldest: '오래된순',
  },
  help: '도움말',
  remove: '삭제',
};
