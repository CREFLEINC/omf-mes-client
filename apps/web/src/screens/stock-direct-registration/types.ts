import type { ChipStatus } from '@crefle/web-ui';
import type {
  StockDirectRegistration,
  StockDirectRegistrationCreate,
  components,
} from '@omf-mes/api-client';

import type { StatusWord } from '../../patterns/status-words';

export type Registration = StockDirectRegistration;
export type RegistrationCreate = StockDirectRegistrationCreate;
export type LotTypeCode = RegistrationCreate['lotTypeCode'];
export type Location = components['schemas']['Location'];
export type Warehouse = components['schemas']['Warehouse'];
export type RoutingOperation = components['schemas']['RoutingOperation'];
export type PageMeta = components['schemas']['PageMeta'];

export const LOT_TYPES: readonly LotTypeCode[] = ['MATERIAL', 'PRODUCTION', 'WIP'];

export const isLotType = (value: string | null | undefined): value is LotTypeCode =>
  LOT_TYPES.includes(value as LotTypeCode);

export const ITEM_TYPES_BY_LOT_TYPE: Record<LotTypeCode, readonly string[]> = {
  MATERIAL: ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL', 'MERCHANDISE'],
  PRODUCTION: ['FINISHED', 'SEMI_FINISHED'],
  WIP: ['FINISHED', 'SEMI_FINISHED'],
};

export type RowStatus = 'POSTED' | 'PENDING' | 'REJECTED';

export const rowStatusOf = (
  row: Pick<Registration, 'statusCode' | 'approvalStatusCode'>,
): RowStatus | null => {
  if (row.statusCode === 'POSTED') return 'POSTED';
  switch (row.approvalStatusCode) {
    case 'PENDING':
    case 'REJECTED':
      return row.approvalStatusCode;
    default:
      return null;
  }
};

export interface SelectOption {
  value: string;
  label: string;
}

export const STATUS_TONE: Record<RowStatus, ChipStatus> = {
  PENDING: 'info',
  REJECTED: 'error',
  POSTED: 'idle',
};

export const STATUS_WORDS: Record<RowStatus, StatusWord> = {
  PENDING: 'Pending',
  REJECTED: 'Rejected',
  POSTED: 'Posted',
};

export type LinkKind = 'purchaseOrder' | 'productionOrder';

export const linkKindOf = (
  row: Pick<Registration, 'statusCode' | 'lotTypeCode' | 'linkedAt'>,
): LinkKind | null => {
  if (row.statusCode !== 'POSTED') return null;
  if (row.linkedAt !== null && row.linkedAt !== undefined) return null;
  if (row.lotTypeCode === 'MATERIAL') return 'purchaseOrder';
  if (row.lotTypeCode === 'PRODUCTION') return 'productionOrder';
  return null;
};

export const ERP_MESSAGE_STATUSES = ['PENDING', 'PROCESSING', 'DONE', 'FAILED'] as const;
export type ErpMessageStatus = (typeof ERP_MESSAGE_STATUSES)[number];
export const isErpMessageStatus = (value: string | null | undefined): value is ErpMessageStatus =>
  ERP_MESSAGE_STATUSES.includes(value as ErpMessageStatus);
