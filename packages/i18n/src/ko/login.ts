export const login = {
  title: '로그인',
  fields: {
    loginId: '아이디',
    password: '비밀번호',
  },
  actions: {
    submit: '로그인',
    showPassword: '비밀번호 보기',
    hidePassword: '비밀번호 숨기기',
  },
  hints: {
    capsLock: 'Caps Lock이 켜져 있습니다', // ui-check-ignore: C-13 키보드 글쇠에 적힌 이름 그대로
  },
  actionReasons: {
    submitting: '응답을 기다리는 중입니다.',
  },
  banner: {
    credentialsTitle: '로그인 정보 오류',
    credentials: '아이디 또는 비밀번호가 맞지 않습니다. 다시 확인해 주세요.',
    serverTitle: '서버 오류',
    server: '로그인을 처리하지 못했습니다. 잠시 뒤 다시 시도하고, 계속되면 관리자에게 알려 주세요.',
  },
} as const;
