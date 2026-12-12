import { messages } from '@omf-mes/i18n';

import type { ShipmentProgressCode } from './types';

export const progressLabel = (code: string): string =>
  (messages.shipmentSchedule.progressCodes as Record<string, string | undefined>)[code] ?? code;

export const SHIPMENT_PROGRESS_CODES: readonly ShipmentProgressCode[] = [
  'NOT_ALLOCATED',
  'PARTIALLY_ALLOCATED',
  'PICKING',
  'PICKED',
  'PARTIALLY_SHIPPED',
  'SHIPPED',
];
