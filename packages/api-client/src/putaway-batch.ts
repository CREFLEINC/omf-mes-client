import type { components } from './generated/api';

export interface PutawayBatch {
  locationId: number;
  confirmUndesignated?: boolean;
  businessDate: string;
  occurredAt: string;
  lots: { lotId: number }[];
}

export type PutawayBatchItem = Partial<components['schemas']['PutawayDirectResult']> & {
  lotId: number;
  putAway: boolean;
  error?: { code: string; message: string };
};

export interface PutawayBatchPaths {
  '/logistics/putaway-pending-lots:putaway': {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get?: never;
    put?: never;
    post: {
      parameters: {
        query?: never;
        header: { 'Idempotency-Key': string; 'X-Worker-No'?: string };
        path?: never;
        cookie?: never;
      };
      requestBody: { content: { 'application/json': PutawayBatch } };
      responses: {
        200: {
          headers: Record<string, unknown>;
          content: { 'application/json': { results: PutawayBatchItem[] } };
        };
      };
    };
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
