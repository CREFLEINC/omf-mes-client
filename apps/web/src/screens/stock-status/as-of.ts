import { formatPlantDateTime } from '../../patterns/plant-time';

export const formatTransactionAt = (at: string | null): string | null => {
  if (at === null || at === '') return null;

  return formatPlantDateTime(at);
};
