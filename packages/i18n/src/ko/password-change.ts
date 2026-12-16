export const passwordChange = {
  title: '비밀번호 변경',
  fields: {
    currentPassword: '현재 비밀번호',
    newPassword: '새 비밀번호',
    confirmPassword: '새 비밀번호 확인',
  },
  notice: (minLength: number): string => `${String(minLength)}자 이상, 현재 비밀번호와 다른 값`,
  forcedNotice: '임시 비밀번호로 로그인했습니다. 새 비밀번호로 변경해 주세요.',
  actions: {
    submit: '변경',
    show: (fieldLabel: string): string => `${fieldLabel} 보기`,
    hide: (fieldLabel: string): string => `${fieldLabel} 숨기기`,
  },
  hints: {
    capsLock: 'Caps Lock이 켜져 있습니다', // ui-check-ignore: C-13 키보드 글쇠에 적힌 이름 그대로
  },
  toast: {
    changed: '비밀번호를 바꿨습니다. 다음 로그인부터 새 비밀번호를 사용하세요.',
  },
  banner: {
    failureTitle: '비밀번호를 바꾸지 못했습니다',
    unconfirmedTitle: '비밀번호가 바뀌었는지 확인하지 못했습니다',
    networkUnconfirmed:
      '응답이 오지 않아 바뀌었는지 확인하지 못했습니다. 이미 바뀌었을 수 있습니다. 다시 시도해도 같은 요청이라 두 번 적용되지 않습니다.',
  },
  validation: {
    currentRequired: '현재 비밀번호를 입력해 주세요.',
    newRequired: '새 비밀번호를 입력해 주세요.',
    confirmRequired: '새 비밀번호를 한 번 더 입력해 주세요.',
    tooShort: (minLength: number): string => `${String(minLength)}자 이상 입력해 주세요.`,
    sameAsCurrent: '현재 비밀번호와 다른 값을 입력해 주세요.',
    confirmMismatch: '새 비밀번호와 다릅니다.',
    currentMismatch: '현재 비밀번호가 맞지 않습니다.',
  },
} as const;
