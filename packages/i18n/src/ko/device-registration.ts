export const deviceRegistration = {
  title: '기기 등록',
  checking: '등록 상태를 확인하는 중입니다',
  unregistered: {
    title: '이 기기는 아직 등록되지 않았습니다',
  },
  code: {
    label: '등록 코드',
    submit: '등록 코드로 등록',
    switch: '등록 코드 직접 입력',
  },
  camera: {
    start: 'QR 촬영으로 돌아가기',
    preparing: '카메라를 준비하는 중입니다',
    unsupported: '이 기기에서 카메라 인식을 쓸 수 없습니다',
    failed: '카메라를 잠시 쓸 수 없습니다',
    stalled: '카메라 화면이 검게 보이면 다시 시도해 주세요',
    denied: '카메라 권한이 없어 등록 QR을 읽을 수 없습니다',
  },
  localNetwork: {
    denied: '근처 기기 권한이 없어 사내망에서는 연결되지 않을 수 있습니다',
  },
  offline: {
    title: '연결되지 않아 등록할 수 없습니다',
  },
  receiving: {
    title: '작업자 정보를 받는 중입니다',
  },
  rejected: {
    title: '등록 코드를 확인할 수 없습니다',
  },
  wrongType: {
    title: '모바일 기기용 등록 코드가 아닙니다',
  },
  retry: '다시 시도',
  terminal: {
    label: '기기',
  },
  registered: {
    title: '등록되었습니다',
    confirm: '확인',
  },
  signIn: {
    title: '사번 확인',
    label: '사번',
    confirm: '확인',
    change: '사용자 전환',
    toWork: '작업 목록으로',
    unknown: '등록되지 않았거나 재직 중이 아닌 사번입니다',
    noDirectory: '작업자 정보를 아직 받지 못했습니다',
    keypad: {
      label: '사번 입력',
      backspace: '한 자 지우기',
      clear: '모두 지우기',
    },
    unregister: {
      open: '기기 등록 해제',
      title: '기기 등록을 해제하시겠습니까?',
      notice:
        '등록 해제 후에는 이 기기를 사용할 수 없습니다.\n다시 사용하려면 관리자에게 새 등록 QR을 받아야 합니다.',
      pending: (count: string) => `보내지 못한 기록 ${count}건이 사라집니다`,
      returned: (count: string) => `전송 실패한 기록 ${count}건도 사라집니다`,
      counting: '보내지 못한 기록을 세는 중입니다',
      failed: '등록을 해제하지 못했습니다. 다시 시도해 주십시오',
      confirm: '등록 해제',
      cancel: '취소',
      blocked: {
        title: '기기 등록을 해제할 수 없습니다',
        pending: (count: string) => `보내지 못한 기록 ${count}건이 남아 있습니다`,
        returned: (count: string) => `전송 실패한 기록 ${count}건이 남아 있습니다`,
        notice:
          '전송 대기 기록은 모두 보내고, 전송 실패한 기록은 목록에서 내린 뒤 다시 시도해 주세요.',
        close: '닫기',
      },
      code: {
        label: '기기 코드',
        prompt: (code: string) => `해제하려면 이 기기 코드(${code})를 입력해 주세요.`,
      },
    },
    current: {
      label: '현재 작업자',
      notice: '이 기기의 기록은 이 사번으로 남습니다.',
    },
  },
  device: {
    label: '기기 정보',
    unknown: '기기 정보를 읽지 못했습니다',
  },
} as const;
