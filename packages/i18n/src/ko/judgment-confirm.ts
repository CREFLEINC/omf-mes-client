export const judgmentConfirm = {
  title: '판정 확정',
  question: '판정을 확정하시겠습니까?',
  requestNo: '검사 의뢰 번호',
  judgmentHeading: '최종 판정',
  resultRow: '검사 결과',
  accepted: '합격',
  rejected: '불합격',
  held: '보류',
  lotRow: 'LOT 상태',
  lotState: {
    release: '정상',
    hold: '불량',
    pending: '검사 대기',
    unknown: '변경',
  },
  pickedLotState: {
    release: '출하 가능',
    hold: '불량',
    pending: '변경 없음',
    unknown: '변경',
  },
  pqcLotState: {
    release: '정상',
    hold: '불합격량이 허용 기준을 넘으면 검사 대기',
    pending: '변경 없음',
    unknown: '변경',
  },
  applyHeading: '확정 시 적용 사항',
  irreversible:
    '확정 후 판정은 수정하거나 취소할 수 없습니다. 변경이 필요한 경우 재검사를 진행해야 합니다.',
  back: '취소',
  confirm: '판정 확정',
} as const;
