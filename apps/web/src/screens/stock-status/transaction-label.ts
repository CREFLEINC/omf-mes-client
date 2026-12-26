import type { StockDirectionCode } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { HistoryLineView } from './types';

const t = messages.stockStatus.history;

export const QTY_SIGN: Record<StockDirectionCode, string> = { IN: '+', OUT: '−', MOVE: '' };

export const transactionTypeLabel = (row: HistoryLineView): string => {
  const name = t.codeNames.transactionType[row.transactionTypeCode] ?? row.transactionTypeCode;

  return row.isReversal ? t.reversalOf(name) : name;
};
