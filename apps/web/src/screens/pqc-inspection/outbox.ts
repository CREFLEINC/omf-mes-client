import type { components } from '@omf-mes/api-client';

import type { SplitError } from '../../patterns/master';

type InspectionResultCreate = components['schemas']['InspectionResultCreate'];

export interface Outbox {
  pendingCount: number;
  sentCount: number;
  isOnline: boolean;
  enqueue: (workerNo: string, body: InspectionResultCreate) => void;
  rejection: SplitError | null;
  rejectedStatusCode: string | null;
  clearRejection: () => void;
  isStalled: boolean;
  retryNow: () => void;
  hasPendingConfirm: (inspectionRequestId: number) => boolean;
}
