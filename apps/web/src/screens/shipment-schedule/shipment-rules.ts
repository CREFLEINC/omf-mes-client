import type { ShipmentRow } from './shipment-types';

export type ShipmentFlow =
  | 'completed'
  | 'legacyUnconfirmed'
  | 'expeditedUnconfirmed'
  | 'confirmed'
  | 'cancelled';

const isPopCompleted = (row: ShipmentRow): boolean => row.completedTerminalCode !== null;

export const flowOf = (row: ShipmentRow): ShipmentFlow => {
  if (row.statusCode === 'CANCELLED') return 'cancelled';
  if (row.statusCode === 'UNCONFIRMED') {
    return row.expedited ? 'expeditedUnconfirmed' : 'legacyUnconfirmed';
  }
  return isPopCompleted(row) ? 'completed' : 'confirmed';
};

export const canConfirm = (row: ShipmentRow): boolean => row.statusCode === 'UNCONFIRMED';

export type CancelLock =
  'sent' | 'cancelPending' | 'cancelApproved' | 'confirmedLegacy' | 'cancelled';

export const cancelLockOf = (row: ShipmentRow, cancelApproved = false): CancelLock | null => {
  const flow = flowOf(row);
  if (flow === 'cancelled') return 'cancelled';
  if (row.cancelRequestPending) return 'cancelPending';
  if (cancelApproved) return 'cancelApproved';
  if (flow === 'legacyUnconfirmed' || flow === 'expeditedUnconfirmed') return null;
  if (flow === 'confirmed') return 'confirmedLegacy';

  switch (row.erpSendStatus) {
    case 'PENDING':
    case 'NOT_SENT_NO_SALES_ORDER':
    case 'SEND_ERROR':
      return null;
    case 'CANCELLED':
      return 'cancelled';
    default:
      return 'sent';
  }
};

export const warehouseDisplay = (
  row: ShipmentRow,
):
  | { kind: 'none' }
  | { kind: 'one'; name: string }
  | { kind: 'many'; count: number; names: string } => {
  const names = row.warehouses.map((warehouse) => warehouse.warehouseName);
  const [only] = names;
  if (only === undefined) return { kind: 'none' };
  if (names.length === 1) return { kind: 'one', name: only };
  return { kind: 'many', count: names.length, names: names.join(', ') };
};
