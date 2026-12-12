
export const INSPECTION_HUB_COUNTS_KEY = ['inspection-hub-counts'] as const;

export type InspectionHubStatus = 'REQUESTED' | 'IN_PROGRESS' | 'COMPLETED';

export const toInspectionHubStatus = (
  raw: string | null,
  statuses: readonly InspectionHubStatus[],
): InspectionHubStatus | null => statuses.find((status) => status === raw) ?? null;
