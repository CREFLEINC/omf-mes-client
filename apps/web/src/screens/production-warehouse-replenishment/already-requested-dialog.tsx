import { Button, Dialog, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { itemSpecColumn } from '../../patterns/item-spec';

const t = messages.productionWarehouseReplenishment.request.already;

export interface AlreadyRequestedRow {
  itemId: number;
  itemText: string;
  pendingQty: string;
  requestQty: string;
}

const COLUMNS: Column<AlreadyRequestedRow>[] = [
  { key: 'item', header: t.columns.item, width: '260px', render: (row) => row.itemText },
  itemSpecColumn((row) => ({ itemId: row.itemId }), '170px'),
  {
    key: 'pendingQty',
    header: t.columns.pendingQty,
    align: 'center',
    width: '110px',
    render: (row) => row.pendingQty,
  },
  {
    key: 'requestQty',
    header: t.columns.requestQty,
    align: 'center',
    width: '110px',
    render: (row) => row.requestQty,
  },
];

export interface AlreadyRequestedDialogProps {
  rows: readonly AlreadyRequestedRow[];
  onCancel: () => void;
  onConfirm: () => void;
}

export const AlreadyRequestedDialog = ({
  rows,
  onCancel,
  onConfirm,
}: AlreadyRequestedDialogProps) => (
  <Dialog
    className="dialog-icon-warning"
    open
    size="lg"
    title={t.title}
    onClose={onCancel}
    footer={
      <>
        <Button variant="outlined" onClick={onCancel}>
          {t.cancel}
        </Button>
        <Button onClick={onConfirm}>{t.confirm}</Button>
      </>
    }
  >
    <p>{t.body}</p>
    <Table
      density="compact"
      columns={COLUMNS}
      rows={[...rows]}
      getRowId={(row) => String(row.itemId)}
    />
  </Dialog>
);
