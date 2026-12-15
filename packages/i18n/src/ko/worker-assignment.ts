import { common } from './common';

export const workerAssignment = {
  registration: {
    title: '단말 등록',
    guide:
      '관리 웹에서 발급받은 등록 코드 QR을 스캐너로 읽거나, [직접 입력]을 눌러 복사한 등록 코드를 붙여넣어 주세요.',
    tokenLabel: '등록 코드',
    paste: '붙여넣기',
    clear: '입력 초기화',
    verify: '단말 등록',
    verifying: '확인하는 중…',
    confirmHeading: '단말 등록 확인',
    confirmTitle: '아래 단말 정보를 확인해 주세요.',
    apply: '등록 적용',
    restart: '재입력',
    reRegister: '단말 재등록',
    terminalCode: '단말 코드',
    equipment: '설비',
    process: '공정',
    warehouse: '창고',
    processUnknown: '확인하지 못함',
    unassigned: '미지정',
    preparing: '단말 등록 확인 및 업무 준비 중…',
    prepareFailedTitle: '단말 등록 확인 또는 업무 준비에 실패했습니다',
    prepareFailedBody: '보관된 코드는 유지됩니다. 연결과 단말 권한을 확인하고 다시 시도하세요.',
    retryPrepare: '준비 재시도',
    storedFailure: {
      malformed:
        '이 단말에 보관돼 있던 등록 코드가 올바른 값이 아니어서 지웠습니다. 관리웹에서 받은 등록 코드를 붙여넣으세요.',
      rejected:
        '이 단말에 보관돼 있던 등록 코드는 더 이상 쓸 수 없어 지웠습니다. 관리웹에서 이 단말의 등록 코드를 다시 발급받아 붙여넣으세요.',
      foreign:
        '이 단말에 보관돼 있던 등록 코드는 다른 단말의 것이어서 지웠습니다. 이 단말에 맞는 등록 코드를 붙여넣으세요.',
      wrongType:
        '이 단말에 보관돼 있던 등록 코드는 POP 단말용이 아니어서 지웠습니다. 관리자에게 맞는 등록 정보를 요청하세요.',
    },
    failure: {
      malformed: '등록 코드 값이 올바르지 않습니다. 관리웹 발급 창에서 다시 복사해 붙여넣으세요.',
      rejected:
        '이 등록 코드는 더 이상 쓸 수 없습니다. 관리웹에서 이 단말의 등록 코드를 다시 발급받으세요.',
      unreachable: '서버에 연결하지 못해 확인하지 못했습니다. 연결을 확인하고 다시 시도하세요.',
      foreign: '다른 단말의 등록 코드입니다. 이 단말에 맞는 등록 코드를 관리자에게 요청하세요.',
      wrongType: 'POP 단말용 등록 코드가 아닙니다. 관리자에게 등록 코드를 다시 요청하세요.',
      offline: '단말 등록은 연결된 상태에서만 할 수 있습니다. 연결을 확인하고 다시 시도하세요.',
      noStore: '이 단말에는 등록 코드를 보관할 수 없습니다. 설치 담당자에게 알려 주세요.',
      queueBlocked:
        '아직 서버로 보내지 못한 기록이 {count}건 남아 있어 다른 단말로 바꿀 수 없습니다. 연결을 회복해 전송이 끝난 뒤에 다시 시도하세요.',
    },
  },
  header: {
    brand: 'OMF-MES POP',

    online: common.connection.online,
    offline: common.connection.offline,
  },

  input: {
    heading: '사번 입력',
    workerNo: '사번',
    submit: '사번 확인',
    checking: '확인 중',
    unusual: '사번이 6자리 숫자와 다릅니다. 다시 입력하세요.',
  },

  offline: {
    note: '오프라인입니다. 미리 받아 둔 작업자 목록으로 확인합니다.',
  },

  current: {
    pendingQueue: (count: number): string =>
      `보내지 못한 기록 ${count}건이 이전 사번으로 남아 있습니다`,
    otherPlant: '다른 공장 소속입니다.',
  },

  error: {
    unknown: '등록되지 않은 사번입니다.',
    inactive: '현재 재직 중이 아닌 사번입니다. 관리자에게 문의하세요',
    lookupFailed: '사번을 확인하지 못했습니다. 잠시 후 다시 시도하세요.',
    noDirectory: '작업자 목록을 아직 받지 못했습니다. 연결된 상태에서 한 번 실행해야 합니다',
  },
} as const;
