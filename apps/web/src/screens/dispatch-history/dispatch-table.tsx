import { Chip, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { ListEmpty } from '../../patterns/list-empty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import type { Dispatch } from './types';

const t = messages.dispatchHistory;

export interface DispatchTableProps {
  rows: Dispatch[];
  selectedId: number | null;
  eventName: (code: string) => string;
  onSelect: (notificationEventId: number) => void;
}

export const resultLabel = (row: Dispatch): string => {
  if (row.dispatchStatus === 'NOTIFIED') return t.results.NOTIFIED;
  const code = row.skipReasonCode ?? '';
  return t.skipped(
    code in t.skipReasons ? t.skipReasons[code as keyof typeof t.skipReasons] : code,
  );
};

export const DispatchTable = ({ rows, selectedId, eventName, onSelect }: DispatchTableProps) => {
  const columns: Column<Dispatch>[] = [
    {
      key: 'occurredAt',
      align: 'center',
      width: '150px',
      header: t.columns.occurredAt,
      render: (row) => formatPlantDateTime(row.occurredAt) ?? row.occurredAt,
    },
    {
      key: 'event',
      header: <span className="notify-name-head">{t.columns.event}</span>,
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-current={row.notificationEventId === selectedId ? 'true' : undefined}
          onClick={() => onSelect(row.notificationEventId)}
        >
          {eventName(row.eventCode)}
        </button>
      ),
    },
    {
      key: 'department',
      width: '160px',
      header: t.columns.department,
      render: (row) => row.departmentName ?? '—',
    },
    {
      key: 'target',
      width: '340px',
      header: t.columns.target,
      render: (row) => row.targetLabel ?? '—',
    },
    {
      key: 'result',
      align: 'center',
      width: '200px',
      header: t.columns.result,
      render: (row) => (
        <span className="dispatch-result-chip" title={resultLabel(row)}>
          <Chip size="sm" status={row.dispatchStatus === 'NOTIFIED' ? 'success' : 'warning'}>
            {resultLabel(row)}
          </Chip>
        </span>
      ),
    },
    {
      key: 'count',
      header: t.columns.notificationCount,
      align: 'end',
      width: '88px',
      render: (row) => String(row.notificationCount),
    },
    {
      key: 'zalo',
      width: '300px',
      header: t.columns.zalo,
      render: ({ zalo }) =>
        t.zaloSummary(zalo.sent, zalo.failed, zalo.pending, zalo.expired, zalo.skippedNoPhone),
    },
  ];

  const ordered = useColumnOrder('omf-mes:dispatch-history:columns:order', columns);
  const resizable = useColumnWidths('omf-mes:dispatch-history:columns', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  return (
    <div
      ref={fit.ref}
      className="users-roles-list inspection-queue-table notify-list-table dispatch-history-table"
      style={resizable.style}
      onClick={(event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest('button, a, input, select, textarea') !== null) return;
        target
          .closest('tbody tr')
          ?.querySelector<HTMLButtonElement>('.users-roles-row-pick')
          ?.click();
      }}
    >
      <Table
        density="compact"
        columns={fit.columns}
        rows={rows}
        getRowId={(row) => String(row.notificationEventId)}
        caption={t.panes.dispatches}
        empty={<ListEmpty title={t.state.empty} description={messages.common.listEmptyHint} />}
      />
    </div>
  );
};
