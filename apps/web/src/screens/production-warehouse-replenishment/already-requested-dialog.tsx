import { AlertBanner, Button, Dialog, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { itemSpecColumn } from '../../patterns/item-spec';

const t = messages.productionWarehouseReplenishment.request.already;

export interface AlreadyRequestedRow {
  itemId: number;
  itemText: string;
  pendingQty: string;
  returnPendingQty: string | null;
  isRequested: boolean;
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

const RETURN_COLUMN: Column<AlreadyRequestedRow> = {
  key: 'returnPendingQty',
  header: t.columns.returnPendingQty,
  align: 'center',
  width: '120px',
  render: (row) => row.returnPendingQty ?? messages.materialReadiness.none,
};

export interface AlreadyRequestedDialogProps {
  rows: readonly AlreadyRequestedRow[];
  isSaving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const AlreadyRequestedDialog = ({
  rows,
  isSaving,
  onCancel,
  onConfirm,
}: AlreadyRequestedDialogProps) => {
  const hasRequested = rows.some((row) => row.isRequested);
  const hasReturn = rows.some((row) => row.returnPendingQty !== null);
  return (
    <Dialog
      className="dialog-icon-warning"
      open
      size="lg"
      title={hasRequested ? t.title : t.returnTitle}
      onClose={() => {
        if (!isSaving) onCancel();
      }}
      footer={
        <>
          <Button disabled={isSaving} variant="outlined" onClick={onCancel}>
            {t.cancel}
          </Button>
          <Button loading={isSaving} onClick={onConfirm}>
            {t.confirm}
          </Button>
        </>
      }
    >
      <div className="dialog-stack">
        {hasReturn && <AlertBanner variant="warning">{t.returnBody}</AlertBanner>}
        {hasRequested && <p className="dialog-text">{t.body}</p>}
        <Table
          density="compact"
          columns={hasReturn ? [...COLUMNS, RETURN_COLUMN] : COLUMNS}
          rows={[...rows]}
          getRowId={(row) => String(row.itemId)}
        />
      </div>
    </Dialog>
  );
};
