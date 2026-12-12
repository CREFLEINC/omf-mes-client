import { Button, Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { InfoFacts, toFactRows } from '../../patterns/info-facts';
import type { CountSummaryView } from './types';

const t = messages.stocktaking;

export interface CloseSummary {
  countNo: string;
  warehouseName: string;
  plannedDate: string;
  summary: CountSummaryView;
}

export interface CloseConfirmDialogProps {
  summary: CloseSummary;
  onConfirm: () => void;
  onClose: () => void;
}

interface SummaryRow {
  key: string;
  label: string;
  value: string;
}

const toRows = (summary: CloseSummary): SummaryRow[] => [
  { key: 'countNo', label: t.detail.inventoryCountNo, value: summary.countNo },
  { key: 'warehouse', label: t.detail.warehouse, value: summary.warehouseName },
  { key: 'plannedDate', label: t.detail.plannedDate, value: summary.plannedDate },
  {
    key: 'plannedCount',
    label: t.detail.planned,
    value: t.detail.countValue(summary.summary.plannedCount),
  },
  {
    key: 'countedCount',
    label: t.detail.counted,
    value: t.detail.countValue(summary.summary.countedCount),
  },
  {
    key: 'uncountedCount',
    label: t.detail.uncounted,
    value: t.detail.countValue(summary.summary.uncountedCount),
  },
  {
    key: 'varianceCount',
    label: t.detail.variance,
    value: t.detail.countValue(summary.summary.varianceCount),
  },
];

export const CloseConfirmDialog = ({ summary, onConfirm, onClose }: CloseConfirmDialogProps) => (
  <Dialog
    className="dialog-icon-lock"
    open
    onClose={onClose}
    size="md"
    closeOnBackdropClick={false}
    title={t.dialog.closeTitle}
    footer={
      <>
        <Button variant="outlined" onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button onClick={onConfirm}>{t.actions.confirmClose}</Button>
      </>
    }
  >
    <InfoFacts rows={toFactRows(toRows(summary))} />

    <p>{t.dialog.closeIrreversible}</p>
  </Dialog>
);
