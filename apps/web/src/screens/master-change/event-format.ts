import { formatPlantDateTime } from '../../patterns/plant-time';

export const formatDateTime = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;

  return formatPlantDateTime(value);
};

export const formatValue = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value === '' ? null : value;
  if (typeof value === 'object') return JSON.stringify(value);

  return String(value);
};
