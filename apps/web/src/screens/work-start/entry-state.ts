export interface WorkStartEntryState {
  workOrderId: number;
  allEquipment: boolean;
}

export const entryStateOf = (value: unknown): WorkStartEntryState | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { workOrderId, allEquipment } = value as Partial<WorkStartEntryState>;
  return typeof workOrderId === 'number' && Number.isInteger(workOrderId) && workOrderId > 0
    ? { workOrderId, allEquipment: allEquipment === true }
    : null;
};
