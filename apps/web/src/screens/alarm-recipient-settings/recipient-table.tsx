import { Chip, IconButton, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import type { StatusWord } from '../../patterns/status-words';

const t = messages.alarmRecipientSettings;

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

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
          oneLine(row.name)
        ) : (
          <span className="alarm-recipient-name">
            {row.name}
            <Chip size="sm" status="error">
              {'Off' satisfies StatusWord}
            </Chip>
          </span>
        ),
    },
    {
      key: 'department',
      header: t.recipientTable.department,
      width: '160px',
      render: (row) => oneLine(row.departmentName ?? t.values.noDepartment),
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

  return (
    <ListTable
      label={t.columns.recipients}
      storageKey={storageKey}
      columns={columns}
      rows={rows}
      getRowId={(row) => row.id}
      empty={<ListEmpty icon="group" title={t.state.noRecipients} />}
    />
  );
};
