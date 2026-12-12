import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { formatPlantDateTime } from '../../patterns/plant-time';
import type { StatusWord } from '../../patterns/status-words';
import type { Dispatch } from './types';

const t = messages.dispatchHistory;

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export interface DispatchTableProps {
  rows: Dispatch[];
  selectedId: number | null;
  eventName: (code: string) => string;
  onSelect: (notificationEventId: number) => void;
}

export const RESULT_WORDS: Record<Dispatch['dispatchStatus'], StatusWord> = {
  NOTIFIED: 'Sent',
  SKIPPED: 'Skip',
};

const skipReasonOf = (row: Dispatch): string => {
  const code = row.skipReasonCode ?? '';
  return code in t.skipReasons ? t.skipReasons[code as keyof typeof t.skipReasons] : code;
};

export const resultLabel = (row: Dispatch): string =>
  row.dispatchStatus === 'NOTIFIED' ? t.results.NOTIFIED : t.skipped(skipReasonOf(row));

export const resultWord = (row: Dispatch): string =>
  row.dispatchStatus === 'NOTIFIED'
    ? RESULT_WORDS.NOTIFIED
    : `${RESULT_WORDS.SKIPPED}: ${skipReasonOf(row)}`;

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
      header: t.columns.event,
      render: (row) => oneLine(eventName(row.eventCode)),
    },
    {
      key: 'department',
      width: '160px',
      header: t.columns.department,
      render: (row) => oneLine(row.departmentName ?? '—'),
    },
    {
      key: 'target',
      width: '340px',
      header: t.columns.target,
      render: (row) => oneLine(row.targetLabel ?? '—'),
    },
    {
      key: 'result',
      align: 'center',
      width: '200px',
      header: t.columns.result,
      render: (row) => (
        <span className="dispatch-result-chip" title={resultLabel(row)}>
          <Chip size="sm" status={row.dispatchStatus === 'NOTIFIED' ? 'success' : 'warning'}>
            {resultWord(row)}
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
        oneLine(
          t.zaloSummary(zalo.sent, zalo.failed, zalo.pending, zalo.expired, zalo.skippedNoPhone),
        ),
    },
  ];

  return (
    <ListTable
      label={t.panes.dispatches}
      storageKey="omf-mes:dispatch-history:columns"
      orderKey="omf-mes:dispatch-history:columns:order"
      fitContent
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.notificationEventId)}
      pick={{
        columnKey: 'event',
        currentId: selectedId === null ? null : String(selectedId),
        onPick: (row) => onSelect(row.notificationEventId),
      }}
      empty={<ListEmpty title={t.state.empty} description={messages.common.listEmptyHint} />}
    />
  );
};
