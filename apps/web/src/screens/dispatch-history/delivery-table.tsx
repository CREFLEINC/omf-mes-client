import { Chip, EmptyState, type ChipStatus, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { formatPlantDateTime } from '../../patterns/plant-time';
import type { StatusWord } from '../../patterns/status-words';
import type { Delivery, DeliveryStatus } from './types';

const t = messages.dispatchHistory;

export type DeliveryView = keyof typeof t.deliveryStatus;

export const toDeliveryView = (status: DeliveryStatus): DeliveryView =>
  status === 'SENDING' ? 'PENDING' : status;

const CHIP: Record<DeliveryView, ChipStatus> = {
  PENDING: 'info',
  SENT: 'success',
  FAILED: 'error',
  EXPIRED: 'idle',
};

export const DELIVERY_WORDS: Record<DeliveryView, StatusWord> = {
  PENDING: 'Wait',
  SENT: 'Sent',
  FAILED: 'Failed',
  EXPIRED: 'Expired',
};

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export const DeliveryTable = ({ rows }: { rows: Delivery[] }) => {
  const columns: Column<Delivery>[] = [
    {
      key: 'recipient',
      header: t.columns.recipient,
      width: '144px',
      render: (row) => oneLine(row.recipientName),
    },
    { key: 'phone', header: t.columns.phone, width: '120px', render: (row) => row.phoneMasked },
    {
      key: 'status',
      align: 'center',
      header: t.columns.status,
      width: '88px',
      render: (row) => {
        const view = toDeliveryView(row.status);
        return (
          <Chip variant="status" size="sm" status={CHIP[view]}>
            {DELIVERY_WORDS[view]}
          </Chip>
        );
      },
    },
    {
      key: 'attempts',
      header: t.columns.attempts,
      align: 'end',
      width: '72px',
      render: (row) => String(row.attemptCount),
    },
    {
      key: 'error',
      header: t.columns.error,
      render: (row) =>
        row.lastErrorCode === null
          ? '—'
          : oneLine(`${row.lastErrorCode} ${row.lastErrorMessage ?? ''}`.trim()),
    },
    {
      key: 'sentAt',
      align: 'center',
      header: t.columns.sentAt,
      width: '152px',
      render: (row) =>
        row.sentAt === null ? '—' : (formatPlantDateTime(row.sentAt) ?? row.sentAt),
    },
    {
      key: 'trackingId',
      header: t.columns.trackingId,
      width: '160px',
      render: (row) => oneLine(row.trackingId),
    },
  ];

  return (
    <ListTable
      label={t.panes.deliveries}
      storageKey="omf-mes:dispatch-history:columns:deliveries"
      scrollX={false}
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.zaloDeliveryId)}
      empty={<EmptyState size="sm" title={t.state.deliveriesEmpty} />}
    />
  );
};
