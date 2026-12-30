import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { ReceiptStatusCode } from './types';

const t = messages.inboundSchedule;

type Tone = 'idle' | 'info' | 'success' | 'error' | 'warning';

const RECEIPT_TONE: Record<ReceiptStatusCode, Tone> = {
  NOT_STARTED: 'idle',
  PARTIAL: 'info',
  COMPLETED: 'success',
  CANCELLED: 'error',
};

const receiptLabel = (code: string): string =>
  code in t.receiptStatus ? t.receiptStatus[code as ReceiptStatusCode] : code;

const receiptTone = (code: string): Tone =>
  code in RECEIPT_TONE ? RECEIPT_TONE[code as ReceiptStatusCode] : 'idle';

export const ReceiptStatusCell = ({
  code,
  overdue,
}: {
  code: string | undefined;
  overdue: boolean;
}) =>
  code === undefined || code === '' ? (
    t.values.empty
  ) : (
    <span className="po-board-status">
      <Chip variant="status" status={receiptTone(code)} size="sm">
        {receiptLabel(code)}
      </Chip>
      {overdue && (
        <Chip variant="status" status="warning" size="sm">
          {t.values.overdue}
        </Chip>
      )}
    </span>
  );

export const OrderStateCell = ({
  code,
  orderStatusCode,
  overdue,
}: {
  code: string | undefined;
  orderStatusCode: string;
  overdue: boolean;
}) => {
  if (code === undefined || code === '') return t.values.empty;

  if (code === 'COMPLETED' || code === 'CANCELLED') {
    return (
      <Chip variant="status" status={receiptTone(code)} size="sm">
        {receiptLabel(code)}
      </Chip>
    );
  }

  if (orderStatusCode === 'CLOSED') {
    return (
      <Chip variant="status" status="idle" size="sm">
        {t.values.closed}
      </Chip>
    );
  }

  return overdue ? (
    <Chip variant="status" status="warning" size="sm">
      {t.values.overdue}
    </Chip>
  ) : (
    <Chip variant="status" status="success" size="sm">
      {t.values.onTrack}
    </Chip>
  );
};

export const formatQty = (value: number | null | undefined): string =>
  typeof value === 'number' ? value.toLocaleString('ko-KR') : t.values.empty;

export const orEmpty = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.values.empty : value;

export { OneLine } from '../../patterns/po-board';

export const receiptLinesOf = (order: {
  lineCount: number;
  openLineCount: number;
  receiptStatusCode: string;
}): string =>
  order.receiptStatusCode === 'CANCELLED'
    ? t.values.empty
    : t.values.lineRatio(Math.max(0, order.lineCount - order.openLineCount), order.lineCount);
