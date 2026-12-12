import type { components, paths } from '@omf-mes/api-client';

type GoodsReceiptCreate = components['schemas']['GoodsReceiptCreate'];
type GoodsReceiptLineCreate = components['schemas']['GoodsReceiptLineCreate'];
type PartnerQuery = NonNullable<paths['/mdm/partners']['get']['parameters']['query']>;

export const RECEIPT_TYPE_RETURN = 'RETURN';

export type SourceDocumentTypeCode = NonNullable<GoodsReceiptCreate['sourceDocumentTypeCode']>;
export const SOURCE_DOCUMENT_SHIPMENT = 'SHIPMENT' satisfies SourceDocumentTypeCode;

export type InventoryStatusCode = GoodsReceiptLineCreate['inventoryStatusCode'];
export const INVENTORY_STATUS_HOLD = 'ON_HOLD' satisfies InventoryStatusCode;

export const QUALITY_STATUS_PENDING = 'INSPECTION_PENDING';

export type PartnerRoleCode = NonNullable<PartnerQuery['roleTypeCode']>;
export const CUSTOMER_ROLE = 'CUSTOMER' satisfies PartnerRoleCode;

export const REASON_CODE_GROUP = 'GOODS_RECEIPT_REASON';
export const SHIPMENT_STATUS_CODE_GROUP = 'SHIPMENT_STATUS';

export const RETURN_REASON_CODES: readonly string[] = ['CUSTOMER_RETURN', 'CLAIM'];

export const SHIPMENT_STATUS_CANCELLED = 'CANCELLED';

export const LOOKUP_PAGE_SIZE = 200;

export interface CodeOption {
  value: string;
  label: string;
}
