import { messages } from '@omf-mes/i18n';

export const shipmentProgressLabel = (code: string): string => {
  const labels: Record<string, string> = messages.shipmentProcessing.list.progressCodes;
  return labels[code] ?? code;
};
