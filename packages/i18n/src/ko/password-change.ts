export const passwordChange = {
  title: '비밀번호 변경',
  fields: {
    currentPassword: '현재 비밀번호',
    newPassword: '새 비밀번호',
    confirmPassword: '새 비밀번호 확인',
  },
  notice: (minLength: number): string =>
    `${String(minLength)}자 이상이어야 하고 현재 비밀번호와 달라야 합니다. 글자 종류를 섞어야 하는 규칙은 없습니다.`,
  actions: {
    submit: '변경',
  },
  toast: {
    changed: '비밀번호를 바꿨습니다. 다음 로그인부터 새 비밀번호를 사용하세요.',
  },
  banner: {
    failureTitle: '비밀번호를 바꾸지 못했습니다',
    unconfirmedTitle: '비밀번호가 바뀌었는지 확인하지 못했습니다',
    networkUnconfirmed:
      '응답이 오지 않아 바뀌었는지 확인하지 못했습니다. 이미 바뀌었을 수 있습니다 — 다시 시도해도 같은 요청이라 두 번 적용되지 않습니다.',
  },
  actionReasons: {
    incomplete:
      '변경은 현재 비밀번호와 새 비밀번호, 새 비밀번호 확인을 모두 입력하면 쓸 수 있습니다.',
    submitting: '변경은 응답을 기다리는 중입니다. 답이 오면 다시 쓸 수 있습니다.',
    invalid: '변경은 각 칸에 표시된 오류를 고치면 쓸 수 있습니다.',
  },
  validation: {
    tooShort: (minLength: number): string =>
      `새 비밀번호는 ${String(minLength)}자 이상이어야 합니다.`,
    sameAsCurrent: '새 비밀번호가 현재 비밀번호와 같습니다. 다른 값을 입력하세요.',
    confirmMismatch: '새 비밀번호와 확인 값이 다릅니다.',
    currentMismatch: '현재 비밀번호가 맞지 않습니다.',
  },
} as const;
