import { messages } from '@omf-mes/i18n';

import type {
  AssignmentDraftRow,
  InspectionItemAssignment,
  InspectionItemAssignmentInput,
} from './types';

const t = messages.equipmentMaster.inspection;

export const toDraftRow = (assignment: InspectionItemAssignment): AssignmentDraftRow => ({
  equipmentInspectionItemId: assignment.equipmentInspectionItemId,
  itemCode: assignment.itemCode,
  itemName: assignment.itemName,
  inspectionTypeCode: assignment.inspectionTypeCode,
  cycleTypeCode: assignment.cycleTypeCode,
  cycleInterval: String(assignment.cycleInterval),
  cycleBaseDate: assignment.cycleBaseDate ?? '',
  isActive: assignment.isActive,
});

export const newDraftRow = (item: {
  equipmentInspectionItemId: number;
  itemCode: string;
  itemName: string;
  inspectionTypeCode: string;
}): AssignmentDraftRow => ({
  ...item,
  cycleTypeCode: '',
  cycleInterval: '',
  cycleBaseDate: '',
  isActive: true,
});

export const toAssignmentInput = (row: AssignmentDraftRow): InspectionItemAssignmentInput => ({
  equipmentInspectionItemId: row.equipmentInspectionItemId,
  cycleTypeCode: row.cycleTypeCode,
  cycleInterval: Number(row.cycleInterval),
  cycleBaseDate: row.cycleBaseDate === '' ? null : row.cycleBaseDate,
  isActive: row.isActive,
});

export type RowErrors = Partial<Record<'cycleTypeCode' | 'cycleInterval', string>>;

export const validateRow = (row: AssignmentDraftRow): RowErrors => {
  const errors: RowErrors = {};

  if (row.cycleTypeCode === '') errors.cycleTypeCode = t.validation.required;

  const interval = Number(row.cycleInterval);

  if (row.cycleInterval.trim() === '') {
    errors.cycleInterval = t.validation.required;
  } else if (!Number.isSafeInteger(interval) || interval <= 0) {
    errors.cycleInterval = t.validation.intervalPositive;
  }

  return errors;
};

export const validateRows = (rows: readonly AssignmentDraftRow[]): Map<number, RowErrors> => {
  const errors = new Map<number, RowErrors>();

  for (const row of rows) {
    const rowErrors = validateRow(row);

    if (Object.keys(rowErrors).length > 0) {
      errors.set(row.equipmentInspectionItemId, rowErrors);
    }
  }

  return errors;
};

export const cycleText = (
  assignment: Pick<InspectionItemAssignment, 'cycleTypeCode' | 'cycleInterval'>,
  cycleLabels: ReadonlyMap<string, string>,
): string =>
  t.cycleText(
    assignment.cycleInterval,
    cycleLabels.get(assignment.cycleTypeCode) ?? assignment.cycleTypeCode,
  );

export const selectableItems = <T extends { equipmentInspectionItemId: number }>(
  master: readonly T[],
  rows: readonly AssignmentDraftRow[],
): T[] => {
  const taken = new Set(rows.map((row) => row.equipmentInspectionItemId));

  return master.filter((item) => !taken.has(item.equipmentInspectionItemId));
};
