import type { components } from '@omf-mes/api-client';

export type WorkCalendarApplication = components['schemas']['WorkCalendarApplication'];

export const TARGET_TYPES = {
  plant: 'PLANT',
  equipmentGroup: 'EQUIPMENT_GROUP',
} as const;

export type TargetTypeCode = (typeof TARGET_TYPES)[keyof typeof TARGET_TYPES];

export const unassignedPlantCount = (
  plantIds: readonly string[],
  plantApplications: readonly WorkCalendarApplication[],
): number | null => {
  if (plantIds.length === 0) return null;

  const assigned = new Set(
    plantApplications
      .filter((item) => item.targetTypeCode === TARGET_TYPES.plant)
      .map((item) => String(item.targetId)),
  );

  return plantIds.filter((plantId) => !assigned.has(plantId)).length;
};

export const targetTypeLabel = (
  targetTypeCode: string,
  labels: { plant: string; equipmentGroup: string },
): string => {
  if (targetTypeCode === TARGET_TYPES.plant) return labels.plant;
  if (targetTypeCode === TARGET_TYPES.equipmentGroup) return labels.equipmentGroup;

  return targetTypeCode;
};
