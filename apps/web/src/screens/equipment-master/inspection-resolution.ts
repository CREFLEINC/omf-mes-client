import { messages } from '@omf-mes/i18n';

import type { EquipmentInspectionAssignments } from './types';

const t = messages.equipmentMaster.inspection;

export const isInspected = (data: EquipmentInspectionAssignments): boolean =>
  data.resolvedFromLevelCode !== 'NONE';

export const hasOwnAssignment = (data: EquipmentInspectionAssignments): boolean =>
  data.resolvedFromLevelCode === 'EQUIPMENT';

export const resolutionText = (
  data: EquipmentInspectionAssignments,
  groupLabels: ReadonlyMap<number, string>,
): string => {
  if (data.resolvedFromLevelCode === 'NONE') return t.resolution.none;
  if (data.resolvedFromLevelCode === 'EQUIPMENT') return t.resolution.equipment;

  const groupId = data.resolvedFromGroupId ?? null;
  const label = groupId === null ? undefined : groupLabels.get(groupId);

  return label === undefined ? t.resolution.groupUnknown : t.resolution.group(label);
};

