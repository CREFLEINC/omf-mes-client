import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

export type EquipmentHierarchy = components['schemas']['EquipmentHierarchy'];

const SEPARATOR = ' > ';

export const hierarchyText = (hierarchy: EquipmentHierarchy): string =>
  [hierarchy.plantName, ...hierarchy.groupNames, hierarchy.equipmentName]
    .filter((part) => part.trim() !== '')
    .join(SEPARATOR);

export const groupAssignmentNote = (hierarchy: EquipmentHierarchy): string | null =>
  hierarchy.groupAssigned ? null : messages.equipmentMaster.values.noGroupAssigned;
