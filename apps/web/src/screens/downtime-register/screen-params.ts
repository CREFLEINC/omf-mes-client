
export const EQUIPMENT_PARAM = 'equipmentId';

export const readEquipmentId = (params: URLSearchParams): number | null => {
  const raw = params.get(EQUIPMENT_PARAM);
  if (raw === null || !/^\d+$/.test(raw)) return null;

  const value = Number(raw);

  return Number.isSafeInteger(value) && value > 0 ? value : null;
};
