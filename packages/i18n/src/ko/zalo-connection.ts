export const zaloConnection = {
  panes: { status: '연결 상태', connection: 'Zalo 발송 설정', templates: '템플릿 조회' },
  chips: {
    connectionError: '연결 오류',
    deliveryOff: '발송 OFF',
  },
  fields: {
    appId: '앱 ID',
    secretKey: '앱 비밀 키',
    refreshToken: '갱신 토큰',
    paramMaxLength: '변수 값 길이 제한',
    templateId: '템플릿 ID',
    templateIdFor: (name: string): string => `${name} 템플릿 ID`,
    expiresAt: '액세스 토큰 만료 일시',
    refreshedAt: '마지막 갱신 일시',
    params: '템플릿 변수',
    errorCode: '오류 코드',
    errorMessage: '오류 원문',
  },
  values: {
    registered: '등록',
    notRegistered: '미등록',
    none: '—',
    charUnit: '자',
  },
  actions: {
    register: '등록',
    change: '수정',
    copy: '변수명 복사',
    copyFor: (eventName: string): string => `${eventName} 변수명 복사`,
    revert: '취소',
    save: '저장',
    errorDetail: '오류 상세',
    reload: '다시 불러오기',
  },
  state: {
    saved: '저장했습니다',
    copied: '템플릿 변수를 복사했습니다.',
    reauth: '고객사 Zalo 담당자에게 새 갱신 토큰을 받아 수정을 눌러 등록해 주세요',
    lastError: (code: string): string =>
      code === '-124'
        ? 'Zalo 액세스 토큰이 유효하지 않습니다.'
        : 'Zalo 연결 중 오류가 발생했습니다.',
    conflict: '다른 사용자가 먼저 저장했습니다. 다시 불러온 뒤 저장해 주세요',
  },
  handover: {
    title: '인계 작업 템플릿',
    copyFor: (typeName: string): string => `${typeName} 인계 작업 변수명 복사`,
    templateIdHelp:
      'Zalo OA에서 등록한 템플릿 ID를 입력해 주세요. ID를 비워 두면 알림센터로만 발송됩니다.',
  },
  errors: {
    appId: '앱 ID는 숫자 1~40자로 입력해 주세요.',
    secretRequired: '새 값을 입력해 주세요. 변경하지 않으려면 취소를 눌러 주세요.',
    secretTooLong: (max: number): string => `${String(max)}자를 넘을 수 없습니다.`,
    paramMaxLength: '20~400 사이의 정수를 입력해 주세요.',
    templateId: '템플릿 ID는 영문 또는 숫자 1~40자로 입력하거나 비워 주세요.',
  },
  workspace: {
    search: '템플릿 검색',
    searchPlaceholder: '템플릿명, 템플릿 변수 또는 템플릿 ID를 입력하세요',
    apply: '조회',
    clear: '초기화',
    list: '템플릿 목록',
    kind: '구분',
    name: '템플릿명',
    templateId: '템플릿 ID',
    kindWithCount: (label: string, count: number): string => `${label} ${String(count)}건`,
    kinds: { event: '이벤트', handover: '인계 작업' },
    empty: '조건에 맞는 템플릿이 없습니다.',
  },
} as const;
