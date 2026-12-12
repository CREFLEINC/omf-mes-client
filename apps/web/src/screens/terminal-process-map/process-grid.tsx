import { IconButton, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { ProcessRowView } from './types';

const t = messages.terminalProcessMap;

export interface ProcessGridProps {
  rows: ProcessRowView[];
  rowErrors: ReadonlyMap<number, string>;
  disabled: boolean;
  onRemove: (processId: number) => void;
  labelOf?: (row: ProcessRowView) => string;
  empty?: ReactNode;
}

export const ProcessGrid = ({
  rows,
  rowErrors,
  disabled,
  onRemove,
  labelOf = (row) => row.processName,
  empty,
}: ProcessGridProps) => {
  const columns: Column<ProcessRowView>[] = [
    {
      key: 'process',
      header: t.grid.process,
      render: (row) => {
        const error = rowErrors.get(row.processId);
        const label = labelOf(row);
        return error === undefined ? (
          label
        ) : (
          <span className="terminal-map-process-cell">
            {label}
            <span className="field-error">{error}</span>
          </span>
        );
      },
    },
    {
      key: 'remove',
      header: <span className="visually-hidden">{t.grid.manage}</span>,
      width: '64px',
      align: 'center',
      render: (row) => (
        <IconButton
          icon="delete"
          size="sm"
          variant="standard"
          disabled={disabled}
          aria-label={`${labelOf(row)} ${t.grid.remove}`}
          onClick={() => {
            onRemove(row.processId);
          }}
        />
      ),
    },
  ];

  return (
    <div className="inspection-queue-table terminal-map-matrix">
      <Table
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.processId)}
        density="compact"
        empty={empty}
      />
    </div>
  );
};
