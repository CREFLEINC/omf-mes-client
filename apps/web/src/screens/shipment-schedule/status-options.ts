import { messages } from '@omf-mes/i18n';

import type { StatusWord } from '../../patterns/status-words';
import type { ErpChipValue, ShipmentProgressCode } from './types';

export const progressLabel = (code: string): string =>
  (messages.shipmentSchedule.progressCodes as Record<string, string | undefined>)[code] ?? code;

export const PROGRESS_WORDS: Record<ShipmentProgressCode, StatusWord> = {
  NOT_ALLOCATED: 'Open',
  PARTIALLY_ALLOCATED: 'Partial',
  PICKING: 'Picking',
  PICKED: 'Picked',
  PARTIALLY_SHIPPED: 'Partial',
  SHIPPED: 'Done',
};

export const ERP_SEND_WORDS: Record<ErpChipValue, StatusWord> = {
  NOT_QUEUED: 'Open',
  PENDING: 'Wait',
  SENT: 'Sent',
  SEND_ERROR: 'Error',
  NOT_SENT_NO_SALES_ORDER: 'Skip',
  CANCELLED: 'Canceled',
};

export const SHIPMENT_PROGRESS_CODES: readonly ShipmentProgressCode[] = [
  'NOT_ALLOCATED',
  'PARTIALLY_ALLOCATED',
  'PICKING',
  'PICKED',
  'PARTIALLY_SHIPPED',
  'SHIPPED',
];
