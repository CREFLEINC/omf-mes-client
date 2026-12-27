import type { Json, Op } from './forward-contract';
import type { components, paths } from './generated/api';

export interface WorkOrderWatchSession {
  workSessionId: number;
  terminalId: number;
  moldConfirmedAt?: string;
}

export interface WorkOrderWatch {
  workOrderId: number;
  workOrderNo: string;
  statusCode: components['schemas']['WorkOrder']['statusCode'];
  versionNo: number;
  openSessions: WorkOrderWatchSession[];
}

type DetailResponses = paths['/production/work-orders/{workOrderId}']['get']['responses'];

export interface LightReadPaths {
  '/production/work-orders/{workOrderId}/watch': {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: Op<
      { query?: never; header?: never; path: { workOrderId: number }; cookie?: never },
      never,
      Omit<DetailResponses, 200> & { 200: Json<WorkOrderWatch> }
    >;
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
