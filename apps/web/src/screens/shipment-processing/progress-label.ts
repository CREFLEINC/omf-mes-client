import { messages } from '@omf-mes/i18n';

import type { StatusWords } from '../../patterns/status-words';

export const SHIPMENT_PROGRESS_WORDS = {
  NOT_ALLOCATED: 'Open',
  PARTIALLY_ALLOCATED: 'Partial',
  PICKING: 'Picking',
  PICKED: 'Picked',
  PARTIALLY_SHIPPED: 'Partial',
  SHIPPED: 'Done',
} as const satisfies StatusWords;

export const shipmentProgressLabel = (code: string): string => {
  const labels: Record<string, string> = messages.shipmentProcessing.list.progressCodes;
  return labels[code] ?? code;
};
