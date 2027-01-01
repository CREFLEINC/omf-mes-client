import type { Json, NoParameters, Op } from './forward-contract';
import type { components, paths } from './generated/api';
import type { PickingIssueScan } from './picking-issue-scans';

type DetailPath = paths['/logistics/picking-orders/{pickingOrderId}'];
type ErrorBody = Json<components['schemas']['ErrorResponse']>;

export interface PickingZoneSelection {
  terminalId: number;
  workerNo: string;
  zones: string[];
}

export interface PickingZonePaths {
  '/logistics/picking-orders/{pickingOrderId}': Omit<DetailPath, 'get'> & {
    get: Omit<DetailPath['get'], 'responses'> & {
      responses: Omit<DetailPath['get']['responses'], 200> & {
        200: Json<
          components['schemas']['PickingOrderDetailResponse'] & {
            zoneSelections?: PickingZoneSelection[];
            issueScans?: PickingIssueScan[];
          }
        >;
      };
    };
  };
  '/logistics/picking-orders/{pickingOrderId}/my-zones': {
    parameters: NoParameters;
    get?: never;
    put: Op<
      {
        query?: never;
        header: { 'X-Worker-No': string };
        path: { pickingOrderId: number };
        cookie?: never;
      },
      { content: { 'application/json': { zones: string[] } } },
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
