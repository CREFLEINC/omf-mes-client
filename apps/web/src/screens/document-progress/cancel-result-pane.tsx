import { messages } from '@omf-mes/i18n';

import { DetailHead } from '../../patterns/detail-head';
import { describeLedgerRef, readLedgerRef } from './ledger-ref';
import type { CodeNameOf } from './queries';
import type { CancelExecutionView } from './types';

const t = messages.documentProgress;

export interface CancelResultPaneProps {
  result: CancelExecutionView;
  statusName: CodeNameOf;
}

export const CancelResultPane = ({ result, statusName }: CancelResultPaneProps) => (
  <div role="group" aria-label={t.executionResult.label}>
    <p>{result.reversed ? t.executionResult.reversedTitle : t.executionResult.notReversedTitle}</p>

    <DetailHead
      label={t.executionResult.label}
      cells={[
        { key: 'status', label: t.executionResult.status, value: statusName(result.statusCode) },
        ...(result.reversed
          ? [
              {
                key: 'ledger',
                label: t.executionResult.ledger,
                size: 'wide' as const,
                value: describeLedgerRef(
                  readLedgerRef({
                    inventoryTransactionNo: result.reversalTransactionNo,
                    businessDate: result.reversalBusinessDate,
                  }),
                ),
              },
            ]
          : []),
      ]}
    />

    {!result.reversed && <p className="field-note">{t.executionResult.notReversedDescription}</p>}
  </div>
);
