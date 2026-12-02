/**
 * 반제품 후보의 「만든 W/O」 칸 — 재고 직접 등록 반제품(omf-all-around#376)은 만든 W/O 가 없어 서버가 키를 싣지 않는다.
 * 생성 타입(`WipCandidate.workOrderNo`)은 아직 필수라 여기서만 빈 값을 받아 「—」로 보인다.
 */
export const noWorkOrder = (workOrderNo: string | undefined): string => workOrderNo ?? '—';
