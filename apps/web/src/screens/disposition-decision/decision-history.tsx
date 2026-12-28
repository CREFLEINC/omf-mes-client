import { type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { lookupDisplayLabel } from '../../patterns/lookup-display';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { dispositionTypeLabel } from './disposition-codes';
import type { DispositionLookup } from './lookups';
import type { DecisionRow } from './types';

export interface DecisionHistoryProps {
  rows: DecisionRow[];
  uoms: DispositionLookup;
  isLoading: boolean;
  isError: boolean;
}

export const DecisionHistory = ({ rows, uoms, isLoading, isError }: DecisionHistoryProps) => {
  const t = messages.dispositionDecision;
  const columns: Column<DecisionRow>[] = [
    {
      key: 'decidedAt',
      align: 'center',
      header: t.fields.decidedAt,
      render: (row) => row.decidedAtText,
    },
    {
      key: 'dispositionTypeCode',
      align: 'center',
      header: t.fields.dispositionTypeCode,
      render: (row) =>
        row.isInterplantReturn
          ? t.values.interplantReturn
          : dispositionTypeLabel(row.dispositionTypeCode),
    },
    ...(rows.some((row) => row.returnPlanText !== null || row.replacedQtyText !== null)
      ? [
          {
            key: 'returnPlan',
            align: 'center',
            header: t.returnPlan.label,
            render: (row) => row.returnPlanText ?? messages.common.reference.empty,
          } satisfies Column<DecisionRow>,
        ]
      : []),
    {
      key: 'qty',
      align: 'center',
      header: t.fields.decisionQty,
      render: (row) => row.decisionQtyText,
    },
    ...(rows.some((row) => row.replacedQtyText !== null)
      ? [
          {
            key: 'replacedQty',
            align: 'center',
            header: t.returnPlan.replacedQty,
            render: (row) => row.replacedQtyText ?? messages.common.reference.empty,
          } satisfies Column<DecisionRow>,
        ]
      : []),
    {
      key: 'uom',
      header: t.fields.uom,
      align: 'center',
      render: (row) => lookupDisplayLabel(uoms, row.uomId),
    },
    { key: 'reason', header: t.fields.reason, render: (row) => row.reason },
  ];

  return (
    <div className="disposition-decision-history" role="group" aria-label={t.panes.decisions}>
      {isLoading ? (
        <div role="status" aria-label={t.decisions.loading}>
          <SkeletonText lines={2} />
        </div>
      ) : isError ? (
        <p className="field-note">{t.decisions.unavailable}</p>
      ) : (
        <div className="disposition-table disposition-decision-table">
          <Table
            density="compact"
            caption={<span className="disposition-table-caption">{t.panes.decisions}</span>}
            columns={columns}
            rows={rows}
            getRowId={(row) => String(row.dispositionDecisionId)}
            empty={
              <EmptyState
                size="sm"
                icon={<PaneEmptyIcon name="assignment" />}
                title={t.decisions.empty}
              />
            }
          />
        </div>
      )}
    </div>
  );
};
