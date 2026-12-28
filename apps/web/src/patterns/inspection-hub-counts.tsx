export type InspectionHubStatus = 'REQUESTED' | 'IN_PROGRESS' | 'COMPLETED';

export const toInspectionHubStatus = (
  raw: string | null,
  statuses: readonly InspectionHubStatus[],
): InspectionHubStatus | null => statuses.find((status) => status === raw) ?? null;
