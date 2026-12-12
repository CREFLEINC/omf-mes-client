import { Chip, IconButton, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { BoardTable } from '../../patterns/board-table';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { ListEmpty } from '../../patterns/list-empty';

const t = messages.alarmRecipientSettings;

export interface RecipientTableRow {
  id: string;
  name: string;
  departmentName: string | null;
  hasPhone: boolean;
  active: boolean;
}

interface RecipientTableProps {
  storageKey: string;
  rows: RecipientTableRow[];
  onRemove: (id: string) => void;
}

export const RecipientTable = ({ storageKey, rows, onRemove }: RecipientTableProps) => {
  const columns: Column<RecipientTableRow>[] = [
    {
      key: 'name',
      header: t.recipientTable.name,
      width: '160px',
      render: (row) =>
        row.active ? (
          row.name
        ) : (
          <span className="alarm-recipient-name">
            {row.name}
            <Chip size="sm" status="error">
              {t.values.inactive}
            </Chip>
          </span>
        ),
    },
    {
      key: 'department',
      header: t.recipientTable.department,
      width: '160px',
      render: (row) => row.departmentName ?? t.values.noDepartment,
    },
    {
      key: 'phone',
      header: t.recipientTable.phone,
      align: 'center',
      width: '140px',
      render: (row) =>
        row.hasPhone ? (
          t.values.hasPhone
        ) : (
          <Chip size="sm" status="warning">
            {t.values.noPhone}
          </Chip>
        ),
    },
    {
      key: 'manage',
      header: t.recipientTable.manage,
      align: 'center',
      width: '80px',
      render: (row) => (
        <IconButton
          icon="delete"
          size="sm"
          aria-label={`${row.name} ${t.actions.remove}`}
          onClick={() => onRemove(row.id)}
        />
      ),
    },
  ];
  const ordered = useColumnOrder(`${storageKey}:order`, columns);

  return (
    <BoardTable
      label={t.columns.recipients}
      widthKey={storageKey}
      columns={ordered}
      rows={rows}
      getRowId={(row) => row.id}
      empty={<ListEmpty icon="group" title={t.state.noRecipients} />}
    />
  );
};
