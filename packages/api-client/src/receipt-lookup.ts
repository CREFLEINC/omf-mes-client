import type { NoParameters } from './forward-contract';
import type { components } from './generated/api';
import type { Read } from './material-stock';

type Schemas = components['schemas'];

export interface ReceiptLookupCandidate {
  goodsIssue: Schemas['GoodsIssue'];
  lines: Schemas['GoodsIssueLine'][];
  materialIssueRequest: {
    issueRequestNo: string;
    requestTypeCode: 'WORK_ORDER' | 'REPLENISHMENT';
    workOrderId: number | null;
    workOrderNo: string | null;
    destinationLocationId: number | null;
  } | null;
}

export interface ReceiptLookup {
  lot: { lotId: number; lotNo: string } | null;
  candidates: ReceiptLookupCandidate[];
}

export interface ReceiptLookupPaths {
  '/logistics/shopfloor-receipts:lookup': Read<
    { goodsIssueLineId?: number; code?: string },
    ReceiptLookup
  >;
}
