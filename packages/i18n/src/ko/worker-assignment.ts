import { common } from './common';

export const workerAssignment = {
  registration: {
    title: '단말 등록',
    guide:
      '관리웹에서 발급한 등록 코드 QR을 스캔하거나, 직접 입력을 눌러 복사한 등록 코드를 붙여 넣어 주세요.',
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
    prepareFailedBody:
      '저장된 등록 코드는 유지됩니다. 연결과 단말 권한을 확인하고 다시 시도해 주세요.',
    retryPrepare: '준비 재시도',
    storedFailure: {
      malformed:
        '이 단말에 저장된 등록 코드가 올바르지 않아 삭제했습니다. 관리웹에서 발급한 등록 코드를 붙여 넣어 주세요.',
      rejected:
        '이 단말에 저장된 등록 코드는 더 이상 사용할 수 없어 삭제했습니다. 관리웹에서 이 단말의 등록 코드를 다시 발급해 붙여 넣어 주세요.',
      foreign:
        '이 단말에 저장된 등록 코드는 다른 단말의 코드라 삭제했습니다. 이 단말의 등록 코드를 붙여 넣어 주세요.',
      wrongType:
        '이 단말에 저장된 등록 코드는 POP 단말용이 아니라 삭제했습니다. 관리자에게 POP 단말용 등록 코드를 요청해 주세요.',
    },
    failure: {
      malformed: '등록 코드가 올바르지 않습니다. 관리웹 발급 창에서 다시 복사해 붙여 넣어 주세요.',
      rejected:
        '더 이상 사용할 수 없는 등록 코드입니다. 관리웹에서 이 단말의 등록 코드를 다시 발급해 주세요.',
      unreachable: '서버에 연결하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.',
      foreign: '다른 단말의 등록 코드입니다. 관리자에게 이 단말의 등록 코드를 요청해 주세요.',
      wrongType: 'POP 단말용 등록 코드가 아닙니다. 관리자에게 등록 코드를 다시 요청해 주세요.',
      offline: '단말 등록은 연결된 상태에서만 할 수 있습니다. 연결을 확인하고 다시 시도해 주세요.',
      noStore: '이 단말에는 등록 코드를 저장할 수 없습니다. 설치 담당자에게 알려 주세요.',
      queueBlocked:
        '미전송 기록 {count}건이 남아 있어 다른 단말로 변경할 수 없습니다. 연결을 복구해 전송이 완료된 뒤 다시 시도해 주세요.',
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
    unusual: '사번은 6자리 숫자입니다. 다시 입력해 주세요.',
  },

  offline: {
    note: '오프라인 상태입니다. 저장된 작업자 목록으로 확인합니다.',
  },

  current: {
    pendingQueue: (count: number): string => `이전 사번의 미전송 기록 ${count}건이 남아 있습니다`,
    otherPlant: '다른 공장 소속입니다.',
  },

  error: {
    unknown: '등록되지 않은 사번입니다.',
    inactive: '재직 중이 아닌 사번입니다. 관리자에게 문의해 주세요.',
    lookupFailed: '사번을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',
    noDirectory: '작업자 목록이 없습니다. 연결된 상태에서 한 번 실행해 주세요.',
  },
} as const;
