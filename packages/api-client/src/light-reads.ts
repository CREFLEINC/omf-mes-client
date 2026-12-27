import type { Json, Op } from './forward-contract';
import type { components, paths } from './generated/api';
import type { Read } from './material-stock';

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

/** 권한이 없는 항목은 아예 오지 않는다. */
export interface PendingCounts {
  iqc?: number;
  pqc?: number;
  oqc?: number;
  inboundFinalize?: number;
  approvalMyTurn?: number;
  approvalRequested?: number;
  unreadNotifications: number;
}

type DetailResponses = paths['/production/work-orders/{workOrderId}']['get']['responses'];

type StatusEventsPath = paths['/trace/lot-status-events'];

export interface LightReadPaths {
  '/trace/lot-status-events': Read<
    NonNullable<StatusEventsPath['get']['parameters']['query']> & { page?: number; size?: number },
    {
      items: components['schemas']['LotStatusHistoryEvent'][];
      page: components['schemas']['PageMeta'];
    }
  >;
  '/app/pending-counts': Read<
    { iqcPlantIds?: number[]; inboundFinalizePlantId?: number },
    PendingCounts
  >;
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
