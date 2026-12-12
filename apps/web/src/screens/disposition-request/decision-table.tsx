import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ListTable } from '../../patterns/list-table';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { OneLine } from '../../patterns/po-board';
import { statusWord, type StatusWord } from '../../patterns/status-words';
import {
  DISPOSITION_TYPE_WORDS,
  dispositionTypeLabel,
  FOLLOW_UP_WORDS,
  followUpLabel,
} from './codes';
import type { RequestLookup } from './lookups';
import type { DecisionRow } from './types';

const t = messages.dispositionRequest;

interface NumberedRow extends DecisionRow {
  no: number;
}

const followUpTone = (code: DecisionRow['followUpStatusCode']): 'success' | 'info' | 'idle' =>
  code === 'COMPLETED' ? 'success' : code === 'PARTIAL' ? 'info' : 'idle';

export const DecisionTable = ({ rows, uoms }: { rows: DecisionRow[]; uoms: RequestLookup }) => {
  const numbered: NumberedRow[] = rows.map((row, index) => ({ ...row, no: index + 1 }));
  const columns: Column<NumberedRow>[] = [
    { key: 'no', align: 'end', header: t.fields.no, width: '44px' },
    {
      key: 'type',
      align: 'center',
      header: t.fields.dispositionType,
      width: '72px',
      render: (row) =>
        statusWord(
          DISPOSITION_TYPE_WORDS,
          row.dispositionTypeCode,
          dispositionTypeLabel(row.dispositionTypeCode),
        ),
    },
    {
      key: 'qty',
      align: 'end',
      header: t.fields.decisionQty,
      width: '92px',
      render: (row) => `${row.qtyText} ${lookupDisplayLabel(uoms, row.uomId)}`.trim(),
    },
    { key: 'reason', header: t.fields.reason, render: (row) => <OneLine text={row.reason} /> },
    {
      key: 'decidedBy',
      header: t.fields.decidedBy,
      width: '132px',
      render: (row) => <OneLine text={row.decidedByName ?? t.values.notAvailable} />,
    },
    {
      key: 'decidedAt',
      align: 'center',
      header: t.fields.decidedAt,
      width: '148px',
      render: (row) => (
        <OneLine
          text={
            row.hasApproval
              ? `${row.decidedAtText} (${'Active' satisfies StatusWord})`
              : row.decidedAtText
          }
        />
      ),
    },
    {
      key: 'followUp',
      align: 'center',
      header: t.fields.followUp,
      width: '72px',
      render: (row) => (
        <Chip variant="status" status={followUpTone(row.followUpStatusCode)} size="sm">
          {statusWord(
            FOLLOW_UP_WORDS,
            row.followUpStatusCode,
            followUpLabel(row.followUpStatusCode),
          )}
        </Chip>
      ),
    },
  ];

  return (
    <ListTable
      label={t.panes.decisions}
      storageKey="omf-mes:disposition-request:columns:decisions"
      scrollX={false}
      columns={columns}
      rows={numbered}
      getRowId={(row) => String(row.dispositionDecisionId)}
    />
  );
};
