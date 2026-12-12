import { formatPlantDateTime } from '../../patterns/plant-time';

export const formatAsOf = (updatedAt: number | null): string | null => {
  if (updatedAt === null || updatedAt === 0) return null;

  return formatPlantDateTime(new Date(updatedAt).toISOString());
};

export const formatTransactionAt = (at: string | null): string | null => {
  if (at === null || at === '') return null;

  return formatPlantDateTime(at);
};
