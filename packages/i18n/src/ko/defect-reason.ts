/**
 * 불합격 사유(불량코드 · 수량 · 내용) 줄 — IQC · 출하 OQC 결과 입력이 함께 쓴다(사용자 결정 2026-12-09 · 서버 #1278 · #1280).
 * 고르는 목록은 그 의뢰의 검사 기준 불량코드, 없으면 전체.
 */
export const defectReason = {
  title: '불합격 사유',
  code: '불량코드',
  qty: '수량',
  description: '내용',
  descriptionPlaceholder: '위치 · 모양 등',
  codePlaceholder: '불량코드 선택',
  add: '불량',
  remove: (index: number): string => `${String(index)}번째 불량 지우기`,
  /** 검사 기준이 없거나 기준에 불량코드가 없을 때 — 전체 목록으로 대신한다 */
  noPlan: '검사 기준이 없어 전체 불량코드가 표시됩니다.',
  emptyList: '검사 기준에 불량코드가 없어 전체 불량코드가 표시됩니다.',
  incomplete: '불량코드와 수량(0보다 큼)을 함께 입력하세요.',
  loadFailed: '불량코드를 불러오지 못했습니다.',
} as const;
