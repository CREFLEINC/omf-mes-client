export type StatusWord =
  | 'Abnormal'
  | 'Action'
  | 'Active'
  | 'Approved'
  | 'Auto'
  | 'Avail'
  | 'Blind'
  | 'Blocked'
  | 'Canceled'
  | 'Check'
  | 'Checking'
  | 'Closed'
  | 'Critical'
  | 'Cxl Req'
  | 'Date'
  | 'Done'
  | 'Draft'
  | 'Due'
  | 'Edited'
  | 'Enough'
  | 'Error'
  | 'Expired'
  | 'External'
  | 'Fail'
  | 'Failed'
  | 'Final'
  | 'Fixed'
  | 'Free'
  | 'Hold'
  | 'Holiday'
  | 'In QC'
  | 'In Use'
  | 'Issued'
  | 'Label'
  | 'Late'
  | 'Leave'
  | 'Left'
  | 'Live'
  | 'Major'
  | 'Manual'
  | 'Minor'
  | 'N'
  | 'N/A'
  | 'New'
  | 'NG'
  | 'No Line'
  | 'No OQC'
  | 'No QC'
  | 'No Time'
  | 'None'
  | 'Normal'
  | 'Not Due'
  | 'Off'
  | 'OK'
  | 'On'
  | 'Open'
  | 'Out'
  | 'Over'
  | 'Overlap'
  | 'Partial'
  | 'Pass'
  | 'Paused'
  | 'Pending'
  | 'Picked'
  | 'Picking'
  | 'Placed'
  | 'Planned'
  | 'Planning'
  | 'Posted'
  | 'Putaway'
  | 'Read'
  | 'Ready'
  | 'Received'
  | 'Reduced'
  | 'Rejected'
  | 'Released'
  | 'Rework'
  | 'Run'
  | 'Scrap'
  | 'Sent'
  | 'Settled'
  | 'Shipped'
  | 'Short'
  | 'Shots'
  | 'Skip'
  | 'Sort'
  | 'Stock'
  | 'Stopped'
  | 'Temp'
  | 'Tight'
  | 'Transit'
  | 'Under'
  | 'Unplaced'
  | 'Unread'
  | 'Viewed'
  | 'Wait'
  | 'Waiver'
  | 'Warn'
  | 'Y';

export type StatusWords = Readonly<Partial<Record<string, StatusWord>>>;

export const statusWord = (
  words: StatusWords,
  code: string | null | undefined,
  fallback: string,
): string => (code === null || code === undefined ? undefined : words[code]) ?? fallback;

export const SERVER_STATUS_WORDS = {
  WORK_ORDER_STATUS: {
    PLANNED: 'Planned',
    CONFIRMED: 'Final',
    RELEASED: 'Released',
    IN_PROGRESS: 'Active',
    SUSPENDED: 'Paused',
    COMPLETED: 'Done',
    CLOSED: 'Closed',
    CANCELLED: 'Canceled',
  },
  LOT_STATUS: {
    NORMAL: 'OK',
    INSPECTION_PENDING: 'Wait',
    HOLD: 'Hold',
    HELD: 'Hold',
    DEFECTIVE: 'NG',
    SCRAPPED: 'Scrap',
  },
  INSPECTION_RESULT: {
    ACCEPTED: 'Pass',
    REJECTED: 'Fail',
    HELD: 'Hold',
    HOLD: 'Hold',
  },
  LOGISTICS_DOCUMENT_STATUS: {
    WAITING: 'Wait',
    REGISTERED: 'New',
    POSTED: 'Posted',
    CANCEL_REQUESTED: 'Cxl Req',
    CANCELLED: 'Canceled',
  },
  NONCONFORMANCE_STATUS: {
    NOT_REQUESTED: 'Open',
    PENDING_DECISION: 'Wait',
    DECIDED: 'Done',
    CANCELLED: 'Canceled',
  },
  EQUIPMENT_STATUS: {
    IN_SERVICE: 'In Use',
    DISPOSED: 'Scrap',
  },
  APP_USER_STATUS: {
    EMPLOYED: 'Active',
    ON_LEAVE: 'Leave',
    RESIGNED: 'Left',
  },
  PRODUCTION_ORDER_STATUS: {
    RECEIVED: 'Received',
    UPDATED: 'Edited',
    CANCELLED: 'Canceled',
  },
  SALES_ORDER_STATUS: {
    RECEIVED: 'Received',
    CANCELLED: 'Canceled',
  },
  PRODUCTION_PLAN_STATUS: {
    DRAFT: 'Draft',
    CONFIRMED: 'Final',
  },
  SHIPMENT_STATUS: {
    UNCONFIRMED: 'Open',
    CONFIRMED: 'Final',
    CANCELLED: 'Canceled',
  },
  INVENTORY_STATUS: {
    AVAILABLE: 'Avail',
    IN_TRANSIT: 'Transit',
    ON_HOLD: 'Hold',
    BLOCKED: 'Blocked',
  },
  INVENTORY_COUNT_STATUS: {
    PLANNED: 'Planned',
    IN_PROGRESS: 'Active',
    COMPLETED: 'Done',
  },
  TERMINAL_STATUS: {
    RUNNING: 'Run',
    STOPPED: 'Stopped',
  },
} as const satisfies Readonly<Record<string, StatusWords>>;
