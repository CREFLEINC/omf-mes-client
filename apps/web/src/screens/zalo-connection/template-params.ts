const FALLBACK = ['event_time'];

export const TEMPLATE_PARAMS: Record<string, readonly string[]> = {
  WORK_SESSION_STARTED: ['line', 'product', 'work_order', 'event_time'],
  WORK_SESSION_STOPPED: ['line', 'work_order', 'event_time', 'reason'],
  WORK_SESSION_ENDED: ['line', 'work_order', 'event_time', 'result'],
  WORK_ORDER_CLOSED: ['line', 'work_order', 'quantity', 'event_time'],
  EQUIPMENT_BREAKDOWN_OCCURRED: ['line', 'equipment', 'event_time', 'description'],
  APPROVAL_ACTION_REQUIRED: ['requester', 'request_type', 'request_no', 'event_time'],
};

export const paramsOf = (eventCode: string): string =>
  (TEMPLATE_PARAMS[eventCode] ?? FALLBACK).join(', ');

export const HANDOVER_TEMPLATE_PARAMS: Record<string, readonly string[]> = {
  PUTAWAY_REQUESTED: ['receipt_no', 'warehouse', 'task_count', 'event_time', 'actor'],
  MATERIAL_PICKING_REQUESTED: [
    'picking_no',
    'wo_no',
    'item_count',
    'warehouse',
    'required_at',
    'event_time',
  ],
  STOCK_TRANSFER_ARRIVAL_PENDING: [
    'transfer_no',
    'from_warehouse',
    'to_warehouse',
    'item_count',
    'event_time',
    'actor',
  ],
  SHIPMENT_PICKING_REQUESTED: ['request_no', 'customer', 'item_count', 'ship_date', 'event_time'],
  WORK_ORDER_RELEASED: ['wo_no', 'item', 'plan_qty', 'process', 'equipment', 'event_time'],
  EMERGENCY_WORK_ORDER_RELEASED: [
    'wo_no',
    'item',
    'plan_qty',
    'process',
    'equipment',
    'event_time',
  ],
  OQC_INSPECTION_REQUESTED: ['request_no', 'request_count', 'ship_date', 'event_time'],
  REWORK_WORK_ORDER_CREATED: ['wo_no', 'item', 'qty', 'ncr_no', 'process', 'event_time', 'actor'],
  IQC_INSPECTION_REQUESTED: ['receipt_no', 'lot_count', 'supplier', 'event_time'],
  IQC_INSPECTION_REJECTED: [
    'receipt_no',
    'item',
    'lot_no',
    'supplier',
    'qty',
    'next_step',
    'event_time',
  ],
};

export const handoverParamsOf = (alertTypeCode: string): string =>
  (HANDOVER_TEMPLATE_PARAMS[alertTypeCode] ?? ['event_time']).join(', ');
