import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { StatusWord } from '../../patterns/status-words';
import type { ReceiptStatusCode } from './types';

const t = messages.inboundSchedule;

type Tone = 'idle' | 'info' | 'success' | 'error' | 'warning';

const RECEIPT_TONE: Record<ReceiptStatusCode, Tone> = {
  NOT_STARTED: 'idle',
  PARTIAL: 'info',
  COMPLETED: 'success',
  CANCELLED: 'error',
};

export const RECEIPT_STATUS_WORDS: Record<ReceiptStatusCode, StatusWord> = {
  NOT_STARTED: 'Open',
  PARTIAL: 'Partial',
  COMPLETED: 'Done',
  CANCELLED: 'Canceled',
};

const receiptWord = (code: string): string =>
  code in RECEIPT_STATUS_WORDS ? RECEIPT_STATUS_WORDS[code as ReceiptStatusCode] : code;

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
        {receiptWord(code)}
      </Chip>
      {overdue && (
        <Chip variant="status" status="warning" size="sm">
          {'Late' satisfies StatusWord}
        </Chip>
      )}
    </span>
  );

export const OrderStateCell = ({
  code,
  overdue,
}: {
  code: string | undefined;
  overdue: boolean;
}) => {
  if (code === undefined || code === '' || code === 'COMPLETED' || code === 'CANCELLED') {
    return t.values.empty;
  }

  return overdue ? (
    <Chip variant="status" status="warning" size="sm">
      {'Late' satisfies StatusWord}
    </Chip>
  ) : (
    <Chip variant="status" status="success" size="sm">
      {'OK' satisfies StatusWord}
    </Chip>
  );
};

export const formatQty = (value: number | null | undefined): string =>
  typeof value === 'number' ? value.toLocaleString() : t.values.empty;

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
