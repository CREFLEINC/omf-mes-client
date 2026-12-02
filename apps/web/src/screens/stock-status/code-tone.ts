import type { ChipStatus } from '@crefle/web-ui';

/**
 * 품질 상태(LOT_STATUS) 칩의 색 — LOT 상태 조회 화면과 같다(사용자 지시 2026-12-02 「정상이면 초록」).
 * 정상 초록 · 검사 대기 노랑 · 불량 빨강, 그 밖(폐기 · 모르는 코드)은 무채색.
 */
export const qualityTone = (code: string): ChipStatus => {
  if (code === 'NORMAL') return 'success';
  if (code === 'INSPECTION_PENDING') return 'warning';
  if (code === 'DEFECTIVE') return 'error';
  return 'idle';
};

/** 재고 상태(INVENTORY_STATUS) 칩의 색 — 가용 초록 · 보류 노랑 · 차단 빨강 · 운송중 파랑, 그 밖은 무채색. */
export const inventoryTone = (code: string): ChipStatus => {
  if (code === 'AVAILABLE') return 'success';
  if (code === 'ON_HOLD') return 'warning';
  if (code === 'BLOCKED') return 'error';
  if (code === 'IN_TRANSIT') return 'info';
  return 'idle';
};
