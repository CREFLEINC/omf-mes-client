export const session = {
  restoring: '로그인 상태를 확인하는 중입니다.',
  unknown: {
    title: '로그인 상태를 확인하지 못했습니다',
    body: '연결이 끊겨 로그인 상태를 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
    retry: '다시 시도',
  },
  actions: {
    signOut: '로그아웃',
    changePassword: '비밀번호 변경',
  },
  signOutFailure: {
    title: '로그아웃하지 못했습니다',
    body: '아직 로그인된 상태입니다. 다시 시도해 주세요.',
  },
} as const;
