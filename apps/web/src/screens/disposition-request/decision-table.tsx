import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { BoardTable } from '../../patterns/board-table';
import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { OneLine } from '../../patterns/po-board';
import { dispositionTypeLabel, followUpLabel } from './codes';
import type { RequestLookup } from './lookups';
import type { DecisionRow } from './types';

const t = messages.dispositionRequest;

interface NumberedRow extends DecisionRow {
  no: number;
}

/** 후속 칩의 색 — 끝난 것만 초록, 하는 중은 파랑, 아직이면 회색. */
const followUpTone = (code: DecisionRow['followUpStatusCode']): 'success' | 'info' | 'idle' =>
  code === 'COMPLETED' ? 'success' : code === 'PARTIAL' ? 'info' : 'idle';

/**
 * 처분 목록 — 품질 화면이 내린 판정이다. 부분 처분이 정상이라 여러 줄일 수 있다(§5-5).
 * No · 처분 · 수량 · 사유 · 판정자 · 판정 일시 · 후속. 결재가 걸린 처분은 판정 일시 뒤에 「결재 진행」을 붙인다.
 */
export const DecisionTable = ({ rows, uoms }: { rows: DecisionRow[]; uoms: RequestLookup }) => {
  const numbered: NumberedRow[] = rows.map((row, index) => ({ ...row, no: index + 1 }));
  const columns: Column<NumberedRow>[] = [
    { key: 'no', align: 'center', header: t.fields.no, width: '44px' },
    {
      key: 'type',
      align: 'center',
      header: t.fields.dispositionType,
      width: '64px',
      render: (row) => dispositionTypeLabel(row.dispositionTypeCode),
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
              ? `${row.decidedAtText} (${t.result.approvalPending})`
              : row.decidedAtText
          }
        />
      ),
    },
    {
      key: 'followUp',
      align: 'center',
      header: t.fields.followUp,
      width: '64px',
      render: (row) => (
        <Chip variant="status" status={followUpTone(row.followUpStatusCode)} size="sm">
          {followUpLabel(row.followUpStatusCode)}
        </Chip>
      ),
    },
  ];

  return (
    <BoardTable
      label={t.panes.decisions}
      className="disposition-request-decisions"
      widthKey="omf-mes:disposition-request:columns:decisions"
      fit
      columns={columns}
      rows={numbered}
      getRowId={(row) => String(row.dispositionDecisionId)}
    />
  );
};
