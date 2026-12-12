import { Chip, EmptyState, Icon, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { useColumnWidths } from '../column-resize';
import { SelectableTable } from '../selectable-table';

const t = messages.traceTree;

export interface TraceEndTableProps<Row> {
  title: string;
  columns: Column<Row>[];
  rows: readonly Row[];
  getRowId: (row: Row) => string;
  lotNoOf: (row: Row) => string;
  activeId: string | null;
  onLocate: (row: Row) => void;
  emptyTitle: string;
  emptyDescription?: ReactNode;
  note: string;
  blockedNote?: string | null;
  partial: boolean;
  widthKey: string;
}

export const TraceEndTable = <Row,>({
  title,
  columns,
  rows,
  getRowId,
  lotNoOf,
  activeId,
  onLocate,
  emptyTitle,
  emptyDescription,
  note,
  blockedNote = null,
  partial,
  widthKey,
}: TraceEndTableProps<Row>) => {
  const titleId = useId();
  const resizable = useColumnWidths(widthKey, columns, { fitContent: true });
  return (
    <section className="trace-tree-panel" aria-labelledby={titleId}>
      <div className="trace-tree-panel-head">
        <h3 className="subsection-title" id={titleId}>
          {title}
        </h3>
        <Chip variant="status" size="sm" status="idle">
          {t.end.count(rows.length)}
        </Chip>
        {partial && (
          <Chip variant="status" size="sm" status="warning">
            {t.detail.partialChip}
          </Chip>
        )}
        {rows.length > 0 && (
          <span className="field-note trace-tree-panel-hint">{t.end.locateHint}</span>
        )}
      </div>
      <div className="trace-tree-end-rows inspection-queue-table" style={resizable.style}>
        <SelectableTable
          className="trace-tree-end-table"
          caption={<span className="visually-hidden">{title}</span>}
          columns={resizable.columns}
          rows={[...rows]}
          getRowId={getRowId}
          activeId={activeId}
          rowLabel={(row) => t.end.openRow(lotNoOf(row))}
          onActivate={onLocate}
          empty={
            <EmptyState
              size="sm"
              icon={<Icon name="inventory" size={24} />}
              title={blockedNote ?? emptyTitle}
              description={blockedNote === null ? emptyDescription : undefined}
            />
          }
        />
      </div>
      {rows.length > 0 && <p className="field-note">{note}</p>}
      {blockedNote !== null && rows.length > 0 && <p className="field-note">{blockedNote}</p>}
    </section>
  );
};
