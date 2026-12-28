import { Button, Dialog, Icon, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { itemSpecColumn } from '../../patterns/item-spec';

const t = messages.shipmentRequestCreate.inspectionSkip;

export interface SkippedItemRow {
  key: string;
  itemCode: string;
  itemName: string;
  allocatedQty: string;
}

export interface InspectionSkipDialogProps {
  rows: readonly SkippedItemRow[];
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

const COLUMNS: Column<SkippedItemRow>[] = [
  { key: 'itemCode', header: t.itemCode, width: '160px', render: (row) => row.itemCode },
  { key: 'itemName', header: t.itemName, render: (row) => row.itemName },
  itemSpecColumn((row) => ({ itemCode: row.itemCode })),
  {
    key: 'allocatedQty',
    header: t.allocatedQty,
    align: 'center',
    width: '120px',
    render: (row) => row.allocatedQty,
  },
];

export const InspectionSkipDialog = ({
  rows,
  confirmLabel,
  onCancel,
  onConfirm,
}: InspectionSkipDialogProps) => (
  <Dialog
    open
    size="md"
    className="dialog-icon-warning"
    closeOnBackdropClick={false}
    showCloseButton={false}
    title={t.title}
    onClose={onCancel}
    footer={
      <>
        <Button variant="outlined" onClick={onCancel}>
          {t.cancel}
        </Button>
        <Button onClick={onConfirm}>{confirmLabel}</Button>
      </>
    }
  >
    <div className="sr-skip-confirm">
      <p>{t.description}</p>
      <Table density="compact" columns={COLUMNS} rows={[...rows]} getRowId={(row) => row.key} />
      <p className="iqc-inspection-action-note" data-tone="warning">
        <Icon name="warning" size={16} aria-hidden />
        {t.note}
      </p>
    </div>
  </Dialog>
);
