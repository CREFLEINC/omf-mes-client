/** W-06-26 교대 관리(omf-all-around#318) — 공장별 주간·야간 교대 시간. */
export const shiftManagement = {
  /** 교대 목록 제목 오른쪽 ⓘ 말풍선(사용자 정정 2026-11-25 · 글자 그대로). */
  intro:
    '공장별로 주간·야간 교대의 시작 시각과 종료 시각을 설정합니다. 종료 시각이 시작 시각보다 이르면 다음 날 종료로 저장됩니다.\n예: 20:00~08:00 → 당일 20:00 시작, 다음 날 08:00 종료',
  filters: {
    label: '조건',
    plant: '공장 검색',
    plantSearchPlaceholder: '공장명을 입력하세요',
    all: '전체',
    search: '교대 검색',
    searchPlaceholder: '교대 코드 또는 교대명을 입력하세요',
    apply: '조회',
    clear: '초기화',
  },
  /** 위 줄 오른쪽 사용 유무 라벨 — 누르면 그 상태만 보이고 다시 누르면 풀린다. 0건 라벨은 숨긴다. */
  chips: {
    label: '사용 유무',
    active: '사용',
    inactive: '미사용',
    filterOn: (label: string): string => `${label}만 보기`,
    filterOff: (label: string): string => `${label} 거르기 해제`,
  },
  noPlant: '볼 수 있는 공장이 없습니다.',
  add: '교대 추가',
  tableLabel: '교대 목록',
  emptyFiltered: '조건에 맞는 교대가 없습니다.',
  empty: '등록된 교대가 없습니다. [교대 추가]로 주간과 야간 교대를 등록하세요.',
  columns: {
    plant: '공장',
    code: '교대 코드',
    name: '교대명',
    start: '시작 시간',
    end: '종료 시간',
    breaks: '휴식',
    status: '사용 유무',
    actions: '관리',
  },
  values: {
    /** 자정을 넘겨 다음 날 끝나는 교대의 종료 시간. */
    nextDayEnd: (time: string) => `다음 날 ${time}`,
    /** 휴식 합 — 「1시간 20분」. */
    breakTotal: (hours: number, minutes: number) =>
      [hours ? `${hours}시간` : '', minutes ? `${minutes}분` : ''].filter(Boolean).join(' '),
    noBreak: '없음',
  },
  edit: '수정',
  editRow: (name: string) => `${name} 교대 수정`,
  deactivate: '사용 중지',
  deactivateRow: (name: string) => `${name} 교대 사용 중지`,
  /** 사용 중지의 반대(사용자 정정 2026-11-25 「재사용」). */
  activate: '재사용',
  activateRow: (name: string) => `${name} 교대 재사용`,
  dialog: {
    addTitle: '교대 추가',
    editTitle: '교대 수정',
    plant: '공장',
    plantPlaceholder: '공장을 고르세요',
    code: '교대 코드',
    codePlaceholder: '교대 코드를 입력하세요',
    codeTaken: '이 공장에 이미 있는 교대 코드입니다. 다른 코드를 입력하세요.',
    codeLocked: (count: number) =>
      `작업이나 실적에 ${count}건 쓰인 교대라 코드는 바꿀 수 없습니다.`,
    name: '교대명',
    namePlaceholder: '교대명을 입력하세요',
    start: '시작 시간',
    end: '종료 시간',
    startHour: '시작 시간(시)',
    startMinute: '시작 시간(분)',
    endHour: '종료 시간(시)',
    endMinute: '종료 시간(분)',
    hourHead: '시',
    minuteHead: '분',
    startPlaceholder: '시작 시간을 입력하세요',
    endPlaceholder: '종료 시간을 입력하세요',
    cancel: '취소',
    save: '저장',
    loading: '교대 정보를 불러오는 중입니다.',
    /** 휴식(서버 #1215, 사용자 2026-12-02 「점심시간, 휴식시간 … 고려 필요」) — 자동 분배가 교대 가동 시간에서 뺀다. */
    breaks: '휴식',
    breakAdd: '휴식 추가',
    breakEmpty: '등록된 휴식이 없습니다.',
    breakName: (n: number) => `휴식 ${n} 이름`,
    breakNamePlaceholder: '예: 점심',
    breakStart: (n: number) => `휴식 ${n} 시작 시간`,
    breakEnd: (n: number) => `휴식 ${n} 종료 시간`,
    breakStartHour: (n: number) => `휴식 ${n} 시작 시간(시)`,
    breakStartMinute: (n: number) => `휴식 ${n} 시작 시간(분)`,
    breakEndHour: (n: number) => `휴식 ${n} 종료 시간(시)`,
    breakEndMinute: (n: number) => `휴식 ${n} 종료 시간(분)`,
    breakStartPlaceholder: '시작',
    breakEndPlaceholder: '종료',
    breakRemove: (n: number) => `휴식 ${n} 삭제`,
  },
  deactivateDialog: {
    /* 제목은 짧은 이름 — 교대명은 본문 대상 상자에(#360). */
    title: '교대 사용 중지',
    caption: '사용 중지 대상',
    question: '이 교대를 사용 중지하시겠습니까?',
    body: (name: string) =>
      `사용을 중지하면 ${name} 교대가 교대 선택 목록과 작업 시간 판정에서 제외됩니다. 기존 작업 기록과 실적은 유지됩니다.`,
    cancel: '취소',
    confirm: '사용 중지',
  },
  activateDialog: {
    title: '교대 다시 사용',
    caption: '다시 사용 대상',
    question: '이 교대를 다시 사용하시겠습니까?',
    body: (name: string) =>
      `재사용하면 ${name} 교대가 교대 선택 목록과 작업 시간 판정에 다시 포함됩니다.`,
    cancel: '취소',
    confirm: '재사용',
  },
  toast: {
    saved: '저장했습니다.',
    deactivated: '사용 중지했습니다.',
    activated: '재사용했습니다.',
  },
};
