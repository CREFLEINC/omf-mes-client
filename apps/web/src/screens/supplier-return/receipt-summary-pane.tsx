import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { formatDateTime, type ReceiptView } from './types';

const t = messages.supplierReturn;

interface SummaryItem {
  key: string;
  label: string;
  value: ReactNode;
}

export interface ReceiptSummaryPaneProps {
  receipt: ReceiptView;
  warehouseName: string;
  receiptTypeName?: string;
  statusName?: string;
}

export const ReceiptSummaryPane = ({
  receipt,
  warehouseName,
  receiptTypeName,
  statusName,
}: ReceiptSummaryPaneProps) => {
  const summary: SummaryItem[] = [
    { key: 'goodsReceiptNo', label: t.summary.goodsReceiptNo, value: receipt.goodsReceiptNo },
    { key: 'warehouse', label: t.summary.warehouse, value: warehouseName },
    {
      key: 'receiptDatetime',
      label: t.summary.receiptDatetime,
      value: formatDateTime(receipt.receiptDatetime),
    },
    {
      key: 'receiptType',
      label: t.summary.receiptType,
      value: receiptTypeName ?? receipt.receiptTypeCode,
    },
    { key: 'status', label: t.summary.status, value: statusName ?? receipt.statusCode },
  ];

  return (
    <div className="bom-parent-box inbound-head" role="group" aria-label={t.summary.label}>
      <dl className="bom-parent-grid">
        {summary.map((item) => (
          <div key={item.key}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};
