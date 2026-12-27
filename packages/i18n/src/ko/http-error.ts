export const httpError = {
  title: '요청을 처리하지 못했습니다',
  loadTitle: '목록을 불러오지 못했습니다',
  description: '잠시 뒤 재시도하세요. 지속적인 요청 불가 시 담당자에게 문의하세요.',
  offline: '네트워크 연결이 끊겼습니다. 연결을 확인한 뒤 다시 시도하세요.',
  forbidden: '이 작업을 수행할 권한이 없습니다. 권한이 필요하면 담당자에게 문의하세요.',
  deviceExpired: '등록 정보가 만료됐습니다. 관리자에게 새 QR을 요청하세요.',
  deviceNotAllowed:
    '이 기기에서는 이 정보를 조회할 수 없습니다. 관리자에게 기기 설정을 확인하세요.',
  deviceRejected: '이 기기의 요청이 받아들여지지 않았습니다. 관리자에게 기기 등록을 확인하세요.',
  loadServer: '정보를 불러오지 못했습니다. 잠시 뒤 다시 시도하세요.',
  screenTitle: '화면을 표시하지 못했습니다.',
  screenHint: '다시 시도해도 같으면 관리자에게 알려 주세요.',
  screenRestart: '다시 시작',
  screenHome: '홈으로',
} as const;
