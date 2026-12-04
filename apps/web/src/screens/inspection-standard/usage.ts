import type { PlanFilters } from './types';

/**
 * 사용 여부로 거르기 — 전체(미사용 포함) · 사용(기본) · 미사용만. 조회 조건의 「사용 유무」 선택 칸이 고른다(사용자 지시
 * 2026-12-04 — 탭 줄 오른쪽 칩에서 옮겼다). 주소에는 `includeInactive` · `inactiveOnly` 두 값으로 실린다.
 */
export type PlanUsage = 'all' | 'active' | 'inactive';

export const usageOf = (filters: PlanFilters): PlanUsage =>
  filters.inactiveOnly ? 'inactive' : filters.includeInactive ? 'all' : 'active';

export const withUsage = (filters: PlanFilters, usage: PlanUsage): PlanFilters => ({
  ...filters,
  includeInactive: usage !== 'active',
  inactiveOnly: usage === 'inactive',
});
