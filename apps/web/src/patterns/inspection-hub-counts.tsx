/*
 * 검사 조회·판정 탭 줄의 상태 건수 칩(대기 · 진행 · 완료)은 걷었다(사용자 지시 2026-12-04). 상태 값 · 키만 남는다 —
 * 주소의 상태 조건을 읽고, 저장 · 확정 뒤 무효화하던 키를 그대로 둔다(지워도 되지만 부르는 곳이 여럿이다).
 */

/** 검사 의뢰 상태 건수 조회의 앞머리 — 저장 · 확정으로 의뢰 상태가 바뀌면 화면이 이 키를 무효화한다(#197). */
export const INSPECTION_HUB_COUNTS_KEY = ['inspection-hub-counts'] as const;

/** 상태 조건으로 쓰는 검사 의뢰 상태. 화면마다 고른다 — IQC 는 대기 큐라 완료가 없다. */
export type InspectionHubStatus = 'REQUESTED' | 'IN_PROGRESS' | 'COMPLETED';

/** 주소·상태에서 읽은 값이 상태 조건인가 — 모르는 값은 거르지 않는다. */
export const toInspectionHubStatus = (
  raw: string | null,
  statuses: readonly InspectionHubStatus[],
): InspectionHubStatus | null => statuses.find((status) => status === raw) ?? null;
