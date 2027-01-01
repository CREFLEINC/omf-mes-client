import type { Json, NoParameters, Op } from './forward-contract';
import type { components } from './generated/api';

type ErrorBody = Json<components['schemas']['ErrorResponse']>;

export interface PickingIssueScanBody {
  lots: { pickingLineId: number; lotId: number }[];
  pickingCartIds: number[];
}

export interface PickingIssueScan extends PickingIssueScanBody {
  terminalId: number;
  workerNo: string;
}

export interface PickingIssueScanPaths {
  '/logistics/picking-orders/{pickingOrderId}/my-issue-scans': {
    parameters: NoParameters;
    get?: never;
    put: Op<
      {
        query?: never;
        header: { 'X-Worker-No': string };
        path: { pickingOrderId: number };
        cookie?: never;
      },
      Json<PickingIssueScanBody>,
      {
        204: { headers: { [name: string]: unknown }; content?: never };
        400: ErrorBody;
        401: ErrorBody;
      }
    >;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
